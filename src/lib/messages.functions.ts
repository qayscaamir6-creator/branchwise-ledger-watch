import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_MESSAGE_LENGTH, receiptFolder, validateOutgoingMessage } from "./messages";

export type DirectoryBranchDto = { id: string; branch_number: number; name: string };

const MESSAGE_COLUMNS =
  "id, kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, attachment_path, attachment_name, entry_id, created_at";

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
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const [{ data: isAdmin }, { data: isBranch }, { data: profile }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "branch" }),
      supabase.from("profiles").select("branch_id").eq("user_id", userId).maybeSingle(),
    ]);

    let senderBranchId: string | null;
    if (isAdmin) {
      senderBranchId = null;
    } else if (isBranch && profile?.branch_id) {
      senderBranchId = profile.branch_id;
    } else {
      throw new Error("Akoonkaagu weli laguma xirin meherad, fariin ma diri kartid.");
    }

    const check = validateOutgoingMessage({
      senderBranchId,
      recipientBranchId: data.recipientBranchId,
      isBroadcast: data.isBroadcast,
      body: data.body,
      hasAttachment: Boolean(data.attachmentPath),
    });
    if (!check.ok) throw new Error(check.reason);

    if (data.attachmentPath && !data.attachmentPath.startsWith(`${receiptFolder(senderBranchId)}/`)) {
      throw new Error("Rasiidka lama aqbalin: wuxuu ka baxsan yahay kaydka meheraddaada.");
    }

    const { data: row, error } = await supabase
      .from("internal_messages")
      .insert({
        kind: "message",
        sender_user_id: userId,
        sender_branch_id: senderBranchId,
        recipient_branch_id: data.isBroadcast ? null : data.recipientBranchId,
        is_broadcast: data.isBroadcast,
        body: data.body.trim(),
        attachment_path: data.attachmentPath,
        attachment_name: data.attachmentPath ? (data.attachmentName ?? "Rasiid") : null,
      })
      .select(MESSAGE_COLUMNS)
      .single();

    if (error || !row) {
      console.error("Failed to save internal message:", error);
      throw new Error("Dirista fariinta way fashilantay. Mar kale isku day.");
    }
    return { message: row };
  });

export const getMessagingDirectory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DirectoryBranchDto[]> => {
    const { supabase, userId } = context;
    const [{ data: isAdmin }, { data: isBranch }, { data: profile }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "branch" }),
      supabase.from("profiles").select("branch_id").eq("user_id", userId).maybeSingle(),
    ]);
    if (!isAdmin && !(isBranch && profile?.branch_id)) {
      throw new Error("Ogolaansho la'aan.");
    }

    // Branch names only (no targets): a branch needs them to address other branches.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: branches, error } = await supabaseAdmin
      .from("branches")
      .select("id, branch_number, name")
      .order("branch_number");
    if (error) throw new Error("Liiska meheradaha lama soo dejin karo.");
    return (branches ?? []).map((b) => ({ id: b.id, branch_number: b.branch_number, name: b.name }));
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
