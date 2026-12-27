import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { canEditEntry, checkTargetAmount, formatMoney } from "./format";
import {
  adminLabelForRoles,
  canDeleteAccount,
  canEditAccount,
  displayLogin,
  validateCoAdminUsername,
  MAIN_ADMIN_ROLE,
  loginEmailFor,
  validateBranchUsername,
  MAX_BRANCH_NAME_LENGTH,
  MAX_PASSWORD_LENGTH,
  MIN_BRANCH_NAME_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "./account-rules";

export type BranchDto = {
  id: string;
  branch_number: number;
  name: string;
  target_amount: number;
  /** Day-shift check-in deadline (HH:MM:SS, Somalia time). */
  shift_start_time: string | null;
  /** Night-shift check-in deadline. */
  night_shift_start_time: string | null;
};

export type UserContextDto = {
  userId: string;
  email: string;
  fullName: string;
  role: "admin" | "branch" | "unassigned";
  /** True only for the Main Admin (Admin Guud); a Second Admin has role "admin" with this false. */
  isMainAdmin: boolean;
  /** "Admin Guud" or "Maamulaha Shaqada" for admins, otherwise null. */
  adminLabel: string | null;
  branch: BranchDto | null;
  /** Full branch details the account may see: every branch for admins, only its own for a branch account. */
  branches: BranchDto[];
  /** Names only, for labelling senders in the shared chat room. */
  chatBranches: { id: string; branch_number: number; name: string }[];
  currencyCode: string;
};

type AuthedContext = { supabase: SupabaseClient<Database>; userId: string };

/** Role checks run as the signed-in caller, never through the admin client. */
async function readAdminActor(context: AuthedContext): Promise<{ isAdmin: boolean; isMainAdmin: boolean }> {
  const [{ data: isAdmin }, { data: isMain }] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: MAIN_ADMIN_ROLE }),
  ]);
  return { isAdmin: Boolean(isAdmin), isMainAdmin: Boolean(isAdmin) && Boolean(isMain) };
}

/** Fails closed: an unreadable role list stops the action. */
async function readTargetRoles(context: AuthedContext, targetUserId: string): Promise<string[]> {
  const { data, error } = await context.supabase.from("user_roles").select("role").eq("user_id", targetUserId);
  if (error) throw new Error("Doorka akoonka lama xaqiijin karo. Mar kale isku day.");
  return (data ?? []).map((r) => r.role);
}

async function describeAccount(context: AuthedContext, targetUserId: string): Promise<string> {
  const { data } = await context.supabase
    .from("profiles")
    .select("email, full_name")
    .eq("user_id", targetUserId)
    .maybeSingle();
  if (!data) return "Akoon";
  const login = displayLogin(data.email);
  return data.full_name ? `${data.full_name} (${login})` : login;
}

/** The database decides the actor's label (Admin Guud / Maamulaha Shaqada); a failed log never undoes the action. */
async function logAdminAction(actorUserId: string, action: string, details: string): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("log_admin_action", {
      _actor: actorUserId,
      _action: action,
      _details: details,
    });
    if (error) console.error("Failed to write audit log:", error.message);
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
}

/** Maamulka Awoodaha: the Akoonnada switch is checked as the caller, so a restricted Maamulaha Shaqada cannot manage accounts by calling the server directly. Admin Guud always passes. */
async function requireAccountsLevel(context: AuthedContext, write: boolean): Promise<void> {
  const { data, error } = await context.supabase.rpc("feature_level", { _key: "accounts" });
  if (error || !(data === "full" || (!write && data === "view"))) throw new Error("Ma lihid awoodda qaybta Akoonnada.");
}

export const getMyContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UserContextDto> => {
    const { supabase, userId } = context;

    const [{ data: isAdmin }, { data: isBranch }, { data: profile }, { data: isMain }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "branch" }),
      supabase.from("profiles").select("email, full_name, branch_id").eq("user_id", userId).maybeSingle(),
      supabase.rpc("has_role", { _user_id: userId, _role: MAIN_ADMIN_ROLE }),
    ]);
    const isMainAdmin = Boolean(isAdmin) && Boolean(isMain);

    const role: "admin" | "branch" | "unassigned" = isAdmin
      ? "admin"
      : isBranch && profile?.branch_id
        ? "branch"
        : "unassigned";

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("currency_code")
      .eq("id", 1)
      .maybeSingle();

    const { data: branches } =
      role === "unassigned"
        ? { data: [] }
        : await supabase
            .from("branches")
            .select("id, branch_number, name, target_amount, shift_start_time, night_shift_start_time, hidden")
            .order("branch_number");

    // A shop Admin Guud hid leaves the Admin lists; its own account still sees its row.
    const list: BranchDto[] = (branches ?? []).filter((b) => role !== "admin" || !b.hidden).map((b) => ({
      id: b.id,
      branch_number: b.branch_number,
      name: b.name,
      target_amount: Number(b.target_amount) || 0,
      shift_start_time: b.shift_start_time,
      night_shift_start_time: b.night_shift_start_time,
    }));
    const { data: directory } = role === "branch" ? await supabase.rpc("branch_directory") : { data: null };
    const chatBranches = role === "branch"
      ? (directory ?? []).map((b) => ({ id: b.id, branch_number: b.branch_number, name: b.name }))
      : list.map((b) => ({ id: b.id, branch_number: b.branch_number, name: b.name }));
    const assignedBranch = profile?.branch_id
      ? (list.find((b) => b.id === profile.branch_id) ?? null)
      : null;

    return {
      userId,
      email: profile?.email ?? "",
      fullName: profile?.full_name ?? "",
      role,
      isMainAdmin,
      adminLabel: role === "admin" ? adminLabelForRoles(isMainAdmin ? ["admin", MAIN_ADMIN_ROLE] : ["admin"]) : null,
      branch: assignedBranch,
      branches: list,
      chatBranches,
      currencyCode: settings?.currency_code ?? "USD",
    };
  });

const createEntrySchema = z
  .object({
    branchId: z.string().uuid(),
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    income: z.number().finite().min(0),
    expense: z.number().finite().min(0),
    notes: z.string().max(1000),
    voiceNotePath: z.string().max(300).nullable(),
    voiceNoteDurationSec: z.number().int().min(0).max(3600).nullable(),
  })
  .refine((v) => v.income > 0 || v.expense > 0 || Boolean(v.voiceNotePath), {
    message: "Geli lacagta soo gashay, tan baxday, ama ku lifaaq cod.",
  });

export const createAccountingEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => createEntrySchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: branch } = await supabase
      .from("branches")
      .select("id, name, target_amount")
      .eq("id", data.branchId)
      .maybeSingle();

    if (!branch) {
      throw new Error("Meheradda lama helin ama ma lihid ogolaansho.");
    }

    const income = Math.round(data.income * 100) / 100;
    const targetCheck = checkTargetAmount(income, Number(branch.target_amount) || 0);
    if (!targetCheck.ok) {
      throw new Error(
        `Dirista waa la joojiyay: Xisaabtu way ka yar tahay intii laga rabay (${formatMoney(targetCheck.targetAmount)}). Waxaa dhiman ${formatMoney(targetCheck.shortfall)}.`,
      );
    }

    const { data: entry, error } = await supabase
      .from("accounting_entries")
      .insert({
        branch_id: data.branchId,
        submitted_by: userId,
        entry_date: data.entryDate,
        income,
        expense: data.expense,
        notes: data.notes.trim(),
        voice_note_path: data.voiceNotePath,
        voice_note_duration_sec: data.voiceNoteDurationSec,
      })
      .select("id, branch_id, entry_date, income, expense, notes, voice_note_path, voice_note_duration_sec, created_at")
      .single();

    if (error || !entry) {
      throw new Error(error?.message ?? "Kaydinta xisaabta way fashilantay.");
    }

    // The database trigger on accounting_entries alerts the Admin through built-in messaging.
    const { dispatchPendingPushes } = await import("./push.server");
    await dispatchPendingPushes().catch((pushError: unknown) => console.error("[push] dispatch failed:", pushError));
    return { entry };
  });

const updateEntrySchema = z.object({
  entryId: z.string().uuid(),
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  income: z.number().finite().min(0),
  expense: z.number().finite().min(0),
  notes: z.string().max(1000),
});

/** A branch edits only its own entries; the database policy is the boundary, this adds clear messages. */
export const updateAccountingEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => updateEntrySchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const [{ data: isAdmin }, { data: profile }, { data: existing }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.from("profiles").select("branch_id").eq("user_id", userId).maybeSingle(),
      supabase
        .from("accounting_entries")
        .select("id, branch_id, voice_note_path")
        .eq("id", data.entryId)
        .maybeSingle(),
    ]);

    if (!existing) throw new Error("Xisaabta lama helin.");
    if (!canEditEntry({ isAdmin: Boolean(isAdmin), userBranchId: profile?.branch_id ?? null, entryBranchId: existing.branch_id })) {
      throw new Error("Waxaad saxi kartaa xisaabta meheraddaada oo keliya.");
    }

    const income = Math.round(data.income * 100) / 100;
    const expense = Math.round(data.expense * 100) / 100;
    if (income === 0 && expense === 0 && !existing.voice_note_path) {
      throw new Error("Geli lacagta soo gashay ama tan baxday.");
    }

    const { data: branch } = await supabase
      .from("branches")
      .select("target_amount")
      .eq("id", existing.branch_id)
      .maybeSingle();
    const targetCheck = checkTargetAmount(income, Number(branch?.target_amount) || 0);
    if (!targetCheck.ok) {
      throw new Error(
        `Saxitaanka waa la joojiyay: Xisaabtu way ka yar tahay intii laga rabay (${formatMoney(targetCheck.targetAmount)}). Waxaa dhiman ${formatMoney(targetCheck.shortfall)}.`,
      );
    }

    const { data: entry, error } = await supabase
      .from("accounting_entries")
      .update({ entry_date: data.entryDate, income, expense, notes: data.notes.trim() })
      .eq("id", data.entryId)
      .select("id")
      .maybeSingle();

    if (error || !entry) {
      console.error("Failed to update accounting entry:", error);
      throw new Error("Saxitaanka xisaabta wuu fashilmay. Mar kale isku day.");
    }
    return { ok: true };
  });

export const adminRenameBranch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        branchId: z.string().uuid(),
        name: z.string().trim().min(MIN_BRANCH_NAME_LENGTH).max(MAX_BRANCH_NAME_LENGTH),
        targetAmount: z.number().finite().min(0).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Kaliya Admin ayaa magaca meheradda beddeli kara.");
    await requireAccountsLevel(context, true);

    // The name doubles as the branch's login username, so it must stay unique and never be "admin".
    const { data: others } = await context.supabase.from("branches").select("name").neq("id", data.branchId);
    const usernameCheck = validateBranchUsername(data.name, (others ?? []).map((b) => b.name));
    if (!usernameCheck.ok) throw new Error(usernameCheck.error);

    const patch: { name: string; target_amount?: number } = { name: data.name };
    if (data.targetAmount !== undefined) {
      patch.target_amount = data.targetAmount;
    }

    const { error } = await context.supabase
      .from("branches")
      .update(patch)
      .eq("id", data.branchId)
      .select("id")
      .single();

    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminAddBranch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        name: z.string().trim().min(MIN_BRANCH_NAME_LENGTH).max(MAX_BRANCH_NAME_LENGTH),
        targetAmount: z.number().finite().min(0).max(999_999_999),
        mobcashId: z.string().trim().max(30).regex(/^[A-Za-z0-9 -]*$/),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const actor = await readAdminActor(context);
    if (!actor.isMainAdmin) throw new Error("Admin Guud oo keliya ayaa meherad ku dari kara.");
    // The name doubles as the shop's login username, so it must stay unique and never be "admin".
    const { data: others, error: readError } = await context.supabase.from("branches").select("name");
    if (readError) throw new Error("Meheradaha lama akhrin karin. Mar kale isku day.");
    const usernameCheck = validateBranchUsername(data.name, (others ?? []).map((b) => b.name));
    if (!usernameCheck.ok) throw new Error(usernameCheck.error);
    const { data: id, error } = await context.supabase.rpc("add_branch", { _name: data.name, _target: data.targetAmount, _mobcash_id: data.mobcashId });
    if (error) throw new Error(error.message);
    return { ok: true, id };
  });

export const adminCreateBranchAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        password: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
        fullName: z.string().trim().min(2).max(80),
        branchId: z.string().uuid(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Kaliya Admin ayaa samayn kara akoon meherad.");
    await requireAccountsLevel(context, true);

    // The branch's own name is its login username; no email is asked for.
    const { data: allBranches } = await context.supabase.from("branches").select("id, name");
    const branch = (allBranches ?? []).find((b) => b.id === data.branchId);
    if (!branch) throw new Error("Meheradda lama helin.");
    const usernameCheck = validateBranchUsername(
      branch.name,
      (allBranches ?? []).filter((b) => b.id !== branch.id).map((b) => b.name),
    );
    if (!usernameCheck.ok) throw new Error(usernameCheck.error);
    const loginEmail = loginEmailFor(usernameCheck.username);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: loginEmail,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName },
    });

    if (createErr || !created.user) {
      if (/already|registered|exists/i.test(createErr?.message ?? "")) {
        throw new Error(
          `Meheradda ${branch.name} hore ayay u leedahay akoon (username: ${usernameCheck.username}). Beddel erayga sirta ah ama tirtir akoonkii hore.`,
        );
      }
      throw new Error(createErr?.message ?? "Samaynta akoonka way fashilantay.");
    }

    const newUserId = created.user.id;
    await supabaseAdmin.from("profiles").upsert({
      user_id: newUserId,
      email: loginEmail,
      full_name: data.fullName,
      branch_id: data.branchId,
      updated_at: new Date().toISOString(),
    });

    const { error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: newUserId, role: "branch" }, { onConflict: "user_id,role" });

    if (roleErr) throw new Error(roleErr.message);
    await logAdminAction(context.userId, "Akoon meherad la sameeyay", `${branch.name} — ${data.fullName} (${usernameCheck.username})`);
    return { ok: true, userId: newUserId, username: usernameCheck.username };
  });

export const adminListUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Ogolaansho la'aan.");
    await requireAccountsLevel(context, false);

    const [{ data: profiles }, { data: roles }] = await Promise.all([
      context.supabase.from("profiles").select("user_id, email, full_name, branch_id, created_at").order("created_at", { ascending: false }),
      context.supabase.from("user_roles").select("user_id, role"),
    ]);

    const roleMap = new Map<string, string[]>();
    for (const r of roles ?? []) {
      const list = roleMap.get(r.user_id) ?? [];
      list.push(r.role);
      roleMap.set(r.user_id, list);
    }

    return (profiles ?? []).map((p) => ({
      ...p,
      roles: roleMap.get(p.user_id) ?? [],
    }));
  });

export const adminAssignBranch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        targetUserId: z.string().uuid(),
        branchId: z.string().uuid().nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Kaliya Admin ayaa meherad u xiri kara akoon.");
    await requireAccountsLevel(context, true);

    const targetRoles = await readTargetRoles(context, data.targetUserId);
    if (adminLabelForRoles(targetRoles) !== null) {
      throw new Error("Akoon Admin ah laguma xiri karo meherad.");
    }
    const account = await describeAccount(context, data.targetUserId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("profiles")
      .update({ branch_id: data.branchId, updated_at: new Date().toISOString() })
      .eq("user_id", data.targetUserId);

    if (data.branchId) {
      await supabaseAdmin
        .from("user_roles")
        .upsert({ user_id: data.targetUserId, role: "branch" }, { onConflict: "user_id,role" });
    } else {
      await supabaseAdmin
        .from("user_roles")
        .delete()
        .eq("user_id", data.targetUserId)
        .eq("role", "branch");
    }
    await logAdminAction(context.userId, "Meheradda akoonka la beddelay", account);
    return { ok: true };
  });

export const adminUpdateUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        targetUserId: z.string().uuid(),
        newPassword: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const actor = await readAdminActor(context);
    if (!actor.isAdmin) throw new Error("Kaliya Admin ayaa beddeli kara erayga sirta ah.");
    await requireAccountsLevel(context, true);

    const targetRoles = await readTargetRoles(context, data.targetUserId);
    const check = canEditAccount({
      actorUserId: context.userId,
      targetUserId: data.targetUserId,
      targetRoles,
      actorIsMainAdmin: actor.isMainAdmin,
    });
    if (!check.allowed) throw new Error(check.reason);
    const account = await describeAccount(context, data.targetUserId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.targetUserId, {
      password: data.newPassword,
    });

    if (error) {
      throw new Error(error.message || "Beddelista erayga sirta ah way fashilantay.");
    }
    await logAdminAction(context.userId, "Eray sir ah la beddelay", account);
    return { ok: true };
  });

export const adminDeleteEmployeeAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        targetUserId: z.string().uuid(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const actor = await readAdminActor(context);
    if (!actor.isAdmin) throw new Error("Kaliya Admin ayaa tirtiri kara akoonka shaqaalaha.");
    await requireAccountsLevel(context, true);

    const targetRoles = await readTargetRoles(context, data.targetUserId);
    const check = canDeleteAccount({
      actorUserId: context.userId,
      targetUserId: data.targetUserId,
      targetRoles,
      actorIsMainAdmin: actor.isMainAdmin,
    });
    if (!check.allowed) {
      throw new Error(check.reason);
    }
    const account = await describeAccount(context, data.targetUserId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.targetUserId);
    if (error) {
      throw new Error(error.message || "Tirtirista akoonka way fashilantay.");
    }
    await logAdminAction(
      context.userId,
      adminLabelForRoles(targetRoles) ? "Akoon Maamulaha Shaqada la tirtiray" : "Akoon la tirtiray",
      account,
    );
    return { ok: true };
  });

/** Only the Main Admin creates a Second Admin: full admin access, without the main_admin role. */
export const adminCreateCoAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        username: z.string().trim().min(1).max(60),
        fullName: z.string().trim().min(2).max(80),
        password: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const actor = await readAdminActor(context);
    if (!actor.isMainAdmin) throw new Error("Admin Guud oo keliya ayaa samayn kara Maamulaha Shaqada.");

    const { data: branches } = await context.supabase.from("branches").select("name");
    const usernameCheck = validateCoAdminUsername(data.username, (branches ?? []).map((b) => b.name));
    if (!usernameCheck.ok) throw new Error(usernameCheck.error);
    const loginEmail = loginEmailFor(usernameCheck.username);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: loginEmail,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName },
    });
    if (createErr || !created.user) {
      if (/already|registered|exists/i.test(createErr?.message ?? "")) {
        throw new Error(`Username-ka '${usernameCheck.username}' hore ayaa loo isticmaalay; dooro mid kale.`);
      }
      throw new Error(createErr?.message ?? "Samaynta akoonka way fashilantay.");
    }

    const newUserId = created.user.id;
    await supabaseAdmin.from("profiles").upsert({
      user_id: newUserId,
      email: loginEmail,
      full_name: data.fullName,
      branch_id: null,
      updated_at: new Date().toISOString(),
    });
    const { error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: newUserId, role: "admin" }, { onConflict: "user_id,role" });
    if (roleErr) {
      // Without the role the account would be a dead login; remove it so the username can be reused.
      await supabaseAdmin.auth.admin.deleteUser(newUserId);
      throw new Error("Doorka Maamulaha Shaqada lama siin karin. Mar kale isku day.");
    }

    await logAdminAction(context.userId, "Maamulaha Shaqada la sameeyay", `${data.fullName} (${usernameCheck.username})`);
    return { ok: true, userId: newUserId, username: usernameCheck.username };
  });