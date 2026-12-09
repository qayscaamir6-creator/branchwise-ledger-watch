import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { latestClosings } from "@/lib/reconciliation";

export type DailyClosing = {
  id: string;
  branch_id: string;
  closing_date: string;
  closing_balance: number;
  submitted_amount?: number | null;
  deducted_amount?: number;
  target_amount: number;
  notes: string;
};

/** Every branch's newest daily closing; refreshed by the useMessaging realtime channel. */
export function useDailyClosings() {
  const { data: closings = [], isLoading } = useQuery({
    queryKey: ["daily-closings"],
    queryFn: async (): Promise<DailyClosing[]> => {
      const { data, error } = await supabase
        .rpc("latest_daily_closings");
      if (error) throw error;
      return (data ?? []).map((row) => ({ ...row, closing_balance: Number(row.closing_balance), target_amount: Number(row.target_amount) }));
    },
  });
  const latest = useMemo(() => latestClosings(closings), [closings]);
  return { closings, latest, isLoading };
}
