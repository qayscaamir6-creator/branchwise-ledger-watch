import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, LogOut, Send, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createAccountingEntry, type UserContextDto } from "@/lib/accounting.functions";
import { checkTargetAmount, computeTotals, formatEntryDate, formatMoney } from "@/lib/format";
import { startSirenAlarm, stopSirenAlarm } from "@/lib/siren";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VoiceRecorder, type RecordedAudio } from "./VoiceRecorder";
import { VoiceNotePlayer } from "./VoiceNotePlayer";

interface BranchViewProps {
  ctx: UserContextDto;
  onSignOut: () => void;
}

export function BranchView({ ctx, onSignOut }: BranchViewProps) {
  const branch = ctx.branch!;
  const queryClient = useQueryClient();
  const submitEntryFn = useServerFn(createAccountingEntry);

  const today = new Date().toISOString().slice(0, 10);
  const [entryDate, setEntryDate] = useState(today);
  const [income, setIncome] = useState("");
  const [expense, setExpense] = useState("");
  const [notes, setNotes] = useState("");
  const [audio, setAudio] = useState<RecordedAudio | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deficitAlert, setDeficitAlert] = useState<{ shortfall: number; targetAmount: number } | null>(null);
  const [sirenActive, setSirenActive] = useState(false);

  useEffect(() => {
    return () => stopSirenAlarm();
  }, []);

  useEffect(() => {
    if (!deficitAlert) return;
    const val = income.trim() === "" ? 0 : Number(income);
    if (Number.isFinite(val) && checkTargetAmount(val, branch.target_amount).ok) {
      stopSirenAlarm();
      setSirenActive(false);
      setDeficitAlert(null);
    }
  }, [income, branch.target_amount, deficitAlert]);

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["branch-entries", branch.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accounting_entries")
        .select("id, entry_date, income, expense, notes, voice_note_path, voice_note_duration_sec, created_at")
        .eq("branch_id", branch.id)
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const totals = computeTotals(entries.map((e) => ({ income: Number(e.income), expense: Number(e.expense) })));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const incomeVal = income.trim() === "" ? 0 : Number(income);
    const expenseVal = expense.trim() === "" ? 0 : Number(expense);

    if (!Number.isFinite(incomeVal) || incomeVal < 0 || !Number.isFinite(expenseVal) || expenseVal < 0) {
      toast.error("Fadlan geli tirooyin sax ah (oo aan ka yarayn eber).");
      return;
    }
    if (incomeVal === 0 && expenseVal === 0 && !audio) {
      toast.error("Geli lacagta soo gashay, tan baxday, ama duub cod.");
      return;
    }

    const targetCheck = checkTargetAmount(incomeVal, branch.target_amount);
    if (!targetCheck.ok) {
      setDeficitAlert({ shortfall: targetCheck.shortfall, targetAmount: targetCheck.targetAmount });
      setSirenActive(true);
      startSirenAlarm();
      return;
    }

    stopSirenAlarm();
    setSirenActive(false);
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

      const result = await submitEntryFn({
        data: {
          branchId: branch.id,
          entryDate,
          income: incomeVal,
          expense: expenseVal,
          notes,
          voiceNotePath,
          voiceNoteDurationSec: audio ? audio.durationSec : null,
        },
      });

      setIncome("");
      setExpense("");
      setNotes("");
      if (audio?.previewUrl) URL.revokeObjectURL(audio.previewUrl);
      setAudio(null);
      await queryClient.invalidateQueries({ queryKey: ["branch-entries", branch.id] });

      if (result.whatsapp.sent) {
        toast.success("Xisaabta waa la kaydiyay, ogeysiis WhatsApp ahna waa loo diray Admin-ka.");
      } else {
        toast.success("Xisaabta waa la kaydiyay.");
      }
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
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Haraaga</p>
            <p className="mt-1 text-base font-bold tabular-nums text-foreground sm:text-lg">
              {formatMoney(totals.net, ctx.currencyCode)}
            </p>
          </div>
        </section>

        <Card className="border-border shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Soo dir xisaab cusub</CardTitle>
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
                      DIGNIIN! Xisaabtu way ka yar tahay intii laga rabay!
                    </p>
                    <p className="text-sm font-semibold tabular-nums">
                      Cadadka dhiman: {formatMoney(deficitAlert.shortfall, ctx.currencyCode)} (Laga rabo:{" "}
                      {formatMoney(deficitAlert.targetAmount, ctx.currencyCode)})
                    </p>
                    <p className="text-xs">
                      Dirista iyo fariinta WhatsApp-ka waa la joojiyay. Fadlan sax xisaabta ilaa ay gaarto cadadka laga rabo.
                    </p>
                  </div>
                </div>
                {sirenActive && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      stopSirenAlarm();
                      setSirenActive(false);
                    }}
                    className="gap-1.5"
                  >
                    <VolumeX className="h-4 w-4" />
                    Dami codka alarm-ka
                  </Button>
                )}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="income">Lacagta soo gashay ({ctx.currencyCode})</Label>
                  <Input id="income" type="number" step="0.01" min="0" inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="0.00" />
                </div>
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
      </main>
    </div>
  );
}