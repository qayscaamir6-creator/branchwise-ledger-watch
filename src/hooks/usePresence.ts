import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { watchAccountHeartbeat, type PresenceRow } from "@/lib/presence";

export const presenceKey = (userId: string) => ["account-presence", userId] as const;
export function usePresence(ctx: UserContextDto) {
  const [nowMs, setNowMs] = useState(0);
  const query = useQuery({
    queryKey: presenceKey(ctx.userId),
    enabled: ctx.isMainAdmin,
    queryFn: async (): Promise<PresenceRow[]> => {
      const { data, error } = await supabase.from("account_presence").select("user_id, branch_id, last_seen_at");
      if (error) throw error;
      return data ?? [];
    },
    // Recovery when a realtime connection misses events; not a database scheduled job.
    refetchInterval: ctx.isMainAdmin ? 60_000 : false,
  });
  useEffect(() => {
    if (ctx.role !== "branch" || !ctx.branch) return;
    return watchAccountHeartbeat(async () => {
      const { error } = await supabase.rpc("record_account_heartbeat");
      if (error) throw error;
    }, document, window);
  }, [ctx.userId, ctx.role, ctx.branch?.id]);
  useEffect(() => {
    if (!ctx.isMainAdmin) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", tick); };
  }, [ctx.isMainAdmin]);
  return { rows: query.data ?? [], nowMs, enabled: ctx.isMainAdmin, unavailable: query.isError, loading: query.isLoading };
}
export type AccountPresence = ReturnType<typeof usePresence>;
