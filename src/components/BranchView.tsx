import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, LogOut, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createAccountingEntry, type UserContextDto } from "@/lib/accounting.functions";
import { balanceStatus, checkTargetAmount, computeTotals, formatEntryDate, formatMoney } from "@/lib/format";
import {
  ACCOUNTING_CATEGORIES,
  emptyCategoryAmounts,
  nonZeroCategories,
  parseCategoryAmounts,
  sumCategoryAmounts,
  type CategoryAmounts,
  type CategoryKey,
} from "@/lib/categories";
import { startSirenAlarm, stopSirenAlarm } from "@/lib/siren";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VoiceRecorder, type RecordedAudio } from "./VoiceRecorder";
import { VoiceNotePlayer } from "./VoiceNotePlayer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MessagesPanel, UnreadBadge } from "./MessagesPanel";
import { useMessaging } from "@/hooks/useMessaging";

interface BranchViewProps {
  ctx: UserContextDto;
  onSignOut: () => void;
}

export function BranchView({ ctx, onSignOut }: BranchViewProps) {
  if (!ctx.branch) return null;
  return <AssignedBranchView ctx={ctx} branch={ctx.branch} onSignOut={onSignOut} />;
}

function emptyInputs(): Record<CategoryKey, string> {
  const out = {} as Record<CategoryKey, string>;
  for (const category of ACCOUNTING_CATEGORIES) {
    out[category.key] = "";
  }
  return out;
}

function AssignedBranchView({ ctx, branch, onSignOut }: BranchViewProps & { branch: NonNullable<UserContextDto["branch"]> }) {
  const queryClient = useQueryClient();
  const submitEntryFn = useServerFn(createAccountingEntry);
  const messaging = useMessaging(ctx);

  const today = new Date().toISOString().slice(0, 10);
  const [entryDate, setEntryDate] = useState(today);
  const [categoryInputs, setCategoryInputs] = useState<Record<CategoryKey, string>>(emptyInputs);
  const [expense, setExpense] = useState("");
  const [notes, setNotes] = useState("");
  const [audio, setAudio] = useState<RecordedAudio | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deficitAlert, setDeficitAlert] = useState<{ shortfall: number; targetAmount: number } | null>(null);

  const categoryAmounts = useMemo<CategoryAmounts>(() => {
    const out = emptyCategoryAmounts();
    for (const category of ACCOUNTING_CATEGORIES) {
      const raw = (categoryInputs[category.key] ?? "").trim();
      const value = raw === "" ? 0 : Number(raw);
      out[category.key] = Number.isFinite(value) && value > 0 ? value : 0;
    }
    return out;
  }, [categoryInputs]);

  const totalIncome = sumCategoryAmounts(categoryAmounts);
  const targetCheck = checkTargetAmount(totalIncome, branch.target_amount);
  const progress =
    branch.target_amount > 0 ? Math.min(100, (totalIncome / branch.target_amount) * 100) : 100;

  useEffect(() => {
    return () => stopSirenAlarm();
  }, []);

  useEffect(() => {
    if (!deficitAlert) return;
    if (checkTargetAmount(sumCategoryAmounts(categoryAmounts), branch.target_amount).ok) {
      stopSirenAlarm();
      setDeficitAlert(null);
    }
  }, [categoryAmounts, branch.target_amount, deficitAlert]);

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["branch-entries", branch.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accounting_entries")
        .select("id, entry_date, income, expense, notes, category_amounts, voice_note_path, voice_note_duration_sec, created_at")
        .eq("branch_id", branch.id)
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const totals = computeTotals(entries.map((e) => ({ income: Number(e.income), expense: Number(e.expense) })));

  const status = isLoading ? "none" : balanceStatus(totals.net, branch.target_amount);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    for (const category of ACCOUNTING_CATEGORIES) {
      const raw = (categoryInputs[category.key] ?? "").trim();
      if (raw === "") continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) {
        toast.error(`Geli tiro sax ah (0 ama ka badan) qaybta ${category.label}.`);
        return;
      }
    }

    const expenseVal = expense.trim() === "" ? 0 : Number(expense);
    if (!Number.isFinite(expenseVal) || expenseVal < 0) {
      toast.error("Fadlan geli tirooyin sax ah (oo aan ka yarayn eber).");
      return;
    }

    if (!targetCheck.ok) {
      setDeficitAlert({ shortfall: targetCheck.shortfall, targetAmount: targetCheck.targetAmount });
      startSirenAlarm();
      return;
    }

    if (totalIncome === 0 && expenseVal === 0 && !audio) {
      toast.error("Geli ugu yaraan hal qaybood oo lacag ah, tan baxday, ama duub cod.");
      return;
    }

    stopSirenAlarm();
    setDeficitAlert(null);

    setSubmitting(true);
    try {
      let voiceNotePath: string | null = null;
      if (audio) {
        const ext = audio.mimeType.includes("mp4") ? "m4a" : audio.mimeType.includes("ogg") ? "ogg" : "webm";
        const filePath = `${branch.id}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("voice-notes")
          .upload(filePath, audio.blob, { contentType: audio.mimeType, upsert: false });
        if (uploadErr) throw new Error(`Kaydinta codka way fashilantay: ${uploadErr.message}`);
        voiceNotePath = filePath;
      }

      await submitEntryFn({
        data: {
          branchId: branch.id,
          entryDate,
          categoryAmounts,
          expense: expenseVal,
          notes,
          voiceNotePath,
          voiceNoteDurationSec: audio ? audio.durationSec : null,
        },
      });

      setCategoryInputs(emptyInputs());
      setExpense("");
      setNotes("");
      if (audio?.previewUrl) URL.revokeObjectURL(audio.previewUrl);
      setAudio(null);
      await queryClient.invalidateQueries({ queryKey: ["branch-entries", branch.id] });

      toast.success("Xisaabta waa la kaydiyay, Admin-kana si toos ah ayaa loogu ogeysiiyay.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Dirista xisaabta way fashilantay.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="sticky top-0 z-10 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">Suldaan Smart</p>
            <h1 className="truncate text-lg font-bold text-foreground">{branch.name}</h1>
          </div>
          <Button variant="ghost" size="sm" onClick={onSignOut} className="gap-1.5 text-muted-foreground">
            <LogOut className="h-4 w-4" />
            Ka bax
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-6 px-4 pt-5">
        <section className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Soo galay</p>
            <p className="mt-1 text-base font-bold tabular-nums text-income sm:text-lg">
              {formatMoney(totals.income, ctx.currencyCode)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Baxay</p>
            <p className="mt-1 text-base font-bold tabular-nums text-expense sm:text-lg">
              {formatMoney(totals.expense, ctx.currencyCode)}
            </p>
          </div>
          <div
            data-balance-status={status}
            className={`rounded-xl border-2 p-3 ${
              status === "below" ? "border-expense bg-expense-soft" : status === "above" ? "border-income bg-income-soft" : "border-border bg-card"
            }`}
          >
            <p className="text-xs text-muted-foreground">Haraaga</p>
            <p className="mt-1 text-base font-bold tabular-nums text-foreground sm:text-lg">
              {formatMoney(totals.net, ctx.currencyCode)}
            </p>
          </div>
        </section>

        {status === "below" && (
          <p role="status" className="rounded-xl border-2 border-expense bg-expense-soft px-3 py-2 text-sm font-semibold text-expense">
            🚨 Haraagaagu wuu ka hooseeyaa xadka laga rabo ({formatMoney(branch.target_amount, ctx.currencyCode)}). Waxaa dhiman{" "}
            {formatMoney(branch.target_amount - totals.net, ctx.currencyCode)}.
          </p>
        )}
        {status === "above" && (
          <p role="status" className="rounded-xl border-2 border-income bg-income-soft px-3 py-2 text-sm font-semibold text-income">
            Hambalyo! Xisaabtaadu way ka badatay xadkii loo baahnaa 🎉
          </p>
        )}

        <Tabs defaultValue="ledger" className="space-y-5">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="ledger">Xisaabta</TabsTrigger>
            <TabsTrigger value="messages" className="gap-1.5">
              Fariimaha
              <UnreadBadge count={messaging.unreadTotal} />
            </TabsTrigger>
          </TabsList>

          <TabsContent value="messages">
            <MessagesPanel messaging={messaging} />
          </TabsContent>

          <TabsContent value="ledger" className="space-y-6">
        <Card className="border-border shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Soo dir xisaab cusub (7-da qaybood)</CardTitle>
              {branch.target_amount > 0 && (
                <span className="rounded-md bg-accent px-2.5 py-1 text-xs font-semibold tabular-nums text-accent-foreground">
                  Laga rabo: {formatMoney(branch.target_amount, ctx.currencyCode)}
                </span>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {deficitAlert && (
              <div
                role="alert"
                className="mb-4 rounded-xl border-2 border-expense bg-expense-soft p-4 text-expense space-y-2.5"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 animate-pulse" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold">
                      DIGNIIN! Wadarta 7-da qaybood way ka yar tahay intii laga rabay!
                    </p>
                    <p className="text-sm font-semibold tabular-nums">
                      Cadadka dhiman: {formatMoney(targetCheck.shortfall, ctx.currencyCode)} (Laga rabo:{" "}
                      {formatMoney(deficitAlert.targetAmount, ctx.currencyCode)})
                    </p>
                    <p className="text-xs">
                      Dirista iyo ogeysiiska Admin-ka waa la joojiyay. Fadlan sax xisaabta ilaa ay gaarto cadadka laga rabo.
                    </p>
                  </div>
                </div>
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {ACCOUNTING_CATEGORIES.map((category) => (
                  <div key={category.key} className="space-y-1.5">
                    <Label htmlFor={`cat-${category.key}`} className="text-xs">
                      {category.label} ({ctx.currencyCode})
                    </Label>
                    <Input
                      id={`cat-${category.key}`}
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      value={categoryInputs[category.key] ?? ""}
                      onChange={(e) =>
                        setCategoryInputs((prev) => ({ ...prev, [category.key]: e.target.value }))
                      }
                      placeholder="0.00"
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-2 rounded-xl border border-border bg-accent/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-muted-foreground">Wadarta 7-da qaybood</p>
                  <p className="text-base font-bold tabular-nums text-foreground">
                    {formatMoney(totalIncome, ctx.currencyCode)}
                  </p>
                </div>
                {branch.target_amount > 0 && (
                  <>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-1.5 rounded-full ${targetCheck.ok ? "bg-income" : "bg-expense"}`}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <p className={`text-xs font-medium ${targetCheck.ok ? "text-income" : "text-expense"}`}>
                      {targetCheck.ok
                        ? "Waa fiican yahay — xisaabtu way gaartay intii laga rabay."
                        : `Weli waxaa dhiman ${formatMoney(targetCheck.shortfall, ctx.currencyCode)}`}
                    </p>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="expense">Lacagta baxday ({ctx.currencyCode})</Label>
                  <Input id="expense" type="number" step="0.01" min="0" inputMode="decimal" value={expense} onChange={(e) => setExpense(e.target.value)} placeholder="0.00" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="entryDate">Taariikhda</Label>
                  <Input id="entryDate" type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} required />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="notes">Faahfaahin</Label>
                <Textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Tusaale: Iibka maanta iyo kharashka korontada..." />
              </div>

              <div className="space-y-1.5">
                <Label>Cod la duubay (ikhtiyaari)</Label>
                <VoiceRecorder value={audio} onChange={setAudio} disabled={submitting} />
              </div>

              <Button type="submit" className="w-full gap-2" disabled={submitting}>
                <Send className="h-4 w-4" />
                {submitting ? "Waa la dirayaa..." : "Dir Xisaabta & Ogeysii Admin-ka"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <section className="space-y-3">
          <h2 className="text-base font-semibold text-foreground">Diiwaanka {branch.name}</h2>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Waa la soo dejinayaa...</p>
          ) : entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Weli wax xisaab ah laguma darin {branch.name}.
            </div>
          ) : (
            <div className="space-y-2.5">
              {entries.map((entry) => {
                const inc = Number(entry.income);
                const exp = Number(entry.expense);
                const categories = nonZeroCategories(parseCategoryAmounts(entry.category_amounts));
                return (
                  <div key={entry.id} className="rounded-xl border border-border bg-card p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        {formatEntryDate(entry.entry_date)}
                      </span>
                      <div className="flex items-center gap-3 text-sm font-semibold tabular-nums">
                        <span className="text-income">+{formatMoney(inc, ctx.currencyCode)}</span>
                        <span className="text-expense">-{formatMoney(exp, ctx.currencyCode)}</span>
                      </div>
                    </div>
                    {categories.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {categories.map((category) => (
                          <span
                            key={category.key}
                            className="rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-accent-foreground"
                          >
                            {category.label} {formatMoney(category.amount, ctx.currencyCode)}
                          </span>
                        ))}
                      </div>
                    )}
                    {entry.notes && <p className="mt-1.5 text-sm text-foreground">{entry.notes}</p>}
                    {entry.voice_note_path && (
                      <VoiceNotePlayer path={entry.voice_note_path} durationSec={entry.voice_note_duration_sec} />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
