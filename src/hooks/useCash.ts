import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toCashStatus, type CashRequestStatus } from "@/lib/cash";

export type Cashier = { id: string; branchNumber: number; name: string; mobcashId: string; mobcash: number; zaad: number; edahab: number; zaadSlsh?: number | null; edahabSlsh?: number | null; threshold: number; updatedAt: string | null };
export type CashRequest = { id: string; branchId: string; amount: number; status: CashRequestStatus; staffName: string; createdAt: string; sentAt: string | null; receivedAt: string | null; hasSentReceipt: boolean; hasRefreshProof: boolean; balanceBefore: number | null; balanceAfter: number | null };

/** Live cashier balances and top-up requests the account may see; refreshed by the useMessaging realtime channel (query keys start with "cash"). */
export function useCash(userId: string, enabled: boolean) {
  const cashiers = useQuery({
    queryKey: ["cash", "overview", userId],
    enabled,
    queryFn: async (): Promise<Cashier[]> => {
      const { data, error } = await supabase.rpc("cashier_overview");
      if (error) throw error;
      const { data: wallets, error: walletError } = await supabase.from("cashier_balances").select("branch_id, zaad_slsh, edahab_slsh").in("branch_id", (data ?? []).map(row => row.branch_id));
      if (walletError) throw walletError;
      const byBranch = new Map((wallets ?? []).map(row => [row.branch_id, row]));
      return (data ?? []).map((row) => { const wallet = byBranch.get(row.branch_id); return { id: row.branch_id, branchNumber: row.branch_number, name: row.name, mobcashId: row.mobcash_id, mobcash: Number(row.mobcash), zaad: Number(row.zaad), edahab: Number(row.edahab), zaadSlsh: wallet?.zaad_slsh == null ? null : Number(wallet.zaad_slsh), edahabSlsh: wallet?.edahab_slsh == null ? null : Number(wallet.edahab_slsh), threshold: Number(row.threshold), updatedAt: row.updated_at }; });
    },
  });
  const requests = useQuery({
    queryKey: ["cash", "requests", userId],
    enabled,
    queryFn: async (): Promise<CashRequest[]> => {
      const { data, error } = await supabase.from("cash_requests").select("id, branch_id, amount, status, staff_name, created_at, sent_at, received_at, sent_receipt_path, refresh_path, balance_before, balance_after").order("created_at", { ascending: false }).order("id").limit(60);
      if (error) throw error;
      return (data ?? []).map((row) => ({ id: row.id, branchId: row.branch_id, amount: Number(row.amount), status: toCashStatus(row.status), staffName: row.staff_name, createdAt: row.created_at, sentAt: row.sent_at, receivedAt: row.received_at, hasSentReceipt: row.sent_receipt_path !== null, hasRefreshProof: row.refresh_path !== null, balanceBefore: row.balance_before === null ? null : Number(row.balance_before), balanceAfter: row.balance_after === null ? null : Number(row.balance_after) }));
    },
  });
  return { cashiers, requests };
}
