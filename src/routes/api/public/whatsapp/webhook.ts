import { createFileRoute } from "@tanstack/react-router";
import { verifyWebhookRequest } from "@lovable.dev/webhooks-js";
import type { Json } from "@/integrations/supabase/types";

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["WHATSAPP_API_KEY"];
        if (!secret) {
          console.error("WHATSAPP_API_KEY is not configured");
          return Response.json({ error: "Webhook secret unavailable" }, { status: 500 });
        }

        const deliveryId = request.headers.get("x-lovable-delivery")?.trim() ?? "";
        const eventName = request.headers.get("x-lovable-event")?.trim() ?? "";
        if (!deliveryId || !eventName) {
          return Response.json({ error: "Missing delivery or event header" }, { status: 400 });
        }

        let rawBody: string;
        try {
          const verified = await verifyWebhookRequest({
            req: request,
            secret,
            maxBodyBytes: 4 * 1024 * 1024,
          });
          rawBody = verified.body;
        } catch (err) {
          console.error("WhatsApp webhook signature verification failed:", err);
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        let payload: Json;
        try {
          payload = JSON.parse(rawBody) as Json;
        } catch {
          return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
        }
        if (payload === null) {
          return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { processWebhookEventRow, recoverPendingWebhookEvents } = await import(
          "@/lib/whatsapp.server"
        );

        let row: {
          id: string;
          event: string;
          payload: Json;
          attempts: number;
          processed_at: string | null;
        } | null = null;

        const { data: inserted, error: insertErr } = await supabaseAdmin
          .from("whatsapp_webhook_events")
          .insert({
            delivery_id: deliveryId,
            event: eventName,
            payload,
          })
          .select("id, event, payload, attempts, processed_at")
          .maybeSingle();

        if (insertErr) {
          if (insertErr.code === "23505") {
            const { data: existing, error: fetchErr } = await supabaseAdmin
              .from("whatsapp_webhook_events")
              .select("id, event, payload, attempts, processed_at")
              .eq("delivery_id", deliveryId)
              .single();
            if (fetchErr || !existing) {
              console.error("Failed loading duplicate webhook delivery:", fetchErr);
              return Response.json({ error: "Database error" }, { status: 500 });
            }
            row = existing;
          } else {
            console.error("Failed persisting WhatsApp webhook event:", insertErr);
            return Response.json({ error: "Database error" }, { status: 500 });
          }
        } else {
          row = inserted;
        }

        if (!row) {
          return Response.json({ error: "Database error" }, { status: 500 });
        }

        if (row.processed_at) {
          return Response.json({ ok: true, duplicate: true }, { status: 200 });
        }

        try {
          const outcome = await processWebhookEventRow(row);
          await recoverPendingWebhookEvents(5);
          return Response.json({ ok: true, outcome }, { status: 200 });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error("Failed processing WhatsApp webhook event:", row.id, message);
          const backoffSec = Math.min(600, 30 * Math.pow(2, row.attempts));
          await supabaseAdmin
            .from("whatsapp_webhook_events")
            .update({
              attempts: row.attempts + 1,
              next_retry_at: new Date(Date.now() + backoffSec * 1000).toISOString(),
              processing_error: message,
            })
            .eq("id", row.id);
          return Response.json({ error: "Processing failed" }, { status: 500 });
        }
      },
    },
  },
});