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
