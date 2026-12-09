import { shiftLabel } from "@/lib/attendance";
import { branchColor, branchInitial } from "@/lib/branch-colors";

/** Round colour chip that identifies a branch by its own accent colour. */
export function BranchBadge({ branchNumber, name, size = "md" }: { branchNumber: number; name: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      data-branch-color={branchNumber}
      style={{ backgroundColor: branchColor(branchNumber) }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-branch-foreground ${
        size === "sm" ? "h-5 w-5 text-[10px]" : "h-9 w-9 text-sm"
      }`}
    >
      {branchInitial(name)}
    </span>
  );
}

/** The work shift a transaction was sent in, as decided by the database. */
export function ShiftTag({ shift }: { shift: string | null | undefined }) {
  if (shift !== "day" && shift !== "night") return null;
  return (
    <span data-shift={shift} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-foreground">
      <span aria-hidden>{shift === "night" ? "🌙" : "☀️"}</span>
      {shiftLabel(shift)}
    </span>
  );
}
