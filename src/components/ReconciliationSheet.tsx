import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { formatEntryDate } from "@/lib/format";
import {
  buildDailyReport,
  canWriteClosing,
  canWriteDeduction,
  closingDifference,
  differenceStatus,
  formatDifference,
  formatSheetMoney,
  profitSummary,
  reconciliationAmounts,
  sheetDeficits,
  sheetTotals,
  TOTAL_ROW_NAME,
  type SheetRow,
} from "@/lib/reconciliation";
import { playSirenBurst, stopSirenAlarm } from "@/lib/siren";
import type { DailyClosing } from "@/hooks/useDailyClosings";
import { useServerFn } from "@tanstack/react-start";
import { dispatchPushes } from "@/lib/push.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface ReconciliationSheetProps {
  ctx: UserContextDto;
}

function parseAmount(text: string): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : Number.NaN;
}

function DifferenceCell({ difference }: { difference: number | null }) {
  if (difference === null) return <span className="text-muted-foreground">—</span>;
  const status = differenceStatus(difference);
  if (status === "above") return <span className="font-semibold text-income">{formatDifference(difference)}</span>;
  if (status === "equal") return <span className="text-muted-foreground">$0</span>;
  return (
    <span className="font-extrabold text-expense">
      {formatSheetMoney(difference)}{" "}
      <span className="mt-0.5 inline-block rounded-sm bg-expense px-1 py-0.5 text-[10px] font-bold leading-none text-expense-foreground">
        ⚠ Wuu dhiman yahay
      </span>
    </span>
  );
}

/** The daily reconciliation table: target capital, today's closing balance and the difference for every branch. */
export function ReconciliationSheet({ ctx }: ReconciliationSheetProps) {
  const queryClient = useQueryClient();
  const isAdmin = ctx.role === "admin" && ctx.isMainAdmin;
  const ownBranchId = ctx.branch?.id ?? null;
  const dispatchPushesFn = useServerFn(dispatchPushes);

  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [deductions, setDeductions] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [commissionText, setCommissionText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const { data: savedForDate = [], isPending: loadingClosings, isError: closingsError } = useQuery({
    queryKey: ["daily-closings", date],
    queryFn: async (): Promise<DailyClosing[]> => {
      const { data, error } = await supabase.from("daily_closings")
        .select("id, branch_id, closing_date, closing_balance, submitted_amount, deducted_amount, target_amount, notes")
        .eq("closing_date", date).order("branch_id");
      if (error) throw error;
      return (data ?? []).map((row) => ({ ...row, closing_balance: Number(row.closing_balance), target_amount: Number(row.target_amount) }));
    },
  });
  const canEdit = (branchId: string) => !loadingClosings && !closingsError && canWriteClosing(isAdmin, ownBranchId, branchId, savedForDate.some((row) => row.branch_id === branchId));
  const canSubmit = isAdmin || (ownBranchId !== null && canEdit(ownBranchId));
  const savedSignature = savedForDate.map((row) => `${row.branch_id}:${row.submitted_amount}:${row.deducted_amount}:${row.notes}`).sort().join("|");

  // Saved figures for the chosen date fill the sheet, so a correction starts from what was sent.
  useEffect(() => {
    setInputs((prev) => {
      const next = { ...prev };
      for (const row of savedForDate) {
        if (!canEdit(row.branch_id) || !(row.branch_id in next)) next[row.branch_id] = String(row.submitted_amount ?? row.closing_balance);
      }
      return next;
    });
    setDeductions((prev) => {
      const next = { ...prev };
      for (const row of savedForDate) {
        if (!isAdmin || !(row.branch_id in next)) next[row.branch_id] = String(row.deducted_amount ?? 0);
      }
      return next;
    });
    const ownNote = savedForDate.find((row) => (isAdmin ? row.notes : row.branch_id === ownBranchId))?.notes;
    setNotes(ownNote ?? "");
    setSubmitted(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, savedSignature]);

  const { data: report } = useQuery({
    queryKey: ["daily-report", date],
    queryFn: async () => {
      const { data, error } = await supabase.from("daily_reports").select("commission").eq("report_date", date).maybeSingle();
      if (error) throw error;
      return { commission: Number(data?.commission ?? 0) };
    },
  });
  const savedCommission = report?.commission ?? 0;
  useEffect(() => {
    setCommissionText(savedCommission > 0 ? String(savedCommission) : "");
  }, [savedCommission, date]);

  const rows: SheetRow[] = ctx.branches.map((branch) => {
    const parsed = parseAmount(inputs[branch.id] ?? "");
    const deduction = parseAmount(deductions[branch.id] ?? "") ?? 0;
    const submitted = parsed === null || Number.isNaN(parsed) ? null : parsed;
    const deducted = Number.isNaN(deduction) ? 0 : deduction;
    return { branchId: branch.id, name: branch.name, target: branch.target_amount, submitted, deducted,
      closing: submitted === null ? null : reconciliationAmounts(submitted, deducted, branch.target_amount).closing };
  });
  const totals = sheetTotals(rows);
  const deficits = sheetDeficits(rows);
  const commissionValue = isAdmin ? (parseAmount(commissionText) ?? 0) : savedCommission;
  const profit = profitSummary(rows, Number.isNaN(commissionValue) ? 0 : commissionValue);
  useEffect(() => () => stopSirenAlarm(), []);
  const deficitSignature = deficits.map((item) => item.missing).join(",");
  useEffect(() => { if (!deficitSignature) stopSirenAlarm(); }, [deficitSignature]);
  const totalShort = deficits.some((item) => item.name === TOTAL_ROW_NAME);

  const saveTarget = async (branchId: string, text: string, current: number) => {
    if (!isAdmin) return;
    const value = Number(text);
    if (text.trim() === "" || !Number.isFinite(value) || value < 0) {
      toast.error("Geli raasamaal sax ah.");
      return;
    }
    if (value === current) return;
    const { error } = await supabase.from("branches").update({ target_amount: value }).eq("id", branchId);
    if (error) {
      toast.error("Raasamaalka lama kaydin. Mar kale isku day.");
      return;
    }
    toast.success("Raasamaalka laga rabo waa la beddelay.");
    await queryClient.invalidateQueries({ queryKey: ["my-context"] });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || loadingClosings || closingsError) return;
    const toSave: { branch_id: string; closing_date: string; submitted_amount: number; deducted_amount?: number; notes: string }[] = [];
    for (const branch of ctx.branches) {
      if (!canEdit(branch.id)) continue;
      const parsed = parseAmount(inputs[branch.id] ?? "");
      if (parsed === null) continue;
      if (Number.isNaN(parsed)) {
        toast.error(`${branch.name}: geli tiro sax ah (oo aan ka yarayn eber).`);
        return;
      }
      const deduction = parseAmount(deductions[branch.id] ?? "") ?? 0;
      if (isAdmin && Number.isNaN(deduction)) {
        toast.error(`${branch.name}: geli lacagta laga jaray oo sax ah.`);
        return;
      }
      toSave.push({ branch_id: branch.id, closing_date: date, submitted_amount: parsed, notes: notes.trim(),
        ...(isAdmin ? { deducted_amount: deduction } : {}) });
    }
    if (toSave.length === 0) {
      toast.error("Geli lacagta maanta la soo gudbiyay.");
      return;
    }
    if (isAdmin && Number.isNaN(parseAmount(commissionText) ?? 0)) {
      toast.error("Commission-ka: geli tiro sax ah.");
      return;
    }
    // The alarm starts inside the tap so phones allow the sound.
    if (deficits.length > 0) playSirenBurst(6000);

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc("save_reconciliation_rows", { _rows: toSave });
      if (error) throw new Error(error.message);
      if (isAdmin) {
        const { error: reportError } = await supabase
          .from("daily_reports")
          .upsert({ report_date: date, commission: parseAmount(commissionText) ?? 0, updated_by: ctx.userId }, { onConflict: "report_date" });
        if (reportError) throw new Error(reportError.message);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["daily-closings"] }),
        queryClient.invalidateQueries({ queryKey: ["daily-report"] }),
        queryClient.invalidateQueries({ queryKey: ["my-context"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-log"] }),
      ]);
      setSubmitted(true);
      void dispatchPushesFn().catch(() => undefined);
      if (deficits.length > 0) toast.error("Xisaabta waa la diray — 🚨 lacag ayaa ka dhiman!", { duration: 8000 });
      else toast.success("Xisaabta waa la diray, Admin-kana waa la ogeysiiyay.");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Dirista xisaabta way fashilantay.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    const text = buildDailyReport({ date, rows, commission: profit.commission, notes });
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Warbixinta waa la koobiyeeyay — ku dheji WhatsApp.");
    } catch {
      toast.error("Koobiyeynta way fashilantay.");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" data-testid="reconciliation-sheet">
      {deficits.length > 0 && (
        <div role="alert" data-testid="deficit-banner" className="alert-flash rounded-lg border-2 border-expense bg-expense px-3 py-3 text-expense-foreground">
          <p className="text-base font-extrabold">DIGNIIN 🚨: Lacag ayaa ka dhiman xisaabta!</p>
          <ul className="mt-1 space-y-0.5 text-sm font-semibold tabular-nums">
            {deficits.map((item) => (
              <li key={item.name}>
                {item.name}: waxaa dhiman {formatSheetMoney(item.missing)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-border bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
          <h2 className="text-base font-bold text-foreground">Shaxda Xisaabta Maalinlaha ah</h2>
          <span className="text-xs font-semibold tabular-nums text-muted-foreground">{formatEntryDate(date)}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] table-fixed border-collapse text-xs tabular-nums sm:text-sm">
            <colgroup>
              <col className="w-[18%]" /><col className="w-[14%]" /><col className="w-[16%]" />
              <col className="w-[16%]" /><col className="w-[16%]" /><col className="w-[20%]" />
            </colgroup>
            <thead>
              <tr className="bg-muted text-left text-[10px] font-bold uppercase leading-tight text-muted-foreground sm:text-xs">
                <th scope="col" className="px-2 py-2 sm:px-3">MEHERADDA</th>
                <th scope="col" className="px-1.5 py-2 text-right sm:px-3">TARGET</th>
                <th scope="col" className="px-1.5 py-2 text-right sm:px-3">SOO GUDBIYAY</th>
                <th scope="col" className="px-1.5 py-2 text-right sm:px-3">LAGA JARAY (-)</th>
                <th scope="col" className="px-1.5 py-2 text-right sm:px-3">XIDHITAANKA</th>
                <th scope="col" className="px-2 py-2 text-right sm:px-3">ISBEDDELKA</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const difference = row.closing === null ? null : closingDifference(row.closing, row.target);
                const short = difference !== null && difference < 0;
                const editable = isAdmin && canEdit(row.branchId);
                return (
                  <tr key={row.branchId} data-row={row.name} data-short={short} className={`border-t border-border ${short ? "bg-expense-soft" : ""}`}>
                    <th scope="row" className="px-2 py-2 text-left font-semibold break-words text-foreground sm:px-3">
                      {row.name}
                      {!isAdmin && row.branchId === ownBranchId && <span className="block text-[10px] font-medium text-muted-foreground">(adiga)</span>}
                    </th>
                    <td className="px-1.5 py-2 text-right sm:px-3">
                      {isAdmin ? (
                        <Input
                          key={`${row.branchId}-${row.target}`}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          defaultValue={row.target}
                          aria-label={`Raasamaalka laga rabo: ${row.name}`}
                          onBlur={(e) => void saveTarget(row.branchId, e.target.value, row.target)}
                          className="ml-auto h-9 w-full min-w-0 max-w-24 px-1 text-right text-xs sm:px-2 sm:text-sm"
                        />
                      ) : (
                        formatSheetMoney(row.target)
                      )}
                    </td>
                    <td className="px-1.5 py-2 text-right sm:px-3">
                      {editable ? (
                        <Input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          placeholder="0"
                          value={inputs[row.branchId] ?? ""}
                          aria-label={`Soo gudbiyay: ${row.name}`}
                          onChange={(e) => {
                            setSubmitted(false);
                            setInputs((prev) => ({ ...prev, [row.branchId]: e.target.value }));
                          }}
                          className="ml-auto h-9 w-full min-w-0 max-w-24 px-1 text-right text-xs font-semibold sm:px-2 sm:text-sm"
                        />
                      ) : row.submitted === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        formatSheetMoney(row.submitted ?? 0)
                      )}
                    </td>
                    <td className="px-1.5 py-2 text-right sm:px-3">
                      {canWriteDeduction(isAdmin) ? (
                        <div className="flex items-center justify-end gap-1 text-expense">
                          <span aria-hidden="true">−</span>
                          <Input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0"
                            value={deductions[row.branchId] ?? ""}
                            aria-label={`Laga jaray: ${row.name}`}
                            onChange={(e) => { setSubmitted(false); setDeductions((prev) => ({ ...prev, [row.branchId]: e.target.value })); }}
                            className="h-9 w-full min-w-0 max-w-24 px-1 text-right text-xs font-semibold sm:px-2 sm:text-sm" />
                        </div>
                      ) : <span className="font-semibold text-expense">−{formatSheetMoney(row.deducted ?? 0)}</span>}
                    </td>
                    <td className="px-1.5 py-2 text-right font-bold text-foreground sm:px-3" data-testid={`remaining-${row.name}`}>
                      {row.closing === null ? <span className="text-muted-foreground">—</span> : formatSheetMoney(row.closing)}
                    </td>
                    <td className="px-2 py-2 text-right sm:px-3" data-testid={`difference-${row.name}`}>
                      <DifferenceCell difference={difference} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr data-row={TOTAL_ROW_NAME} className={`border-t-2 border-foreground/30 font-extrabold text-foreground ${totalShort ? "bg-expense-soft" : "bg-muted"}`}>
                <th scope="row" className="px-2 py-2.5 text-left sm:px-3">{TOTAL_ROW_NAME}</th>
                <td className="px-1.5 py-2.5 text-right sm:px-3">{formatSheetMoney(totals.targetTotal)}</td>
                <td className="px-1.5 py-2.5 text-right sm:px-3">{formatSheetMoney(totals.submittedTotal)}</td>
                <td className="px-1.5 py-2.5 text-right text-expense sm:px-3">−{formatSheetMoney(totals.deductedTotal)}</td>
                <td className="px-1.5 py-2.5 text-right sm:px-3">{formatSheetMoney(totals.closingTotal)}</td>
                <td className="px-2 py-2.5 text-right sm:px-3" data-testid="difference-total">
                  <DifferenceCell difference={rows.some((row) => row.closing !== null) ? totals.net : null} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <section className="space-y-2.5 rounded-lg border border-border bg-card p-3 shadow-xs">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <p className="text-sm font-bold text-foreground">TOTAL PROFIT (Faa'iidada Guud)</p>
          <p className="text-base font-extrabold tabular-nums text-income" data-testid="total-profit">{formatSheetMoney(profit.totalProfit)}</p>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <Label htmlFor="commission" className="text-sm font-medium text-foreground">Masaariifta / Commission-ka Shaqaalaha</Label>
          {isAdmin ? (
            <Input
              id="commission"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0"
              value={commissionText}
              onChange={(e) => { setCommissionText(e.target.value); setSubmitted(false); }}
              className="h-9 w-24 px-2 text-right tabular-nums"
            />
          ) : (
            <p className="text-sm font-semibold tabular-nums text-expense">{formatSheetMoney(profit.commission)}</p>
          )}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border pt-2.5">
          <p className="text-sm font-bold text-foreground">Faa'iidada Nadiifta ah (Net Profit)</p>
          <p className={`text-lg font-extrabold tabular-nums ${profit.netProfit < 0 ? "text-expense" : "text-foreground"}`} data-testid="net-profit">
            {formatSheetMoney(profit.netProfit)}
          </p>
        </div>
      </section>

      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="sheet-date">Taariikhda</Label>
          <Input id="sheet-date" type="date" value={date} max={today} onChange={(e) => { if (e.target.value) { setInputs({}); setDeductions({}); setSubmitted(false); setDate(e.target.value); } }} />
        </div>
        {!isAdmin && ownBranchId !== null && canSubmit && (
          <div className="space-y-1.5">
            <Label htmlFor="initial-submission">Lacagta maanta la soo gudbinayo</Label>
            <Input id="initial-submission" type="number" inputMode="decimal" min="0" step="0.01" placeholder="0"
              value={inputs[ownBranchId] ?? ""}
              onChange={(e) => { setSubmitted(false); setInputs((prev) => ({ ...prev, [ownBranchId]: e.target.value })); }} />
          </div>
        )}
        {!isAdmin && ownBranchId !== null && savedForDate.some((row) => row.branch_id === ownBranchId) && (
          <p role="status" className="text-sm font-semibold text-muted-foreground">Xisaabta waa la diray. Admin Guud oo keliya ayaa wax ka beddeli kara.</p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="sheet-notes">Faahfaahin</Label>
          <Textarea id="sheet-notes" value={notes} readOnly={!canSubmit} maxLength={2000} rows={2} onChange={(e) => { setNotes(e.target.value); setSubmitted(false); }} placeholder="Faahfaahin dheeraad ah (ikhtiyaari)" />
        </div>
        {canSubmit && <Button type="submit" disabled={submitting || loadingClosings || closingsError} className="h-11 w-full gap-2 text-base font-bold">
          <Send className="h-4 w-4" />
          {submitting ? "Waa la dirayaa..." : "Soo dir xisaabta"}
        </Button>}
        {submitted && (
          <Button type="button" variant="outline" onClick={() => void handleCopy()} className="h-11 w-full gap-2">
            <Copy className="h-4 w-4" />
            Koobi garee Warbixinta (Copy)
          </Button>
        )}
      </div>
    </form>
  );
}
