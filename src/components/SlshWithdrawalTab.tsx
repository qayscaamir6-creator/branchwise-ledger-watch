import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownToLine, Camera, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { collectSlshTransfers, confirmSlshWithdrawal, readWithdrawalScreenshot } from "@/lib/slsh.functions";
import { currentBusinessDate } from "@/lib/reconciliation";
import { useWithdrawalAccount } from "@/hooks/useWithdrawalAccount";
import { formatEntryDate } from "@/lib/format";
import {
  canSaveSlshWithdrawal,
  formatSlsh,
  matchBranch,
  parseSlshAmount,
  pooledBalance,
  totalOwed,
  transferSummary,
  validateWithdrawalRows,
  withdrawalTotal,
  WITHDRAWAL_ACCOUNT_NAME,
  type OwedRow,
  type SlshAlias,
  type TransferOutcome,
} from "@/lib/slsh";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type DraftRow = { key: number; sourceName: string; branchId: string; amount: string };

/** Shrinks a phone screenshot so it uploads quickly; the text stays readable. */
async function imageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Sawirka lama diyaarin karin.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.88);
}

export function SlshWithdrawalTab({ ctx, readOnly = false }: { ctx: UserContextDto; readOnly?: boolean }) {
  const queryClient = useQueryClient();
  const account = useWithdrawalAccount(ctx.userId);
  const readScreenshot = useServerFn(readWithdrawalScreenshot);
  const confirmWithdrawal = useServerFn(confirmSlshWithdrawal);
  const readMutation = useMutation({ mutationFn: readScreenshot });
  const saveMutation = useMutation({ mutationFn: confirmWithdrawal });
  const collectTransfers = useServerFn(collectSlshTransfers);
  const collectMutation = useMutation({ mutationFn: collectTransfers });
  const [collecting, setCollecting] = useState(false);
  const staff = ctx.role === "branch";
  const canSave = canSaveSlshWithdrawal(ctx.isMainAdmin, staff ? ctx.branch?.id ?? null : null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftRow[] | null>(null);
  const [batchDate, setBatchDate] = useState(() => currentBusinessDate());

  const { data, isLoading, isError } = useQuery({
    queryKey: ["slsh-ledger", ctx.userId],
    queryFn: async () => {
      const [balances, owed, batches, entries] = await Promise.all([
        supabase.rpc("slsh_account_balances"),
        supabase.rpc("slsh_owed_balances"),
        staff ? Promise.resolve({ data: [], error: null }) : supabase
          .from("slsh_withdrawal_batches")
          .select("id, batch_date, total_amount, created_label, created_at, central_account_number")
          .order("batch_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("slsh_ledger_entries")
          .select("batch_id, branch_id, source_name, amount, created_at")
          .not("branch_id", "is", null)
          .order("created_at", { ascending: false })
          .limit(600),
      ]);
      if (balances.error) throw balances.error;
      if (owed.error) throw owed.error;
      if (batches.error) throw batches.error;
      if (entries.error) throw entries.error;
      const owedRows: OwedRow[] = (owed.data ?? []).map((row) => ({ branchId: row.branch_id, owed: Number(row.owed), stuck: row.stuck, failed: row.failed }));
      return { balances: balances.data ?? [], owed: owedRows, batches: batches.data ?? [], entries: entries.data ?? [] };
    },
  });

  const branchName = useMemo(() => new Map(ctx.branches.map((b) => [b.id, b.name])), [ctx.branches]);
  const balanceOf = (branchId: string | null) =>
    Number(data?.balances.find((row) => row.branch_id === branchId)?.balance ?? 0);
  const owedRows = data?.owed ?? [];
  const owedOf = (branchId: string) => owedRows.find((row) => row.branchId === branchId);
  const owedTotal = totalOwed(owedRows);
  const refreshLedger = async () => {
    await queryClient.invalidateQueries({ queryKey: ["slsh-ledger"] });
    await queryClient.invalidateQueries({ queryKey: ["withdrawal-account-number"] });
    await queryClient.invalidateQueries({ queryKey: ["audit-log"] });
  };
  /** MacroDroid only confirms that it received the order, so the wording never claims the money has arrived. */
  const reportTransfers = (outcomes: readonly TransferOutcome[]) => {
    const summary = transferSummary(outcomes, (id) => branchName.get(id) ?? ctx.branch?.name ?? "Meherad");
    if (summary.ok) toast.success(summary.text, { duration: 9000 });
    else toast.warning(summary.text, { duration: 12_000 });
  };
  const handleCollect = async () => {
    if (collecting || saving) return;
    setCollecting(true);
    try {
      const result = await collectMutation.mutateAsync({});
      reportTransfers(result.transfers);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Wareejinta lama bilaabi karin.");
    } finally {
      await refreshLedger();
      setCollecting(false);
    }
  };
  const settle = useMutation({
    mutationFn: async (input: { branchId: string; received: boolean }) => {
      const { error } = await supabase.rpc("settle_slsh_transfers", { _branch_id: input.branchId, _received: input.received });
      if (error) throw error;
      return input.received;
    },
    onSuccess: async (received) => { await refreshLedger(); toast.success(received ? "Waa la calaamadeeyay: lacagtii waa la helay ✅" : "Dib ayaa loo furay; mar kale waa la isku dayi karaa."); },
    onError: (error) => toast.error(error.message),
  });
  const aliases = useMemo<SlshAlias[]>(
    () => (data?.entries ?? []).flatMap((e) => (e.branch_id && e.source_name ? [{ sourceName: e.source_name, branchId: e.branch_id }] : [])),
    [data?.entries],
  );

  const parsedRows = (draft ?? []).map((row) => ({
    sourceName: row.sourceName,
    branchId: row.branchId || null,
    amount: parseSlshAmount(row.amount) ?? 0,
  }));
  const total = withdrawalTotal(parsedRows);

  const newRow = (sourceName = "", branchId = "", amount = ""): DraftRow => ({ key: nextKey.current++, sourceName, branchId, amount });
  const updateRow = (key: number, patch: Partial<DraftRow>) =>
    setDraft((rows) => (rows ?? []).map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Fadlan dooro sawir.");
      return;
    }
    setReading(true);
    try {
      const imageDataUrl = await imageToDataUrl(file);
      setPreview(imageDataUrl);
      const result = await readMutation.mutateAsync({ data: { imageDataUrl } });
      if (result.rows.length === 0) {
        toast.error(staff ? "Sawirka lagama helin lacagta meheraddaada. Sawir cad oo meheraddaada ah soo geli." : "AI-gu sawirka kama helin magacyo iyo lacag SLSH. Gacanta ku geli ama sawir kale soo geli.");
        setDraft(staff ? null : [newRow()]);
      } else {
        setDraft(result.rows.map((row) => newRow(row.name, matchBranch(row.name, ctx.branches, aliases) ?? "", String(row.amount))));
        toast.success(`${result.rows.length} saf ayaa laga akhriyay sawirka. Hubi ka hor kaydinta.`);
      }
      setBatchDate(currentBusinessDate());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sawirka lama akhrin karin.");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSave = async (collect = false) => {
    if (saving || collecting) return;
    const problem = validateWithdrawalRows(parsedRows);
    if (problem) {
      toast.error(problem);
      return;
    }
    setSaving(true);
    try {
      const result = await saveMutation.mutateAsync({ data: {
        batchDate,
        items: parsedRows.map((row) => ({ branchId: row.branchId ?? "", sourceName: row.sourceName.trim(), amount: row.amount })),
        collect,
      } });
      // The list is saved even when a phone could not be reached; what was not sent stays under "Lacagta laga rabo".
      setDraft(null);
      setPreview(null);
      if (result.transferError) toast.warning(`Liiska waa la kaydiyay, laakiin wareejinta lama bilaabin: ${result.transferError}`, { duration: 12_000 });
      else if (result.transfers.length > 0) reportTransfers(result.transfers);
      else toast.success(`Waa la kaydiyay ✅ ${formatSlsh(total)} ayaa laga rabaa meheradaha ilaa loo wareejiyo Akoonka Dhexe.`);
      await refreshLedger();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Lacag-bixinta lama kaydin karin.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-5" data-testid="slsh-tab">
      <div className="rounded-2xl border border-gold bg-navy p-4 text-navy-foreground shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{staff ? `Lacag-bixinta ${ctx.branch?.name ?? ""} • SLSH oo keliya` : "Akoonka Dhexe • Sanduuqa ay wadaagaan dhammaan meheraduhu • SLSH oo keliya"}</p>
        <h2 className="mt-0.5 text-lg font-extrabold leading-tight">
          {WITHDRAWAL_ACCOUNT_NAME} <span className="whitespace-nowrap" data-testid="withdrawal-account-number">{account.data ? `(${account.data})` : "…"}</span>
        </h2>
        {!staff && <p className="mt-2 text-3xl font-extrabold tabular-nums" data-testid="slsh-central-balance">
          {isLoading ? "…" : formatSlsh(pooledBalance(balanceOf(null), owedRows))}
        </p>}
        {!staff && owedTotal > 0 && <p className="mt-1 text-sm font-bold" data-testid="slsh-owed-total">Weli laga rabo meheradaha: {formatSlsh(owedTotal)}</p>}
        <p className="mt-1 text-xs opacity-80">{staff ? "Sawirka ka akhri lacagta meheraddaada oo keliya, hubi, kadib xaqiiji. Marka aad xaqiijiso, taleefanka meheradda ayaa si toos ah ugu wareejinaya Akoonka Dhexe. Sarrif ma jiro." : "Wadarta lacagta meheradaha oo dhan u soo wareejiyeen sanduuqa dhexe. Ma aha jeeb gaar ah oo Admin-ka. Sarrif laguma sameeyo."}</p>
        {account.isError && <p role="alert" className="mt-2 text-sm">Lambarka akoonka dhexe lama soo dejin karin. Mar kale fur tab-kan.</p>}
        {canSave ? (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              data-testid="slsh-file"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <Button
              type="button"
              size="lg"
              disabled={readOnly || reading || saving || !account.data || account.isError}
              onClick={() => fileRef.current?.click()}
              data-theme="cash"
              className="dashboard-action mt-4 h-auto min-h-14 w-full gap-2 whitespace-normal py-3 text-base font-bold"
            >
              {reading ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <Camera className="h-5 w-5 shrink-0" />}
              {reading ? "AI-gu wuxuu akhrinayaa sawirka…" : "Soo geli Sawirka Lacag-bixinta (Upload Withdrawal Screenshot)"}
            </Button>
            {owedTotal > 0 && !draft && (
              <Button
                type="button"
                size="lg"
                disabled={readOnly || collecting || saving || reading}
                onClick={() => void handleCollect()}
                data-testid="slsh-collect"
                className="mt-2 h-auto min-h-14 w-full gap-2 whitespace-normal bg-income py-3 text-base font-bold text-income-foreground hover:bg-income/90"
              >
                {collecting ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <ArrowDownToLine className="h-5 w-5 shrink-0" />}
                {staff ? `U wareeji Akoonka Dhexe ${formatSlsh(owedTotal)} (Isku day mar kale)` : `Ka soo wada jar ${ctx.branches.length}-da Meheradood (Collect from All Branches)`}
              </Button>
            )}
          </>
        ) : (
          <p className="mt-3 rounded-lg bg-navy-foreground/10 px-3 py-2 text-xs">Admin Guud oo keliya ayaa soo gelin kara sawirka oo kaydin kara lacag-bixinta.</p>
        )}
      </div>

      {draft && (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-3 shadow-sm" data-testid="slsh-review">
          <div>
            <h3 className="text-base font-bold text-foreground">Hubi liiska ka hor kaydinta (SLSH)</h3>
            <p className="text-xs text-muted-foreground">Sax magaca, meheradda ama lacagta haddii AI-gu khaldamay. Lacag kasta waa SLSH.</p>
          </div>
          {preview && !staff && (
            <img src={preview} alt="Sawirka la soo geliyay" className="max-h-64 w-full rounded-lg border border-border bg-muted object-contain" />
          )}
          <ul className="space-y-2">
            {draft.map((row) => (
              <li key={row.key} className="space-y-2 rounded-xl border border-border bg-background p-2.5">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <Input
                    value={row.sourceName}
                    onChange={(e) => updateRow(row.key, { sourceName: e.target.value })}
                    placeholder="Magaca sawirka ku qoran"
                    aria-label="Magaca sawirka ku qoran"
                    maxLength={120}
                    className="h-9 min-w-0 text-sm font-semibold"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Ka saar ${row.sourceName || "safka"}`}
                    onClick={() => setDraft((rows) => (rows ?? []).filter((r) => r.key !== row.key))}
                    className="h-9 w-9 shrink-0 text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={row.branchId}
                    onChange={(e) => updateRow(row.key, { branchId: e.target.value })}
                    aria-label={`Meheradda: ${row.sourceName}`}
                    className={`h-9 min-w-0 rounded-md border bg-background px-2 text-sm ${row.branchId ? "border-input" : "border-destructive text-destructive"}`}
                  >
                    <option value="">Dooro meheradda…</option>
                    {ctx.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <div className="relative min-w-0">
                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted-foreground">SLSH</span>
                    <Input
                      value={row.amount}
                      onChange={(e) => updateRow(row.key, { amount: e.target.value })}
                      inputMode="decimal"
                      placeholder="0"
                      aria-label={`Lacagta SLSH: ${row.sourceName}`}
                      className="h-9 pl-11 text-right text-sm font-bold tabular-nums"
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" size="sm" onClick={() => setDraft((rows) => [...(rows ?? []), newRow()])} className="gap-1.5">
            <Plus className="h-4 w-4" />
            Ku dar saf
          </Button>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-gold-soft px-3 py-2.5 text-gold-foreground">
            <span className="min-w-0 text-sm font-bold">WADARTA → {WITHDRAWAL_ACCOUNT_NAME}</span>
            <span className="text-lg font-extrabold tabular-nums" data-testid="slsh-review-total">{formatSlsh(total)}</span>
          </div>
          <label className="block text-xs font-semibold text-muted-foreground">
            Taariikhda
            <Input type="date" value={batchDate} max={currentBusinessDate()} onChange={(e) => setBatchDate(e.target.value || currentBusinessDate())} className="mt-1 h-9" />
          </label>
          {!staff && (
            <Button
              type="button"
              disabled={saving || reading || draft.length === 0}
              onClick={() => void handleSave(true)}
              data-testid="slsh-save-collect"
              className="h-auto min-h-14 w-full gap-2 whitespace-normal bg-income py-3 text-base font-bold text-income-foreground hover:bg-income/90"
            >
              {saving ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <ArrowDownToLine className="h-5 w-5 shrink-0" />}
              Ka soo wada jar {ctx.branches.length}-da Meheradood (Collect from All Branches)
            </Button>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Button
              type="button"
              disabled={saving || reading || draft.length === 0}
              onClick={() => void handleSave()}
              className={`h-auto gap-2 whitespace-normal py-3 text-base font-bold ${staff ? "bg-income text-income-foreground hover:bg-income/90" : "border border-income bg-background text-income hover:bg-income-soft"}`}
            >
              {saving && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
              {staff ? "Xaqiiji oo U Wareeji Akoonka Dhexe (Confirm & Transfer)" : "Xaqiiji oo Kaydi (Confirm & Save)"}
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => { setDraft(null); setPreview(null); }} className="h-auto">
              Jooji
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-base font-semibold text-foreground">{staff ? "Lacagta SLSH ee laga rabo Meheraddaada" : "Lacagta SLSH ee laga rabo Meheradaha"}</h3>
        {isError ? (
          <p className="text-sm text-destructive">Diiwaanka SLSH lama soo dejin karin. Mar kale isku day.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="slsh-branch-balances">
            {ctx.branches.map((b) => {
              const row = owedOf(b.id);
              const owed = row?.owed ?? 0;
              return (
                <li key={b.id} className="space-y-1.5 px-3 py-2.5" data-owed-branch={b.name}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <span className="min-w-0 break-words text-sm font-semibold text-foreground">{b.name}</span>
                    <span className={`text-sm font-bold tabular-nums ${owed > 0 ? "text-destructive" : "text-income"}`}>{owed > 0 ? formatSlsh(owed) : "SLSH 0 ✅"}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">Wadarta loo wareejiyay Akoonka Dhexe: {formatSlsh(Math.abs(balanceOf(b.id)) - owed)}</p>
                  {row?.stuck && <p className="text-xs font-semibold text-destructive">Natiijada wareejintii u dambaysay lama hubo. Hubi taleefanka meheradda ka hor intaadan mar kale dirin.</p>}
                  {row?.failed && !row.stuck && <p className="text-xs font-semibold text-destructive">Wareejintii u dambaysay ma dhicin. Mar kale isku day.</p>}
                  {ctx.isMainAdmin && owed > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" disabled={readOnly || settle.isPending} onClick={() => settle.mutate({ branchId: b.id, received: true })}>Waa la helay ✔ (gacanta)</Button>
                      {row?.stuck && <Button type="button" size="sm" variant="outline" disabled={readOnly || settle.isPending} onClick={() => settle.mutate({ branchId: b.id, received: false })}>Dib u fur si loo diro</Button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        {staff ? <>
          <h3 className="text-base font-semibold text-foreground">Lacag-bixinnada SLSH ee {ctx.branch?.name}</h3>
          <ul className="space-y-2" data-testid="slsh-own-history">
            {data?.entries.map((entry, i) => <li key={i} className="flex justify-between gap-2 rounded-xl border border-border bg-card p-3 text-sm"><span>{formatEntryDate(entry.created_at.slice(0, 10))}</span><span className="font-bold text-destructive">{formatSlsh(Number(entry.amount))}</span></li>)}
          </ul>
          {!isLoading && !data?.entries.length && <p className="text-sm text-muted-foreground">Weli lacag-bixin SLSH ah lama kaydin.</p>}
        </> : <>
        <h3 className="text-base font-semibold text-foreground">Lacag-bixinnadii la kaydiyay</h3>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Waa la soo dejinayaa...</p>
        ) : (data?.batches.length ?? 0) === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Weli lacag-bixin SLSH ah lama kaydin.</div>
        ) : (
          <ul className="space-y-2" data-testid="slsh-batches">
            {data?.batches.map((batch) => (
              <li key={batch.id} className="rounded-xl border border-border bg-card p-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <p className="min-w-0 text-sm font-semibold text-foreground">
                    {formatEntryDate(batch.batch_date)}
                    {batch.created_label && <span className="ml-1.5 text-[11px] font-medium text-muted-foreground">{batch.created_label}</span>}
                  </p>
                  <span className="text-sm font-extrabold tabular-nums text-foreground">+{formatSlsh(Number(batch.total_amount))}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Withdrawal Money ({batch.central_account_number ?? "Lambarkii hore lama diiwaangelin"})</p>
                <ul className="mt-1.5 space-y-0.5">
                  {data.entries
                    .filter((e) => e.batch_id === batch.id)
                    .map((e, i) => (
                      <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-xs text-muted-foreground">
                        <span className="min-w-0 break-words">
                          {branchName.get(e.branch_id ?? "") ?? "Meherad"}
                          {e.source_name && normalizedDiffers(e.source_name, branchName.get(e.branch_id ?? "") ?? "") ? ` (${e.source_name})` : ""}
                        </span>
                        <span className="tabular-nums text-destructive">{formatSlsh(Number(e.amount))}</span>
                      </li>
                    ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        </>}
      </div>
    </section>
  );
}

function normalizedDiffers(a: string, b: string): boolean {
  return a.trim().toLowerCase() !== b.trim().toLowerCase();
}
