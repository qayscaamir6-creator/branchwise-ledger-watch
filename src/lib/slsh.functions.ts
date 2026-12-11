import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAIN_ADMIN_ROLE } from "./account-rules";
import { canEditWithdrawalAccount, canSaveSlshWithdrawal, normalizeWithdrawalAccountNumber, ownBranchWithdrawalRows } from "./slsh";
import { extractWithdrawalRows, type ExtractedRow } from "./slsh.server";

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
});

export const confirmSlshWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => withdrawalInput.parse(d))
  .handler(async ({ data, context }) => {
    const { postSlshWithdrawal } = await import("./slsh-ledger.server");
    return postSlshWithdrawal(context.supabase, data);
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
