import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { latestClosings } from "@/lib/reconciliation";

export type DailyClosing = {
  id: string;
  branch_id: string;
  closing_date: string;
  closing_balance: number;
  target_amount: number;
  notes: string;
};

/** Every branch's recent daily closings; refreshed by the useMessaging realtime channel. */
export function useDailyClosings() {
  const { data: closings = [], isLoading } = useQuery({
    queryKey: ["daily-closings"],
    queryFn: async (): Promise<DailyClosing[]> => {
      const { data, error } = await supabase
        .from("daily_closings")
        .select("id, branch_id, closing_date, closing_balance, target_amount, notes")
        .order("closing_date", { ascending: false })
        .order("updated_at", { ascending: false })
        .limit(700);
      if (error) throw error;
      return (data ?? []).map((row) => ({ ...row, closing_balance: Number(row.closing_balance), target_amount: Number(row.target_amount) }));
    },
  });
  const latest = useMemo(() => latestClosings(closings), [closings]);
  return { closings, latest, isLoading };
}
