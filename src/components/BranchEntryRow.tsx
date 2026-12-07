import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { updateAccountingEntry } from "@/lib/accounting.functions";
import { formatEntryDate, formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VoiceNotePlayer } from "./VoiceNotePlayer";

export type BranchEntry = {
  id: string;
  entry_date: string;
  income: number | string;
  expense: number | string;
  notes: string;
  voice_note_path: string | null;
  voice_note_duration_sec: number | null;
};

/** One of the branch's own transactions, with an inline form to correct it. */
export function BranchEntryRow({ entry, currencyCode }: { entry: BranchEntry; currencyCode: string }) {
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
        queryClient.invalidateQueries({ queryKey: ["all-branch-entries"] }),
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
        <span className="truncate text-xs font-medium text-muted-foreground">{formatEntryDate(entry.entry_date)}</span>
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
              aria-label="Sax xisaabta"
            >
              <Pencil className="h-3.5 w-3.5" />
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
