import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { ADMIN_USERNAME, loginEmailFor, normalizeLoginUsername, usernameFromBranchName } from "./account-rules";

const BAD_LOGIN = "Magaca meheradda ama erayga sirta ah waa khalad.";
const MAX_CANDIDATES = 6;

type SignInResult = { ok: true; accessToken: string; refreshToken: string } | { ok: false; error: string };

/**
 * Username sign-in. The username is tried as <username>@suldaan.local, then against the accounts
 * the name stands for: "admin" means the Main Admin account (a Second Admin signs in with its own username), a branch name means the accounts assigned
 * to that branch. Emails never leave the server; only a correct password returns a session.
 */
export const signInWithUsername = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ username: z.string().min(1).max(120), password: z.string().min(1).max(72) }).parse(data),
  )
  .handler(async ({ data }): Promise<SignInResult> => {
    const raw = data.username.trim();
    const candidates: string[] = [];
    const add = (email: string | null | undefined) => {
      const clean = email?.trim().toLowerCase();
      if (clean && !candidates.includes(clean) && candidates.length < MAX_CANDIDATES) candidates.push(clean);
    };

    if (raw.includes("@")) {
      add(raw);
    } else {
      const username = normalizeLoginUsername(raw);
      if (!username) return { ok: false, error: BAD_LOGIN };
      add(loginEmailFor(username));

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      let userIds: string[] = [];
      if (username === ADMIN_USERNAME) {
        const { data: admins } = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "main_admin").limit(MAX_CANDIDATES);
        userIds = (admins ?? []).map((r) => r.user_id);
      } else {
        const { data: branches } = await supabaseAdmin.from("branches").select("id, name");
        const branchIds = (branches ?? []).filter((b) => usernameFromBranchName(b.name) === username).map((b) => b.id);
        if (branchIds.length > 0) {
          const { data: members } = await supabaseAdmin
            .from("profiles")
            .select("user_id")
            .in("branch_id", branchIds)
            .order("created_at")
            .limit(MAX_CANDIDATES);
          userIds = (members ?? []).map((r) => r.user_id);
        }
      }
      for (const id of userIds) {
        const { data: found } = await supabaseAdmin.auth.admin.getUserById(id);
        add(found.user?.email);
      }
    }

    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const authClient = createClient<Database>(process.env["SUPABASE_URL"]!, key, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });

    for (const email of candidates) {
      const { data: signedIn, error } = await authClient.auth.signInWithPassword({ email, password: data.password });
      if (!error && signedIn.session) {
        return { ok: true, accessToken: signedIn.session.access_token, refreshToken: signedIn.session.refresh_token };
      }
    }
    return { ok: false, error: BAD_LOGIN };
  });
