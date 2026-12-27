import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { buildTransferUrl, type TransferOutcome } from "./slsh";

const WEBHOOK_TIMEOUT_MS = 15_000;

export type WebhookResult = { result: "sent" | "not_delivered" | "unknown"; error: string };

/**
 * Calls one MacroDroid trigger. The address is a secret: it is never logged or returned.
 * "not_delivered" is only a clear refusal (3xx/4xx), which is safe to retry. A timeout, a dropped connection or a 5xx
 * is "unknown": the order may have reached the phone, so it must never be retried automatically.
 */
export async function sendTransferWebhook(url: string): Promise<WebhookResult> {
  try {
    const response = await fetch(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS) });
    if (response.ok) return { result: "sent", error: "" };
    if (response.status >= 300 && response.status < 500) return { result: "not_delivered", error: `MacroDroid: HTTP ${response.status}` };
    return { result: "unknown", error: `MacroDroid: HTTP ${response.status}` };
  } catch {
    return { result: "unknown", error: "Jawaab lagama helin MacroDroid" };
  }
}

/**
 * Orders the transfer of each shop's owed SLSH to Akoonka Dhexe through that shop's MacroDroid webhook.
 * The caller must already have verified that the actor may collect for these shops ("all" = Admin Guud).
 * Each shop's owed lines are claimed in the database before its phone is contacted, so a second tap,
 * a retry or a second person can never order the same amount twice.
 */
export async function collectOwedTransfers(input: {
  userClient: SupabaseClient<Database>;
  actorId: string;
  branchIds: string[] | "all";
}): Promise<TransferOutcome[]> {
  const { data: centralNumber, error: numberError } = await input.userClient.rpc("current_withdrawal_account_number");
  if (numberError || !centralNumber) throw new Error("Lambarka Akoonka Dhexe lama akhrin karo.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  let open = supabaseAdmin.from("slsh_transfers").select("branch_id, amount").in("status", ["pending", "failed"]).limit(5000);
  if (input.branchIds !== "all") open = open.in("branch_id", input.branchIds);
  const { data: openRows, error: openError } = await open;
  if (openError) throw new Error("Lacagta laga rabo meheradaha lama akhrin karo.");
  const owed = new Map<string, number>();
  for (const row of openRows ?? []) owed.set(row.branch_id, (owed.get(row.branch_id) ?? 0) + Number(row.amount));
  const targets = [...owed.keys()];
  if (targets.length === 0) return [];

  const { data: hooks, error: hookError } = await supabaseAdmin.from("branch_webhooks").select("branch_id, url").in("branch_id", targets);
  if (hookError) throw new Error("Webhook-yada meheradaha lama akhrin karo.");
  const hookOf = new Map((hooks ?? []).map((row) => [row.branch_id, row.url]));

  const results = await Promise.all(
    targets.map(async (branchId): Promise<TransferOutcome | null> => {
      const hook = hookOf.get(branchId);
      if (!hook) return { branchId, amount: Math.round((owed.get(branchId) ?? 0) * 100) / 100, status: "no_webhook" };
      const { data: claim, error: claimError } = await supabaseAdmin.rpc("claim_slsh_transfers", { _branch_id: branchId });
      const claimed = claim?.[0];
      if (claimError || !claimed || claimed.ids.length === 0) return null;
      const amount = Number(claimed.amount);
      const url = buildTransferUrl(hook, centralNumber, amount);
      const sent: WebhookResult = url ? await sendTransferWebhook(url) : { result: "not_delivered", error: "Webhook ama lambar aan sax ahayn" };
      // Unknown outcome: the lines stay "sending", which nothing re-claims. Only Admin Guud can reopen them or mark them received, after checking the phone.
      if (sent.result === "unknown") return { branchId, amount, status: "unknown" };
      const { error: finishError } = await supabaseAdmin.rpc("finish_slsh_transfers", { _actor: input.actorId, _ids: claimed.ids, _ok: sent.result === "sent", _error: sent.error });
      // If the result could not be written the lines also stay "sending", rather than the app sending twice.
      if (finishError) console.error("SLSH transfer result was not recorded:", finishError.message);
      return { branchId, amount, status: sent.result === "sent" ? "sent" : "failed" };
    }),
  );
  return results.filter((row): row is TransferOutcome => row !== null);
}
