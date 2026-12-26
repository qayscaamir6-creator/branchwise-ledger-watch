import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { SHIFTS, type StaffRow } from "@/lib/attendance";
import { branchColor } from "@/lib/branch-colors";
import { staffShift, teamLabel } from "@/lib/shift-enforcement";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const selectClass =
  "h-11 w-full rounded-md border border-input bg-background px-2 text-sm font-semibold text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

/** Akoonnada: which team each employee belongs to; the team decides when their check-in lock starts. */
export function StaffTeamsCard({ ctx }: { ctx: UserContextDto }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const { data: staff = [], isPending, isError } = useQuery({
    queryKey: ["staff", "all"],
    queryFn: async (): Promise<StaffRow[]> => {
      const { data, error } = await supabase.from("staff_members").select("id, branch_id, full_name, shift, active, preferred_shift").order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const branchMap = useMemo(() => new Map(ctx.branches.map((b) => [b.id, b])), [ctx.branches]);
  const active = staff
    .filter((member) => member.active)
    .sort((a, b) => (branchMap.get(a.branch_id)?.branch_number ?? 99) - (branchMap.get(b.branch_id)?.branch_number ?? 99) || a.full_name.localeCompare(b.full_name));

  const assign = async (member: StaffRow, shift: string) => {
    const next = staffShift(shift);
    const branch = branchMap.get(member.branch_id);
    setBusy(member.id);
    const { error } = await supabase.from("staff_members").update({ shift: next }).eq("id", member.id);
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["staff"] });
    toast.success(`${member.full_name} → ${teamLabel(next, next === "night" ? branch?.night_shift_start_time : branch?.shift_start_time)} ✅`);
  };

  return (
    <Card className="border-border shadow-xs" data-testid="staff-teams">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Users className="h-5 w-5 shrink-0 text-section-attendance" aria-hidden="true" />
          Kooxaha Shaqada
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Shaqaale kasta u dooro kooxdiisa. Marka saacadda kooxdu gaadho, shaashadda meheraddu way xidhmaysaa ilaa kooxda oo dhami iska xaadiriso.
        </p>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <p className="text-sm text-muted-foreground">Waa la soo dejinayaa…</p>
        ) : isError ? (
          <p role="alert" className="text-sm text-destructive">Liiska shaqaalaha lama soo dejin karin.</p>
        ) : active.length === 0 ? (
          <p className="rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">Weli shaqaale lama darin. Magacyada shaqaalaha ku dar qaybta Xaadiriska.</p>
        ) : (
          <ul className="space-y-2">
            {active.map((member) => {
              const branch = branchMap.get(member.branch_id);
              return (
                <li key={member.id} className="grid grid-cols-1 gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_16rem] sm:items-center">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-foreground">{member.full_name}</p>
                    <p className="text-xs font-semibold" style={branch ? { color: branchColor(branch.branch_number) } : undefined}>{branch?.name ?? "Meherad"}</p>
                  </div>
                  <select
                    className={selectClass}
                    aria-label={`Kooxda ${member.full_name}`}
                    value={staffShift(member.shift)}
                    disabled={busy === member.id}
                    onChange={(event) => void assign(member, event.target.value)}
                  >
                    {SHIFTS.map((shift) => (
                      <option key={shift} value={shift}>{teamLabel(shift, shift === "night" ? branch?.night_shift_start_time : branch?.shift_start_time)}</option>
                    ))}
                  </select>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
