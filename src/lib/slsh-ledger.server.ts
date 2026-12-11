import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Reusable posting boundary. SQL checks the authenticated actor and commits all debit/credit lines atomically.
 * Future merchant handlers must verify their caller before using this service; no public webhook is exposed here.
 */
export async function postSlshWithdrawal(client: SupabaseClient<Database>, input: {
  batchDate: string;
  items: { branchId: string; sourceName: string; amount: number }[];
}): Promise<{ batchId: string }> {
  const { data, error } = await client.rpc("save_slsh_withdrawal", {
    _batch_date: input.batchDate,
    _notes: "",
    _items: input.items.map((row) => ({ branch_id: row.branchId, source_name: row.sourceName, amount: row.amount })),
  });
  if (error) throw new Error(error.message);
  return { batchId: data };
}