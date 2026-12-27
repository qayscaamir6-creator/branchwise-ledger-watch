import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAIN_ADMIN_ROLE } from "./account-rules";
import { canEditWithdrawalAccount, canSaveSlshWithdrawal, normalizeWithdrawalAccountNumber, ownBranchWithdrawalRows } from "./slsh";
import { extractWithdrawalRows, type ExtractedRow } from "./slsh.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { TransferOutcome } from "./slsh";

/** Who may order transfers: Admin Guud for every shop, a shop account for its own shop only; both need full access to Lacagta SLSH. */
async function transferScope(context: { supabase: SupabaseClient<Database>; userId: string }): Promise<{ main: boolean; branchId: string | null }> {
  const [admin, main, level] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: MAIN_ADMIN_ROLE }),
    context.supabase.rpc("feature_level", { _key: "slsh" }),
  ]);
  if (admin.error || main.error || level.error) throw new Error("Doorkaaga lama xaqiijin karo. Mar kale isku day.");
  if (level.data !== "full") throw new Error("Ma lihid awoodda wareejinta lacagta SLSH.");
  if (Boolean(admin.data) && Boolean(main.data)) return { main: true, branchId: null };
  if (admin.data) return { main: false, branchId: null };
  const { data: profile, error } = await context.supabase.from("profiles").select("branch_id").eq("user_id", context.userId).maybeSingle();
  if (error || !profile?.branch_id) return { main: false, branchId: null };
  const { data: member, error: memberError } = await context.supabase.rpc("is_branch_member", { _user_id: context.userId, _branch_id: profile.branch_id });
  if (memberError) throw new Error("Meheraddaada lama xaqiijin karo.");
  return { main: false, branchId: member ? profile.branch_id : null };
}

/** About 6 MB of image once decoded; the screen shrinks screenshots well below this. */
const MAX_IMAGE_CHARS = 8_000_000;

const screenshotInput = z.object({
  imageDataUrl: z
    .string()
    .max(MAX_IMAGE_CHARS, "Sawirku aad buu u weyn yahay.")
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Sawirka noociisa lama aqbalo."),
});

/** Reads a withdrawal screenshot with AI. Nothing is saved: the Admin reviews and confirms the list first. */
export const readWithdrawalScreenshot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => screenshotInput.parse(d))
  .handler(async ({ data, context }): Promise<{ rows: ExtractedRow[] }> => {
    const [{ data: isAdmin, error: adminError }, { data: isMain, error: mainError }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: MAIN_ADMIN_ROLE }),
    ]);
    if (adminError || mainError) throw new Error("Doorkaaga lama xaqiijin karo. Mar kale isku day.");
    const { data: assigned, error: assignedError } = await context.supabase.rpc("is_assigned_branch_user", { _user_id: context.userId });
    if (assignedError) throw new Error("Meheraddaada lama xaqiijin karo.");
    const main = Boolean(isAdmin) && Boolean(isMain);
    if (!main && !assigned) throw new Error("Ma lihid oggolaanshaha akhrinta sawirka.");
    if (main) return { rows: await extractWithdrawalRows(data.imageDataUrl) };
    const { data: branch, error: branchError } = await context.supabase.from("branches").select("id, name").single();
    if (branchError || !branch || !canSaveSlshWithdrawal(false, branch.id)) {
      throw new Error("Meheraddaada lama xaqiijin karo.");
    }
    const { data: entries, error: entriesError } = await context.supabase.from("slsh_ledger_entries").select("source_name, branch_id").eq("branch_id", branch.id).order("created_at", { ascending: false }).limit(600);
    if (entriesError) throw new Error("Diiwaanka meheraddaada lama akhrin karo.");
    const aliases = (entries ?? []).map((entry) => ({ sourceName: entry.source_name, branchId: branch.id }));
    return { rows: ownBranchWithdrawalRows(await extractWithdrawalRows(data.imageDataUrl), branch, aliases) };
  });

const withdrawalInput = z.object({
  batchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z.array(z.object({ branchId: z.string().uuid(), sourceName: z.string().trim().max(120), amount: z.number().positive().max(999999999999) })).min(1).max(100),
  /** Admin Guud only: also order every shop's owed amount to Akoonka Dhexe right after saving. */
  collect: z.boolean().optional(),
});

export const confirmSlshWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => withdrawalInput.parse(d))
  .handler(async ({ data, context }) => {
    const { postSlshWithdrawal } = await import("./slsh-ledger.server");
    const { batchId } = await postSlshWithdrawal(context.supabase, { batchDate: data.batchDate, items: data.items });
    // The list is saved from here on. A transfer problem is reported, never thrown, so nobody saves the same list twice to "retry".
    let transfers: TransferOutcome[] = [];
    let transferError: string | null = null;
    try {
      const scope = await transferScope(context);
      const branchIds = scope.main ? (data.collect ? ("all" as const) : null) : scope.branchId ? [scope.branchId] : null;
      if (branchIds) {
        const { collectOwedTransfers } = await import("./slsh-transfer.server");
        transfers = await collectOwedTransfers({ userClient: context.supabase, actorId: context.userId, branchIds });
      }
    } catch (error) {
      transferError = error instanceof Error ? error.message : "Wareejinta lama bilaabi karin.";
    }
    return { batchId, transfers, transferError };
  });

/** Orders what is still owed: every shop for Admin Guud, the caller's own shop for a shop account. */
export const collectSlshTransfers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ transfers: TransferOutcome[] }> => {
    const scope = await transferScope(context);
    const branchIds = scope.main ? ("all" as const) : scope.branchId ? [scope.branchId] : null;
    if (!branchIds) throw new Error("Ma lihid oggolaanshaha wareejinta lacagta SLSH.");
    const { collectOwedTransfers } = await import("./slsh-transfer.server");
    return { transfers: await collectOwedTransfers({ userClient: context.supabase, actorId: context.userId, branchIds }) };
  });

export const saveWithdrawalAccountNumber = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ number: z.string().refine((value) => normalizeWithdrawalAccountNumber(value) !== null, "Geli lambar caalami ah oo sax ah, kuna bilaabmaya +.") }).parse(d))
  .handler(async ({ data, context }) => {
    // The RPC validates both admin roles; its trigger also blocks direct unauthorized updates.
    const [admin, main] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: MAIN_ADMIN_ROLE }),
    ]);
    if (admin.error || main.error || !canEditWithdrawalAccount(Boolean(admin.data), Boolean(main.data))) {
      throw new Error("Admin Guud oo keliya ayaa beddeli kara lambarka akoonka dhexe.");
    }
    const { data: number, error } = await context.supabase.rpc("set_withdrawal_account_number", { _number: data.number.trim() });
    if (error) throw new Error(error.message);
    return { number };
  });
