import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toCashStatus, type CashRequestStatus } from "@/lib/cash";

export type Cashier = { id: string; branchNumber: number; name: string; mobcashId: string; mobcash: number; zaad: number; edahab: number; updatedAt: string | null };
export type CashRequest = { id: string; branchId: string; amount: number; status: CashRequestStatus; staffName: string; createdAt: string; sentAt: string | null; receivedAt: string | null };

/** Live cashier balances and top-up requests the account may see; refreshed by the useMessaging realtime channel (query keys start with "cash"). */
export function useCash(userId: string, enabled: boolean) {
  const cashiers = useQuery({
    queryKey: ["cash", "overview", userId],
    enabled,
    queryFn: async (): Promise<Cashier[]> => {
      const { data, error } = await supabase.rpc("cashier_overview");
      if (error) throw error;
      return (data ?? []).map((row) => ({ id: row.branch_id, branchNumber: row.branch_number, name: row.name, mobcashId: row.mobcash_id, mobcash: Number(row.mobcash), zaad: Number(row.zaad), edahab: Number(row.edahab), updatedAt: row.updated_at }));
    },
  });
  const requests = useQuery({
    queryKey: ["cash", "requests", userId],
    enabled,
    queryFn: async (): Promise<CashRequest[]> => {
      const { data, error } = await supabase.from("cash_requests").select("id, branch_id, amount, status, staff_name, created_at, sent_at, received_at").order("created_at", { ascending: false }).order("id").limit(60);
      if (error) throw error;
      return (data ?? []).map((row) => ({ id: row.id, branchId: row.branch_id, amount: Number(row.amount), status: toCashStatus(row.status), staffName: row.staff_name, createdAt: row.created_at, sentAt: row.sent_at, receivedAt: row.received_at }));
    },
  });
  return { cashiers, requests };
}
