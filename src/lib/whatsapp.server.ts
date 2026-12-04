import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, Json } from "@/integrations/supabase/types";
import { formatMoney, isValidWhatsAppDigits, normalizeE164Digits } from "./format";
import { emptyCategoryAmounts, nonZeroCategories, type CategoryAmounts } from "./categories";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/whatsapp";

const STATUS_RANK: Record<string, number> = {
  pending: 0,
  accepted: 1,
  sent: 2,
  delivered: 3,
  read: 4,
  failed: 5,
};

export type WhatsAppSendResult = {
  sent: boolean;
  status: "accepted" | "failed" | "skipped";
  providerMessageId: string | null;
  reason?: string;
};

export async function sendAdminWhatsAppAlert(params: {
  entryId: string;
  branchName: string;
  income: number;
  expense: number;
  notes: string;
  hasVoiceNote: boolean;
  entryDate: string;
  categoryAmounts?: CategoryAmounts;
}): Promise<WhatsAppSendResult> {
  const { data: settings } = await supabaseAdmin
    .from("app_settings")
    .select("admin_whatsapp_phone, currency_code")
    .eq("id", 1)
    .maybeSingle();

  const currency = settings?.currency_code ?? "USD";
  const recipientDigits = normalizeE164Digits(settings?.admin_whatsapp_phone ?? "");

  const net = params.income - params.expense;
  const lines = [
    `Suldaan Smart — ${params.branchName}`,
    `Taariikh: ${params.entryDate}`,
  ];
  for (const category of nonZeroCategories(params.categoryAmounts ?? emptyCategoryAmounts())) {
    lines.push(`${category.label}: ${formatMoney(category.amount, currency)}`);
  }
  lines.push(
    `Soo galay (wadarta 7-da qaybood): ${formatMoney(params.income, currency)}`,
    `Baxay: ${formatMoney(params.expense, currency)}`,
    `Haraaga: ${formatMoney(net, currency)}`,
  );
  if (params.notes.trim()) {
    lines.push(`Faahfaahin: ${params.notes.trim().slice(0, 160)}`);
  }
  if (params.hasVoiceNote) {
    lines.push("Cod (Voice Note) ayaa ku lifaaqan gudaha abka.");
  }
  const messageBody = lines.join("\n");

  if (!isValidWhatsAppDigits(recipientDigits)) {
    await supabaseAdmin.from("whatsapp_outbound_messages").insert({
      entry_id: params.entryId,
      recipient_phone: recipientDigits || "unset",
      message_body: messageBody,
      status: "failed",
      failed_at: new Date().toISOString(),
      error_details: { reason: "Admin WhatsApp number is not configured" },
    });
    return { sent: false, status: "skipped", providerMessageId: null, reason: "Lambarka WhatsApp-ka Admin-ka lama dejin." };
  }

  const lovableKey = process.env["LOVABLE_API_KEY"];
  const whatsappKey = process.env["WHATSAPP_API_KEY"];

  const { data: outboundRow, error: insertErr } = await supabaseAdmin
    .from("whatsapp_outbound_messages")
    .insert({
      entry_id: params.entryId,
      recipient_phone: recipientDigits,
      message_body: messageBody,
      status: "pending",
    })
    .select("id")
    .single();

  if (insertErr || !outboundRow) {
    console.error("Failed to create outbound WhatsApp log:", insertErr);
    return { sent: false, status: "failed", providerMessageId: null, reason: "Kaydinta ogeysiiska ayaa fashilantay." };
  }

  if (!lovableKey || !whatsappKey) {
    await supabaseAdmin
      .from("whatsapp_outbound_messages")
      .update({
        status: "failed",
        failed_at: new Date().toISOString(),
        error_details: { reason: "WhatsApp Business connector is not linked yet" },
        updated_at: new Date().toISOString(),
      })
      .eq("id", outboundRow.id);
    return { sent: false, status: "skipped", providerMessageId: null, reason: "WhatsApp Business weli laguma xirin mashruuca." };
  }

  try {
    const response = await fetch(`${GATEWAY_URL}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": whatsappKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: recipientDigits,
        type: "text",
        text: { body: messageBody },
      }),
    });

    const rawText = await response.text();
    if (!response.ok) {
      console.error(`WhatsApp gateway send failed [${response.status}]: ${rawText}`);
      await supabaseAdmin
        .from("whatsapp_outbound_messages")
        .update({
          status: "failed",
          failed_at: new Date().toISOString(),
          error_details: { http_status: response.status, body: rawText.slice(0, 1000) },
          updated_at: new Date().toISOString(),
        })
        .eq("id", outboundRow.id);
      return { sent: false, status: "failed", providerMessageId: null, reason: `Meta WhatsApp khalad (${response.status})` };
    }

    let providerMessageId: string | null = null;
    try {
      const parsed = JSON.parse(rawText) as { messages?: Array<{ id?: string }> };
      providerMessageId = parsed.messages?.[0]?.id ?? null;
    } catch {
      providerMessageId = null;
    }

    await supabaseAdmin
      .from("whatsapp_outbound_messages")
      .update({
        provider_message_id: providerMessageId,
        status: "accepted",
        updated_at: new Date().toISOString(),
      })
      .eq("id", outboundRow.id);

    if (providerMessageId) {
      await reconcileStoredStatusesForMessage(providerMessageId);
    }
    await recoverPendingWebhookEvents(5);

    return { sent: true, status: "accepted", providerMessageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("WhatsApp send threw:", message);
    await supabaseAdmin
      .from("whatsapp_outbound_messages")
      .update({
        status: "failed",
        failed_at: new Date().toISOString(),
        error_details: { error: message },
        updated_at: new Date().toISOString(),
      })
      .eq("id", outboundRow.id);
    return { sent: false, status: "failed", providerMessageId: null, reason: "Dirista WhatsApp-ka ayaa fashilantay." };
  }
}

interface MetaStatusItem {
  id?: string;
  status?: string;
  timestamp?: string;
  errors?: Json;
}

function extractStatuses(payload: Json): MetaStatusItem[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
  const entry = (payload as Record<string, unknown>)["entry"];
  if (!Array.isArray(entry) || entry.length === 0) return [];
  const firstEntry = entry[0] as Record<string, unknown> | undefined;
  const changes = firstEntry?.["changes"];
  if (!Array.isArray(changes) || changes.length === 0) return [];
  const firstChange = changes[0] as Record<string, unknown> | undefined;
  const value = firstChange?.["value"] as Record<string, unknown> | undefined;
  const statuses = value?.["statuses"];
  if (!Array.isArray(statuses)) return [];
  return statuses as MetaStatusItem[];
}

function parseProviderIsoTime(ts: string | undefined): string | null {
  if (!ts) return null;
  const sec = Number(ts);
  if (!Number.isFinite(sec) || sec <= 0) return null;
  return new Date(sec * 1000).toISOString();
}

export async function applyStatusToOutbound(statusItem: MetaStatusItem): Promise<"matched" | "unmatched"> {
  if (!statusItem.id || !statusItem.status) return "matched";

  const { data: existing, error } = await supabaseAdmin
    .from("whatsapp_outbound_messages")
    .select("id, status, sent_at, delivered_at, read_at, failed_at, error_details")
    .eq("provider_message_id", statusItem.id)
    .maybeSingle();

  if (error) throw new Error(`Failed to query outbound message: ${error.message}`);
  if (!existing) return "unmatched";

  const incomingStatus = statusItem.status.toLowerCase();
  const currentRank = STATUS_RANK[existing.status] ?? 0;
  const incomingRank = STATUS_RANK[incomingStatus] ?? 0;
  const eventTime = parseProviderIsoTime(statusItem.timestamp);

  const patch: Database["public"]["Tables"]["whatsapp_outbound_messages"]["Update"] = {
    updated_at: new Date().toISOString(),
  };

  if (incomingRank > currentRank) {
    patch.status = incomingStatus;
  }
  if (incomingStatus === "sent" && !existing.sent_at && eventTime) {
    patch.sent_at = eventTime;
  } else if (incomingStatus === "delivered" && !existing.delivered_at && eventTime) {
    patch.delivered_at = eventTime;
  } else if (incomingStatus === "read" && !existing.read_at && eventTime) {
    patch.read_at = eventTime;
  } else if (incomingStatus === "failed") {
    if (!existing.failed_at && eventTime) patch.failed_at = eventTime;
    if (statusItem.errors !== undefined) patch.error_details = statusItem.errors;
  }

  const { error: updateErr } = await supabaseAdmin
    .from("whatsapp_outbound_messages")
    .update(patch)
    .eq("id", existing.id);

  if (updateErr) throw new Error(`Failed to update outbound status: ${updateErr.message}`);
  return "matched";
}

export async function processWebhookEventRow(row: {
  id: string;
  event: string;
  payload: Json;
  attempts: number;
}): Promise<"processed" | "deferred"> {
  if (row.event === "whatsapp.status") {
    const statuses = extractStatuses(row.payload);
    let hasUnmatched = false;
    for (const s of statuses) {
      const res = await applyStatusToOutbound(s);
      if (res === "unmatched") hasUnmatched = true;
    }

    if (hasUnmatched && row.attempts < 6) {
      const deferSec = Math.min(300, 15 * Math.pow(2, row.attempts));
      const deferUntil = new Date(Date.now() + deferSec * 1000).toISOString();
      await supabaseAdmin
        .from("whatsapp_webhook_events")
        .update({
          attempts: row.attempts + 1,
          deferred_until: deferUntil,
          next_retry_at: deferUntil,
          processing_error: "Waiting for outbound message record",
        })
        .eq("id", row.id);
      return "deferred";
    }
  }

  await supabaseAdmin
    .from("whatsapp_webhook_events")
    .update({
      processed_at: new Date().toISOString(),
      processing_error: null,
      deferred_until: null,
      attempts: row.attempts + 1,
    })
    .eq("id", row.id);

  return "processed";
}

export async function reconcileStoredStatusesForMessage(providerMessageId: string): Promise<void> {
  const { data: pendingRows } = await supabaseAdmin
    .from("whatsapp_webhook_events")
    .select("id, event, payload, attempts")
    .eq("event", "whatsapp.status")
    .is("processed_at", null)
    .order("received_at", { ascending: true })
    .limit(25);

  if (!pendingRows?.length) return;

  for (const row of pendingRows) {
    const statuses = extractStatuses(row.payload);
    if (statuses.some((s) => s.id === providerMessageId)) {
      try {
        await processWebhookEventRow(row);
      } catch (err) {
        console.error("Failed reconciling deferred webhook row:", row.id, err);
      }
    }
  }
}

export async function recoverPendingWebhookEvents(limit = 5): Promise<void> {
  const nowIso = new Date().toISOString();
  const { data: runnable } = await supabaseAdmin
    .from("whatsapp_webhook_events")
    .select("id, event, payload, attempts")
    .is("processed_at", null)
    .lte("next_retry_at", nowIso)
    .or(`deferred_until.is.null,deferred_until.lte.${nowIso}`)
    .order("next_retry_at", { ascending: true })
    .limit(limit);

  if (!runnable?.length) return;

  for (const row of runnable) {
    try {
      await processWebhookEventRow(row);
    } catch (err) {
      const backoffSec = Math.min(600, 30 * Math.pow(2, row.attempts));
      const nextRetry = new Date(Date.now() + backoffSec * 1000).toISOString();
      await supabaseAdmin
        .from("whatsapp_webhook_events")
        .update({
          attempts: row.attempts + 1,
          next_retry_at: nextRetry,
          processing_error: err instanceof Error ? err.message : String(err),
        })
        .eq("id", row.id);
    }
  }
}