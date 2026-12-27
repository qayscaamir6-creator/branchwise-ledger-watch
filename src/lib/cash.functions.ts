import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAIN_ADMIN_ROLE } from "./account-rules";
import { canSetupCashier, matchCashScreenshot, type CashRefreshReview } from "./cash";

/** About 6 MB of image once decoded; the screen shrinks screenshots well below this. Always JPEG, so the stored file name is truthful. */
const jpegDataUrl = z.string().max(8_000_000, "Sawirku aad buu u weyn yahay.").regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, "Sawirka noociisa lama aqbalo.");

/** Read only: stage immutable AI results for confirmation; never update balances on upload. */
export const previewCashRefresh = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ staffId: z.string().uuid().optional(), imageDataUrl: jpegDataUrl }).parse(d))
  .handler(async ({ data, context }): Promise<CashRefreshReview> => {
    const { data: overview, error } = await context.supabase.rpc("cashier_overview");
    if (error) throw new Error("Hadhaaga lama soo dejin karin.");
    const allowed = [];
    for (const branch of overview ?? []) {
      const access = await context.supabase.rpc("cash_can_write", { _branch_id: branch.branch_id });
      if (access.error) throw new Error("Ogolaanshaha lama hubin karin.");
      if (access.data) allowed.push({ id: branch.branch_id, name: branch.name, mobcashId: branch.mobcash_id, mobcash: Number(branch.mobcash) });
    }
    if (!allowed.length) throw new Error("Ma lihid awoodda kaydinta hadhaaga.");
    const { readRefreshScreenshot } = await import("./cash.server");
    const extracted = await readRefreshScreenshot(data.imageDataUrl);
    const matched = matchCashScreenshot(extracted, allowed);
    const pending = await context.supabase.from("cash_requests").select("branch_id").eq("status", "pending");
    if (pending.error) throw new Error("Xaaladda dalabka lama hubin karin.");
    const pendingIds = new Set((pending.data ?? []).map(row => row.branch_id));
    const blocked = matched.rows.filter(row => pendingIds.has(row.branchId));
    matched.rows = matched.rows.filter(row => !pendingIds.has(row.branchId));
    const main = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: MAIN_ADMIN_ROLE });
    if (main.error) throw new Error("Ogolaanshaha lama hubin karin.");
    // Employees never receive any other branch's amounts, even if the screenshot contains them.
    const unmatched = main.data ? matched.unmatched : [];
    if (!matched.rows.length) return { reviewId: null, rows: [], unmatched, blocked };
    const actor = await context.supabase.rpc("cash_actor_name", data.staffId ? { _staff_id: data.staffId } : { _staff_id: "00000000-0000-0000-0000-000000000000" });
    if (actor.error) throw new Error("Magaca diraha lama hubin karin.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const id = crypto.randomUUID();
    const saved = await supabaseAdmin.from("cash_refresh_reviews").insert({ id, user_id: context.userId, actor: actor.data ?? "Shaqaale", rows: matched.rows });
    if (saved.error) throw new Error("Liiska lama diyaarin karin. Mar kale isku day.");
    return { reviewId: id, ...matched, unmatched, blocked };
  });

/** Only the saved, server-produced review can be confirmed. The database rechecks scope, ID, status and balance atomically. */
export const confirmCashRefresh = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ reviewId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("confirm_cash_refresh_review", { _review_id: data.reviewId });
    if (result.error) throw new Error(result.error.message);
    return { count: result.data };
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
