import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { updateAccountingEntry } from "@/lib/accounting.functions";
import { formatEntryDate, formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VoiceNotePlayer } from "./VoiceNotePlayer";
import { ShiftTag } from "./BranchBadge";

export type BranchEntry = {
  id: string;
  entry_date: string;
  income: number | string;
  expense: number | string;
  notes: string;
  voice_note_path: string | null;
  voice_note_duration_sec: number | null;
  shift?: string | null;
};

interface BranchEntryRowProps {
  entry: BranchEntry;
  currencyCode: string;
  /** Shown on the Admin's list, where entries of every branch are mixed. */
  branchName?: string;
  /** Admin only: the database refuses deletion for branch accounts. */
  onDelete?: () => void;
  readOnly?: boolean;
}

/** A transaction with an inline form to correct it: a branch's own, or any branch's for an Admin. */
export function BranchEntryRow({ entry, currencyCode, branchName, onDelete, readOnly = false }: BranchEntryRowProps) {
  const queryClient = useQueryClient();
  const updateFn = useServerFn(updateAccountingEntry);
  const [editing, setEditing] = useState(false);
  const [income, setIncome] = useState("");
  const [expense, setExpense] = useState("");
  const [entryDate, setEntryDate] = useState("");
  const [notes, setNotes] = useState("");

  const save = useMutation({
    mutationFn: (input: { income: number; expense: number }) =>
      updateFn({ data: { entryId: entry.id, entryDate, income: input.income, expense: input.expense, notes } }),
    onSuccess: async () => {
      setEditing(false);
      toast.success("Xisaabta waa la saxay.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["branch-entries"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-all-entries"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-log"] }),
      ]);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Saxitaanka xisaabta wuu fashilmay.");
    },
  });

  const startEditing = () => {
    setIncome(String(Number(entry.income)));
    setExpense(String(Number(entry.expense)));
    setEntryDate(entry.entry_date);
    setNotes(entry.notes ?? "");
    setEditing(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const incomeVal = income.trim() === "" ? 0 : Number(income);
    const expenseVal = expense.trim() === "" ? 0 : Number(expense);
    if (!Number.isFinite(incomeVal) || incomeVal < 0 || !Number.isFinite(expenseVal) || expenseVal < 0) {
      toast.error("Fadlan geli tirooyin sax ah (oo aan ka yarayn eber).");
      return;
    }
    save.mutate({ income: incomeVal, expense: expenseVal });
  };

  const inc = Number(entry.income);
  const exp = Number(entry.expense);

  return (
    <div className="rounded-xl border border-border bg-card p-3.5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {branchName && (
            <span className="whitespace-nowrap rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">{branchName}</span>
          )}
          <span className="text-xs font-medium tabular-nums text-muted-foreground">{formatEntryDate(entry.entry_date)}</span>
          <ShiftTag shift={entry.shift} />
        </span>
        <div className="flex shrink-0 items-center gap-2.5 text-sm font-semibold tabular-nums">
          <span className="text-income">+{formatMoney(inc, currencyCode)}</span>
          <span className="text-expense">-{formatMoney(exp, currencyCode)}</span>
          {!editing && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground"
              onClick={startEditing}
              disabled={readOnly}
              aria-label="Sax xisaabta"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
          {!editing && onDelete && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              onClick={onDelete}
              disabled={readOnly}
              aria-label="Tirtir xisaabta"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {editing ? (
        <form onSubmit={handleSubmit} className="mt-3 space-y-3 border-t border-border pt-3" aria-label="Sax xisaabta">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`edit-income-${entry.id}`} className="text-xs">Soo gashay ({currencyCode})</Label>
              <Input id={`edit-income-${entry.id}`} type="number" step="0.01" min="0" inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`edit-expense-${entry.id}`} className="text-xs">Baxday ({currencyCode})</Label>
              <Input id={`edit-expense-${entry.id}`} type="number" step="0.01" min="0" inputMode="decimal" value={expense} onChange={(e) => setExpense(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`edit-date-${entry.id}`} className="text-xs">Taariikhda</Label>
            <Input id={`edit-date-${entry.id}`} type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`edit-notes-${entry.id}`} className="text-xs">Faahfaahin</Label>
            <Textarea id={`edit-notes-${entry.id}`} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setEditing(false)}>
              Ka noqo
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Waa la kaydinayaa..." : "Kaydi saxitaanka"}
            </Button>
          </div>
        </form>
      ) : (
        <>
          {entry.notes && <p className="mt-1.5 text-sm text-foreground">{entry.notes}</p>}
          {entry.voice_note_path && (
            <VoiceNotePlayer path={entry.voice_note_path} durationSec={entry.voice_note_duration_sec} />
          )}
        </>
      )}
    </div>
  );
}
