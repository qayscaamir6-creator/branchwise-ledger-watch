import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarIcon, ChevronLeft, ChevronRight, Copy, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { formatEntryDate } from "@/lib/format";
import {
  buildDailyReport,
  canWriteClosing,
  canWriteDeduction,
  closingDifference,
  currentBusinessDate,
  differenceStatus,
  formatDifference,
  formatSheetMoney,
  hasSubmittedAmount,
  profitSummary,
  reconciliationAmounts,
  sheetDeficits,
  sheetTotals,
  shiftBusinessDate,
  TOTAL_ROW_NAME,
  type SheetRow,
} from "@/lib/reconciliation";
import { playSirenBurst, stopSirenAlarm } from "@/lib/siren";
import type { DailyClosing } from "@/hooks/useDailyClosings";
import { useServerFn } from "@tanstack/react-start";
import { dispatchPushes } from "@/lib/push.functions";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface ReconciliationSheetProps {
  ctx: UserContextDto;
  /** Opens this day's sheet, e.g. the report a missed deadline still requires. */
  focusDate?: string | null;
  /** Aragti Keliya: the sheet can be read, sending and saving are greyed out. */
  readOnly?: boolean;
}

type SaveRow = { branch_id: string; closing_date: string; submitted_amount: number; deducted_amount?: number; notes: string };

const toLocalDate = (date: string): Date => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
};
const fromLocalDate = (value: Date): string =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;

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
      <span className="mt-0.5 inline-block rounded-sm bg-expense px-0.5 py-0.5 text-[8px] font-bold leading-tight text-expense-foreground sm:px-1 sm:text-[10px]">
        ⚠ Wuu dhiman yahay
      </span>
    </span>
  );
}

/** The daily reconciliation table: target capital, today's closing balance and the difference for every branch. */
export function ReconciliationSheet({ ctx, focusDate, readOnly = false }: ReconciliationSheetProps) {
  const queryClient = useQueryClient();
  const isAdmin = ctx.role === "admin" && ctx.isMainAdmin;
  const ownBranchId = ctx.branch?.id ?? null;
  /** Company-wide totals and profit are for Admin Guud and Maamulaha Shaqada; a branch sees only its own row. */
  const companyView = ctx.role === "admin";
  const dispatchPushesFn = useServerFn(dispatchPushes);

  const today = currentBusinessDate();
  const yesterday = shiftBusinessDate(today, -1);
  const [date, setDate] = useState(today);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [deductions, setDeductions] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [commissionText, setCommissionText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [pickerOpen, setPickerOpen] = useState(false);

  // Auto-save bookkeeping: refs always hold the newest figures, so a delayed save never sends stale ones.
  const inputsRef = useRef(inputs);
  const deductionsRef = useRef(deductions);
  const notesRef = useRef(notes);
  const dateRef = useRef(date);
  notesRef.current = notes;
  dateRef.current = date;
  const dirtyRef = useRef(new Set<string>());
  const editedRef = useRef(new Set<string>());
  const notesDirtyRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());

  const refreshSaved = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["daily-closings"] }),
    queryClient.invalidateQueries({ queryKey: ["daily-report"] }),
    queryClient.invalidateQueries({ queryKey: ["my-context"] }),
    queryClient.invalidateQueries({ queryKey: ["audit-log"] }),
  ]);

  /** Sends every changed row that holds a valid amount; half-typed or empty cells wait for the next change. */
  const flushAutoSave = () => {
    if (timerRef.current !== null) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    if (!isAdmin || dirtyRef.current.size === 0) return;
    const ids = [...dirtyRef.current];
    dirtyRef.current.clear();
    const forDate = dateRef.current;
    const toSave: SaveRow[] = [];
    for (const id of ids) {
      const parsed = parseAmount(inputsRef.current[id] ?? "");
      const deduction = parseAmount(deductionsRef.current[id] ?? "") ?? 0;
      if (parsed === null || parsed === 0 || Number.isNaN(parsed) || Number.isNaN(deduction)) continue;
      toSave.push({ branch_id: id, closing_date: forDate, submitted_amount: parsed, deducted_amount: deduction, notes: notesRef.current.trim() });
    }
    if (toSave.length === 0) return;
    setSaveState("saving");
    saveChainRef.current = saveChainRef.current.then(async () => {
      const { error } = await supabase.rpc("save_reconciliation_rows", { _rows: toSave });
      if (error) {
        for (const row of toSave) if (dateRef.current === forDate) dirtyRef.current.add(row.branch_id);
        setSaveState("error");
        toast.error(error.message || "Xisaabta lama kaydin. Hubi internet-ka.", { id: "autosave-error" });
        return;
      }
      setSaveState("saved");
      await refreshSaved();
    }).catch(() => setSaveState("error"));
  };
  const flushRef = useRef(flushAutoSave);
  flushRef.current = flushAutoSave;

  const editCell = (kind: "submitted" | "deducted", branchId: string, value: string) => {
    setSubmitted(false);
    if (kind === "submitted") { inputsRef.current = { ...inputsRef.current, [branchId]: value }; setInputs(inputsRef.current); }
    else { deductionsRef.current = { ...deductionsRef.current, [branchId]: value }; setDeductions(deductionsRef.current); }
    editedRef.current.add(branchId);
    if (!isAdmin) return;
    dirtyRef.current.add(branchId);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => flushRef.current(), 300);
  };

  const clearSheet = () => {
    inputsRef.current = {};
    deductionsRef.current = {};
    editedRef.current.clear();
    notesDirtyRef.current = false;
    setInputs({});
    setDeductions({});
    setNotes("");
    setSubmitted(false);
    setSaveState("idle");
  };

  /** Opens another day's saved sheet; anything still being typed is saved to its own day first. */
  const changeDate = (next: string) => {
    if (!next || next === date || next > today) return;
    flushAutoSave();
    clearSheet();
    setDate(next);
  };

  useEffect(() => {
    if (focusDate) changeDate(focusDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusDate]);

  // Nothing typed is lost when the phone hides the app or the sheet closes.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") flushRef.current(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      flushRef.current();
    };
  }, []);

  // At Mogadishu midnight, an open sheet moves to a fresh day without carrying any figures over.
  useEffect(() => {
    if (date !== today) return;
    const [year, month, day] = today.split("-").map(Number);
    const nextMidnight = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, 21, 0, 0, 100);
    const timer = window.setTimeout(() => {
      flushRef.current();
      clearSheet();
      setDate(currentBusinessDate());
    }, Math.max(1000, nextMidnight - Date.now()));
    return () => window.clearTimeout(timer);
  }, [date, today]);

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
  const canSubmit = !readOnly && (isAdmin || (ownBranchId !== null && canEdit(ownBranchId)));
  const savedSignature = savedForDate.map((row) => `${row.branch_id}:${row.submitted_amount}:${row.deducted_amount}:${row.notes}`).sort().join("|");

  // Saved figures for the chosen date fill the sheet, so a correction starts from what was sent.
  useEffect(() => {
    setInputs((prev) => {
      const next = { ...prev };
      for (const row of savedForDate) {
        if (!canEdit(row.branch_id) || !editedRef.current.has(row.branch_id)) next[row.branch_id] = String(row.submitted_amount ?? row.closing_balance);
      }
      inputsRef.current = next;
      return next;
    });
    setDeductions((prev) => {
      const next = { ...prev };
      for (const row of savedForDate) {
        if (!isAdmin || !editedRef.current.has(row.branch_id)) next[row.branch_id] = String(row.deducted_amount ?? 0);
      }
      deductionsRef.current = next;
      return next;
    });
    const ownNote = savedForDate.find((row) => (isAdmin ? row.notes : row.branch_id === ownBranchId))?.notes;
    if (!notesDirtyRef.current) setNotes(ownNote ?? "");
    setSubmitted(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, savedSignature]);

  const { data: report } = useQuery({
    queryKey: ["daily-report", date],
    enabled: companyView,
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
    const parsed = parseAmount(inputs[branch.id] ?? "0");
    const deduction = parseAmount(deductions[branch.id] ?? "0") ?? 0;
    const submitted = parsed === null || Number.isNaN(parsed) ? null : parsed;
    const deducted = Number.isNaN(deduction) ? 0 : deduction;
    return { branchId: branch.id, name: branch.name, target: branch.target_amount, submitted, deducted,
      closing: submitted === null ? null : reconciliationAmounts(submitted, deducted, branch.target_amount).closing };
  });
  const totals = sheetTotals(rows);
  const deficits = sheetDeficits(rows).filter((item) => companyView || item.name !== TOTAL_ROW_NAME);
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
    const toSave: SaveRow[] = [];
    for (const branch of ctx.branches) {
      if (!canEdit(branch.id)) continue;
      const parsed = parseAmount(inputs[branch.id] ?? "");
      if (parsed === null || parsed === 0) continue;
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
    if (isAdmin && Number.isNaN(parseAmount(commissionText) ?? 0)) {
      toast.error("Commission-ka: geli tiro sax ah.");
      return;
    }
    const commissionChanged = isAdmin && (parseAmount(commissionText) ?? 0) !== savedCommission;
    if (toSave.length === 0 && !commissionChanged) {
      toast.error("Geli lacagta maanta la soo gudbiyay.");
      return;
    }
    // The alarm starts inside the tap so phones allow the sound.
    if (deficits.length > 0) playSirenBurst(6000);

    setSubmitting(true);
    // The button saves the whole sheet, so pending auto-saves are folded into it.
    if (timerRef.current !== null) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    dirtyRef.current.clear();
    try {
      await saveChainRef.current;
      if (toSave.length > 0) {
        const { error } = await supabase.rpc("save_reconciliation_rows", { _rows: toSave });
        if (error) throw new Error(error.message);
      }
      if (isAdmin) {
        const { error: reportError } = await supabase
          .from("daily_reports")
          .upsert({ report_date: date, commission: parseAmount(commissionText) ?? 0, updated_by: ctx.userId }, { onConflict: "report_date" });
        if (reportError) throw new Error(reportError.message);
      }
      notesDirtyRef.current = false;
      await refreshSaved();
      setSubmitted(true);
      setSaveState("saved");
      void dispatchPushesFn().catch(() => undefined);
      if (isAdmin) toast.success("Xisaabta si guul leh ayaa loo kaydiyay ✅");
      if (deficits.length > 0) toast.error(isAdmin ? "🚨 Lacag ayaa ka dhiman xisaabta!" : "Xisaabta waa la diray — 🚨 lacag ayaa ka dhiman!", { duration: 8000 });
      else if (!isAdmin) toast.success("Xisaabta waa la diray, Admin-kana waa la ogeysiiyay.");
    } catch (err) {
      setSaveState("error");
      toast.error(err instanceof Error && err.message ? err.message : "Dirista xisaabta way fashilantay.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    const text = buildDailyReport({ date, rows, commission: profit.commission, notes, companyTotals: companyView });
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

      <div className={companyView ? "overflow-hidden rounded-lg border border-border bg-card shadow-xs" : "employee-daily-summary overflow-hidden rounded-2xl border border-border shadow-lg"}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
          <h2 className="text-base font-bold text-foreground">Shaxda Xisaabta Maalinlaha ah</h2>
          <span className="text-xs font-semibold tabular-nums text-muted-foreground" data-testid="sheet-date">{formatEntryDate(date)}</span>
        </div>
        <div className="flex items-center gap-1 border-b border-border px-2 py-2" role="group" aria-label="Dooro maalinta">
          <Button type="button" variant="outline" size="icon" aria-label="Maalintii ka horreysay" onClick={() => changeDate(shiftBusinessDate(date, -1))} className="h-9 w-8 shrink-0">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button type="button" variant={date === yesterday ? "default" : "outline"} aria-pressed={date === yesterday} onClick={() => changeDate(yesterday)} className="h-9 min-w-0 flex-1 px-1 text-xs font-bold">
            Shalay
          </Button>
          <Button type="button" variant={date === today ? "default" : "outline"} aria-pressed={date === today} onClick={() => changeDate(today)} className="h-9 min-w-0 flex-1 px-1 text-xs font-bold">
            Maanta
          </Button>
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <Button type="button" variant={date !== today && date !== yesterday ? "default" : "outline"} className="h-9 min-w-0 flex-[1.6] gap-1 px-1 text-xs font-bold">
                <CalendarIcon className="h-3.5 w-3.5 shrink-0" />
                Taariikh Kale
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end">
              <Calendar
                mode="single"
                selected={toLocalDate(date)}
                defaultMonth={toLocalDate(date)}
                disabled={{ after: toLocalDate(today) }}
                onSelect={(picked) => { if (picked) { changeDate(fromLocalDate(picked)); setPickerOpen(false); } }}
                className="pointer-events-auto p-3"
              />
            </PopoverContent>
          </Popover>
          <Button type="button" variant="outline" size="icon" aria-label="Maalinta xigta" disabled={date >= today} onClick={() => changeDate(shiftBusinessDate(date, 1))} className="h-9 w-8 shrink-0">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        {!companyView && <div className="space-y-4 p-4 sm:p-6">
          {rows.map((row) => {
            const difference = row.closing !== null && hasSubmittedAmount(row) ? closingDifference(row.closing, row.target) : null;
            return (
              <section key={row.branchId} aria-label={`Soo koobidda: ${row.name}`} className="space-y-4">
                <p className="text-base font-bold break-words">Meheradda: {row.name}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="summary-highlight min-w-0 rounded-xl p-3 sm:p-4">
                    <p className="summary-label">XIDHITAANKA</p>
                    <p data-testid={`remaining-${row.name}`} className="summary-amount mt-2">{row.closing === null ? "—" : formatSheetMoney(row.closing)}</p>
                  </div>
                  <div className="summary-highlight min-w-0 rounded-xl p-3 sm:p-4">
                    <p className="summary-label">ISBEDDELKA</p>
                    <p data-testid={`difference-${row.name}`} data-sign={difference === null ? "none" : difference > 0 ? "positive" : difference < 0 ? "negative" : "equal"} className="summary-amount summary-difference mt-2">{difference === null ? "—" : difference > 0 ? formatDifference(difference) : formatSheetMoney(difference)}</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="summary-mini min-w-0 rounded-xl p-2.5 sm:p-4"><p className="summary-label">TARGET</p><p className="mt-2 break-words text-sm font-bold tabular-nums sm:text-lg">{formatSheetMoney(row.target)}</p></div>
                  <div className="summary-mini min-w-0 rounded-xl p-2.5 sm:p-4"><p className="summary-label">SOO GUDBIYAY</p><p className="mt-2 break-words text-sm font-bold tabular-nums sm:text-lg">{formatSheetMoney(row.submitted ?? 0)}</p></div>
                  <div className="summary-mini min-w-0 rounded-xl p-2.5 sm:p-4"><p className="summary-label">LAGA JARAY (-)</p><p className="summary-deduction mt-2 break-words text-sm font-bold tabular-nums sm:text-lg">−{formatSheetMoney(row.deducted ?? 0)}</p></div>
                </div>
              </section>
            );
          })}
        </div>}
        {companyView && <div className="w-full">
          <table data-testid="reconciliation-table" className="w-full table-fixed border-collapse text-[10px] tabular-nums sm:text-sm">
            <colgroup>
              <col className="w-[20%]" /><col className="w-[14%]" /><col className="w-[17%]" />
              <col className="w-[15%]" /><col className="w-[17%]" /><col className="w-[17%]" />
            </colgroup>
            <thead>
              <tr className="bg-muted text-left text-[8px] font-bold uppercase leading-tight text-muted-foreground sm:text-xs">
                <th scope="col" className="px-1 py-2 sm:px-3">MEHERADDA</th>
                <th scope="col" className="px-0.5 py-2 text-right sm:px-3">TARGET</th>
                <th scope="col" className="px-0.5 py-2 text-right sm:px-3">SOO GUDBIYAY</th>
                <th scope="col" className="px-0.5 py-2 text-right sm:px-3">LAGA JARAY (-)</th>
                <th scope="col" className="px-0.5 py-2 text-right sm:px-3">XIDHITAANKA</th>
                <th scope="col" className="px-0.5 py-2 text-right sm:px-3">ISBEDDELKA</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const difference = row.closing !== null && hasSubmittedAmount(row) ? closingDifference(row.closing, row.target) : null;
                const short = difference !== null && difference < 0;
                const editable = isAdmin && canEdit(row.branchId);
                return (
                  <tr key={row.branchId} data-row={row.name} data-short={short} className={`border-t border-border ${short ? "bg-expense-soft" : ""}`}>
                    <th scope="row" className="whitespace-nowrap px-1 py-1.5 text-left text-[10px] font-semibold leading-tight text-foreground sm:px-3 sm:py-2 sm:text-sm">
                      {row.name}
                    </th>
                    <td className="whitespace-nowrap px-0.5 py-1.5 text-right sm:px-3 sm:py-2">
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
                          className="reconciliation-input ml-auto h-8 w-full min-w-0 px-0.5 text-right text-[10px] sm:h-9 sm:px-2 sm:text-sm"
                        />
                      ) : (
                        formatSheetMoney(row.target)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-0.5 py-1.5 text-right sm:px-3 sm:py-2">
                      {editable ? (
                        <Input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          placeholder="0"
                          value={inputs[row.branchId] ?? "0"}
                          aria-label={`Soo gudbiyay: ${row.name}`}
                          onChange={(e) => editCell("submitted", row.branchId, e.target.value)}
                          onBlur={() => flushAutoSave()}
                          className="reconciliation-input ml-auto h-8 w-full min-w-0 px-0.5 text-right text-[10px] font-semibold sm:h-9 sm:px-2 sm:text-sm"
                        />
                      ) : (
                        formatSheetMoney(row.submitted ?? 0)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-0.5 py-1.5 text-right sm:px-3 sm:py-2">
                      {canWriteDeduction(isAdmin) ? (
                        <Input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0"
                          value={deductions[row.branchId] ?? "0"}
                          aria-label={`Laga jaray: ${row.name}`}
                          onChange={(e) => editCell("deducted", row.branchId, e.target.value)}
                          onBlur={() => flushAutoSave()}
                          className="reconciliation-input h-8 w-full min-w-0 px-0.5 text-right text-[10px] font-semibold text-expense sm:h-9 sm:px-2 sm:text-sm" />
                      ) : <span className="font-semibold text-expense">−{formatSheetMoney(row.deducted ?? 0)}</span>}
                    </td>
                    <td className="whitespace-nowrap px-0.5 py-1.5 text-right font-bold text-foreground sm:px-3 sm:py-2" data-testid={`remaining-${row.name}`}>
                      {row.closing === null ? <span className="text-muted-foreground">—</span> : formatSheetMoney(row.closing)}
                    </td>
                    <td className="px-0.5 py-1.5 text-right sm:px-3 sm:py-2" data-testid={`difference-${row.name}`}>
                      <DifferenceCell difference={difference} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {companyView && <tfoot>
              <tr data-row={TOTAL_ROW_NAME} className={`border-t-2 border-foreground/30 font-extrabold text-foreground ${totalShort ? "bg-expense-soft" : "bg-muted"}`}>
                <th scope="row" className="break-words px-1 py-2 text-left leading-tight sm:px-3">{TOTAL_ROW_NAME}</th>
                <td className="whitespace-nowrap px-0.5 py-2 text-right sm:px-3">{formatSheetMoney(totals.targetTotal)}</td>
                <td className="whitespace-nowrap px-0.5 py-2 text-right sm:px-3">{formatSheetMoney(totals.submittedTotal)}</td>
                <td className="whitespace-nowrap px-0.5 py-2 text-right text-expense sm:px-3">−{formatSheetMoney(totals.deductedTotal)}</td>
                <td className="whitespace-nowrap px-0.5 py-2 text-right sm:px-3">{formatSheetMoney(totals.closingTotal)}</td>
                <td className="px-0.5 py-2 text-right sm:px-3" data-testid="difference-total">
                  <DifferenceCell difference={rows.length > 0 && rows.every(hasSubmittedAmount) ? totals.net : null} />
                </td>
              </tr>
            </tfoot>}
          </table>
        </div>}
      </div>

      {isAdmin && (
        <div className="space-y-1.5">
          <Button type="submit" disabled={submitting || loadingClosings || closingsError} className="h-12 w-full gap-2 bg-income text-base font-extrabold text-white hover:bg-income/90">
            {submitting ? "Waa la kaydinayaa..." : "Kaydi Xisaabta 💾"}
          </Button>
          <p role="status" data-testid="save-status" className={`min-h-4 text-center text-xs font-semibold ${saveState === "error" ? "text-expense" : saveState === "saved" ? "text-income" : "text-muted-foreground"}`}>
            {saveState === "saving" ? "Waa la kaydinayaa…" : saveState === "saved" ? "✓ Waa la kaydiyay" : saveState === "error" ? "⚠ Lama kaydin — riix Kaydi Xisaabta" : "Tiro kasta oo aad qorto si toos ah ayaa loo kaydiyaa."}
          </p>
        </div>
      )}

      {companyView && <section className="space-y-2.5 rounded-lg border border-border bg-card p-3 shadow-xs">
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
      </section>}

      <div className={companyView ? "space-y-3" : "space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm"}>
        {!companyView && <h3 className="text-base font-bold text-foreground">Dirista Xisaabta</h3>}
        {!isAdmin && ownBranchId !== null && (
          <div className="space-y-1.5">
            <Label htmlFor="initial-submission">Lacagta maanta la soo gudbinayo</Label>
            <Input id="initial-submission" type="number" inputMode="decimal" min="0" step="0.01" placeholder="0" disabled={!canSubmit}
              value={inputs[ownBranchId] ?? "0"}
              onChange={(e) => editCell("submitted", ownBranchId, e.target.value)} />
          </div>
        )}
        {!isAdmin && ownBranchId !== null && savedForDate.some((row) => row.branch_id === ownBranchId) && (
          <p role="status" className="text-sm font-semibold text-muted-foreground">Xisaabta waa la diray. Admin Guud oo keliya ayaa wax ka beddeli kara.</p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="sheet-notes">Faahfaahin</Label>
          <Textarea id="sheet-notes" value={notes} readOnly={!canSubmit} maxLength={2000} rows={2} onChange={(e) => { notesDirtyRef.current = true; setNotes(e.target.value); setSubmitted(false); }} placeholder="Faahfaahin dheeraad ah (ikhtiyaari)" />
        </div>
        {!isAdmin && ownBranchId !== null && <Button type="submit" disabled={!canSubmit || submitting || loadingClosings || closingsError} className="h-12 w-full gap-2 bg-income text-base font-extrabold text-white hover:bg-income/90">
          <Send className="h-4 w-4" />
          {submitting ? "Waa la dirayaa..." : "U dir maamulaha Xisaabta"}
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
