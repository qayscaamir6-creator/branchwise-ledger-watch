import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { MessageRow } from "./messages";
import { pushPayloadFor, type PushViewer } from "./push";
import { sendWebPush, vapidKeysFromSecret, b64urlEncode, type VapidKeys } from "./web-push.server";

const VAPID_SUBJECT = "https://branchwise-ledger-watch.lovable.app";

async function loadVapidKeys(): Promise<VapidKeys | null> {
  const secret = process.env["VAPID_PRIVATE_KEY"];
  if (!secret) {
    console.error("[push] VAPID_PRIVATE_KEY is not set; phone notifications are off.");
    return null;
  }
  return vapidKeysFromSecret(secret);
}

export async function pushPublicKey(): Promise<string | null> {
  const keys = await loadVapidKeys();
  return keys ? b64urlEncode(keys.publicKey) : null;
}

/**
 * Sends the phone notifications for every new message nobody has pushed yet.
 * The database claim makes it safe to call from several requests at once: each message is pushed once.
 */
export async function dispatchPendingPushes(): Promise<{ sent: number }> {
  const keys = await loadVapidKeys();
  if (!keys) return { sent: 0 };

  const { data: claimed, error: claimError } = await supabaseAdmin.rpc("claim_pending_push_messages");
  if (claimError) {
    console.error("[push] claim failed:", claimError.message);
    return { sent: 0 };
  }
  const messages = (claimed ?? []) as MessageRow[];
  if (messages.length === 0) return { sent: 0 };

  const { data: subscriptions, error: subError } = await supabaseAdmin
    .from("push_subscriptions")
    .select("user_id, endpoint, p256dh, auth");
  if (subError) {
    console.error("[push] reading subscriptions failed:", subError.message);
    return { sent: 0 };
  }
  if (!subscriptions || subscriptions.length === 0) return { sent: 0 };

  const userIds = [...new Set(subscriptions.map((s) => s.user_id))];
  const [profiles, admins, branches] = await Promise.all([
    supabaseAdmin.from("profiles").select("user_id, branch_id").in("user_id", userIds),
    supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin").in("user_id", userIds),
    supabaseAdmin.from("branches").select("id, name"),
  ]);
  // Without a trustworthy role read nobody is notified, rather than notifying the wrong accounts.
  if (profiles.error || admins.error) {
    console.error("[push] reading accounts failed:", profiles.error?.message ?? admins.error?.message);
    return { sent: 0 };
  }
  const adminIds = new Set((admins.data ?? []).map((r) => r.user_id));
  const branchOf = new Map((profiles.data ?? []).map((p) => [p.user_id, p.branch_id]));
  const branchNames = new Map((branches.data ?? []).map((b) => [b.id, b.name]));
  const branchName = (id: string) => branchNames.get(id);

  const jobs: Array<Promise<{ endpoint: string; status: number }>> = [];
  for (const subscription of subscriptions) {
    const viewer: PushViewer = {
      userId: subscription.user_id,
      isAdmin: adminIds.has(subscription.user_id),
      branchId: branchOf.get(subscription.user_id) ?? null,
    };
    for (const message of messages) {
      const payload = pushPayloadFor(message, viewer, branchName);
      if (!payload) continue;
      jobs.push(
        sendWebPush(subscription, JSON.stringify(payload), keys, VAPID_SUBJECT)
          .then((status) => ({ endpoint: subscription.endpoint, status }))
          .catch((error: unknown) => {
            console.error("[push] send failed:", error instanceof Error ? error.message : error);
            return { endpoint: subscription.endpoint, status: 0 };
          }),
      );
    }
  }

  const results = await Promise.all(jobs);
  const gone = [...new Set(results.filter((r) => r.status === 404 || r.status === 410).map((r) => r.endpoint))];
  if (gone.length > 0) {
    await supabaseAdmin.from("push_subscriptions").delete().in("endpoint", gone);
  }
  for (const result of results) {
    if (result.status >= 400 && result.status !== 404 && result.status !== 410) {
      console.error("[push] push service answered", result.status);
    }
  }
  return { sent: results.filter((r) => r.status >= 200 && r.status < 300).length };
}
