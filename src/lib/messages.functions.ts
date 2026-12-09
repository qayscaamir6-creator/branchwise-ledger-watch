import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_MESSAGE_LENGTH, MAX_VOICE_SECONDS, messageVoiceFolder, receiptFolder, validateOutgoingMessage } from "./messages";

const MESSAGE_COLUMNS =
  "id, kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, attachment_path, attachment_name, entry_id, created_at, voice_note_path, voice_note_duration_sec, sender_label, admin_read_at, admin_voice_played_at";

export const sendInternalMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        recipientBranchId: z.string().uuid().nullable(),
        isBroadcast: z.boolean(),
        body: z.string().max(MAX_MESSAGE_LENGTH + 200),
        attachmentPath: z.string().max(300).nullable(),
        attachmentName: z.string().max(200).nullable(),
        voicePath: z.string().max(300).nullable().default(null),
        voiceDurationSec: z.number().int().min(1).max(MAX_VOICE_SECONDS).nullable().default(null),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: isAdmin, error: roleError } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (roleError) throw new Error("Ogolaanshaha lama xaqiijin karo. Mar kale isku day.");
    // The Admin writes as head office (null); a branch account writes as its own branch. RLS enforces both.
    let senderBranchId: string | null = null;
    if (!isAdmin) {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("branch_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (profileError || !profile?.branch_id) {
        throw new Error("Akoonkaagu meherad kuma xirna, fariin ma diri kartid.");
      }
      senderBranchId = profile.branch_id;
    }

    const check = validateOutgoingMessage({
      senderBranchId,
      recipientBranchId: data.recipientBranchId,
      isBroadcast: data.isBroadcast,
      body: data.body,
      hasAttachment: Boolean(data.attachmentPath),
      hasVoice: Boolean(data.voicePath),
    });
    if (!check.ok) throw new Error(check.reason);

    if (data.attachmentPath && !data.attachmentPath.startsWith(`${receiptFolder(senderBranchId)}/`)) {
      throw new Error("Rasiidka lama aqbalin: wuxuu ka baxsan yahay kaydkaaga.");
    }

    if (data.voicePath && !data.voicePath.startsWith(`${messageVoiceFolder(senderBranchId)}/`)) {
      throw new Error("Codka lama aqbalin: wuxuu ka baxsan yahay kaydkaaga.");
    }

    const { data: row, error } = await supabase
      .from("internal_messages")
      .insert({
        kind: "message",
        sender_user_id: userId,
        sender_branch_id: senderBranchId,
        recipient_branch_id: data.isBroadcast || senderBranchId !== null ? null : data.recipientBranchId,
        is_broadcast: data.isBroadcast,
        body: data.body.trim(),
        attachment_path: data.attachmentPath,
        attachment_name: data.attachmentPath ? (data.attachmentName ?? "Rasiid") : null,
        voice_note_path: data.voicePath,
        voice_note_duration_sec: data.voicePath ? (data.voiceDurationSec ?? 1) : null,
      })
      .select(MESSAGE_COLUMNS)
      .single();

    if (error || !row) {
      console.error("Failed to save internal message:", error);
      throw new Error("Dirista fariinta way fashilantay. Mar kale isku day.");
    }
    const { dispatchPendingPushes } = await import("./push.server");
    await dispatchPendingPushes().catch((pushError: unknown) => console.error("[push] dispatch failed:", pushError));
    return { message: row };
  });

export const getReceiptUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ messageId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    // Reading the message as the signed-in user is the access check.
    const { data: message } = await context.supabase
      .from("internal_messages")
      .select("attachment_path")
      .eq("id", data.messageId)
      .maybeSingle();

    if (!message?.attachment_path) {
      throw new Error("Rasiidka lama helin ama ma lihid ogolaansho.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage
      .from("receipts")
      .createSignedUrl(message.attachment_path, 300);
    if (error || !signed?.signedUrl) {
      throw new Error("Rasiidka lama furi karo hadda.");
    }
    const isPdf = message.attachment_path.toLowerCase().endsWith(".pdf");
    return { url: signed.signedUrl, isPdf };
  });

export const getMessageVoiceUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ messageId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    // Reading the message as the signed-in user is the access check.
    const { data: message } = await context.supabase
      .from("internal_messages")
      .select("voice_note_path")
      .eq("id", data.messageId)
      .maybeSingle();

    if (!message?.voice_note_path) {
      throw new Error("Codka lama helin ama ma lihid ogolaansho.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage
      .from("voice-notes")
      .createSignedUrl(message.voice_note_path, 300);
    if (error || !signed?.signedUrl) {
      throw new Error("Codka lama furi karo hadda.");
    }
    return { url: signed.signedUrl };
  });
