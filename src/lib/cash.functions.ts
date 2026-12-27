import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAIN_ADMIN_ROLE } from "./account-rules";
import { canSetupCashier, checkRefreshReading } from "./cash";

/** About 6 MB of image once decoded; the screen shrinks screenshots well below this. Always JPEG, so the stored file name is truthful. */
const jpegDataUrl = z.string().max(8_000_000, "Sawirku aad buu u weyn yahay.").regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, "Sawirka noociisa lama aqbalo.");

/**
 * Step 3–4 of a top-up: the employee's managment.io refresh screenshot is read by AI, checked against the cashier's Mobcash ID,
 * stored privately, and the balance it shows becomes the cashier's live balance. Nobody types the number.
 */
export const submitCashRefresh = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ requestId: z.string().uuid(), staffId: z.string().uuid().optional(), imageDataUrl: jpegDataUrl }).parse(d))
  .handler(async ({ data, context }): Promise<{ oldBalance: number; newBalance: number }> => {
    // Run as the signed-in account: its shop, its section level and the request's status are the access check.
    const { data: rows, error } = await context.supabase.rpc("cash_refresh_precheck", data.staffId ? { _request_id: data.requestId, _staff_id: data.staffId } : { _request_id: data.requestId });
    const cashier = rows?.[0];
    if (error || !cashier) throw new Error(error?.message ?? "Dalabkan lama helin.");
    if (cashier.mobcash_id.trim() === "") throw new Error("Admin Guud weli ma dejin Mobcash ID-ga Cashier-kan. Marka hore ha dejiyo \"Deji Cashier-ka\".");

    const { readRefreshScreenshot, dataUrlBytes } = await import("./cash.server");
    const checked = checkRefreshReading(cashier.mobcash_id, await readRefreshScreenshot(data.imageDataUrl));
    if (!checked.ok) throw new Error(checked.error);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${cashier.branch_id}/cash/${data.requestId}-refresh.jpg`;
    const upload = await supabaseAdmin.storage.from("receipts").upload(path, dataUrlBytes(data.imageDataUrl), { contentType: "image/jpeg", upsert: true });
    if (upload.error) {
      console.error("Cashier refresh screenshot upload failed:", upload.error.message);
      throw new Error("Sawirka lama kaydin karin. Mar kale isku day.");
    }
    const applied = await supabaseAdmin.rpc("apply_cash_refresh", { _request_id: data.requestId, _user_id: context.userId, _actor: cashier.actor, _balance: checked.balance, _path: path });
    const result = applied.data?.[0];
    if (applied.error || !result) throw new Error(applied.error?.message ?? "Hadhaaga lama cusboonaysiin karin. Mar kale isku day.");
    return { oldBalance: Number(result.old_balance), newBalance: Number(result.new_balance) };
  });

/** Step 2: Admin Guud marks the money as sent to the Masteragent, optionally with the transfer receipt. */
export const markCashSent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ requestId: z.string().uuid(), imageDataUrl: jpegDataUrl.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const main = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: MAIN_ADMIN_ROLE });
    if (main.error || !canSetupCashier(Boolean(main.data))) throw new Error("Admin Guud oo keliya ayaa xaqiijin kara in lacagta la diray.");
    const { data: request } = await context.supabase.from("cash_requests").select("status").eq("id", data.requestId).maybeSingle();
    if (request?.status !== "pending") throw new Error("Dalabkan ma sugayo lacag.");
    let path: string | null = null;
    if (data.imageDataUrl) {
      const { dataUrlBytes } = await import("./cash.server");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      path = `admin/cash/${data.requestId}-sent.jpg`;
      const upload = await supabaseAdmin.storage.from("receipts").upload(path, dataUrlBytes(data.imageDataUrl), { contentType: "image/jpeg", upsert: true });
      if (upload.error) {
        console.error("Cash receipt upload failed:", upload.error.message);
        throw new Error("Rasiidka lama kaydin karin. Mar kale isku day.");
      }
    }
    const { error } = await context.supabase.rpc("mark_cash_sent", path ? { _request_id: data.requestId, _receipt_path: path } : { _request_id: data.requestId });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** A short-lived link to Admin Guud's transfer receipt or the employee's refresh screenshot. */
export const getCashProofUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ requestId: z.string().uuid(), which: z.enum(["sent", "refresh"]) }).parse(d))
  .handler(async ({ data, context }) => {
    // Reading the request as the signed-in user is the access check.
    const { data: request } = await context.supabase.from("cash_requests").select("sent_receipt_path, refresh_path").eq("id", data.requestId).maybeSingle();
    const path = data.which === "sent" ? request?.sent_receipt_path : request?.refresh_path;
    if (!path) throw new Error("Sawirka lama helin ama ma lihid ogolaansho.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage.from("receipts").createSignedUrl(path, 300);
    if (error || !signed?.signedUrl) throw new Error("Sawirka lama furi karo hadda.");
    return { url: signed.signedUrl };
  });
