export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 72;
export const MIN_BRANCH_NAME_LENGTH = 2;
export const MAX_BRANCH_NAME_LENGTH = 60;

export function validateNewPassword(password: string): { ok: true } | { ok: false; error: string } {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: "Erayga sirta ah waa inuu ka kooban yahay ugu yaraan 6 xaraf." };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: "Erayga sirta ah aad buu u dheer yahay (ugu badnaan 72 xaraf)." };
  }
  return { ok: true };
}

export function validateBranchName(name: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = name.trim();
  if (trimmed.length < MIN_BRANCH_NAME_LENGTH) {
    return { ok: false, error: "Magaca meheraddu waa inuu ka kooban yahay ugu yaraan 2 xaraf." };
  }
  if (trimmed.length > MAX_BRANCH_NAME_LENGTH) {
    return { ok: false, error: "Magaca meheraddu aad buu u dheer yahay (ugu badnaan 60 xaraf)." };
  }
  return { ok: true, value: trimmed };
}

export const MAIN_ADMIN_ROLE = "main_admin";
export const MAIN_ADMIN_LABEL = "Admin Guud";
export const CO_ADMIN_LABEL = "Maamulaha Shaqada";

/** The Main Admin holds main_admin on top of admin; an admin without it is a Second Admin. */
export function adminLabelForRoles(roles: readonly string[]): string | null {
  if (roles.includes(MAIN_ADMIN_ROLE)) return MAIN_ADMIN_LABEL;
  if (roles.includes("admin")) return CO_ADMIN_LABEL;
  return null;
}

type AccountAction = {
  actorUserId: string;
  targetUserId: string;
  targetRoles: readonly string[];
  /** Left out means the actor is not the Main Admin. */
  actorIsMainAdmin?: boolean;
};

/** Nobody deletes themselves or the Main Admin; only the Main Admin deletes a Second Admin. */
export function canDeleteAccount(params: AccountAction): { allowed: true } | { allowed: false; reason: string } {
  if (params.actorUserId === params.targetUserId) {
    return { allowed: false, reason: "Ma tirtiri kartid akoonkaaga Admin." };
  }
  if (params.targetRoles.includes(MAIN_ADMIN_ROLE)) {
    return { allowed: false, reason: "Akoonka Admin Guud lama tirtiri karo." };
  }
  if (params.targetRoles.includes("admin") && params.actorIsMainAdmin !== true) {
    return { allowed: false, reason: "Admin Guud oo keliya ayaa tirtiri kara akoon Admin ah." };
  }
  return { allowed: true };
}

/** Password and other changes: an Admin account is changed only by itself or by the Main Admin. */
export function canEditAccount(params: AccountAction): { allowed: true } | { allowed: false; reason: string } {
  const targetIsAdmin = params.targetRoles.includes("admin") || params.targetRoles.includes(MAIN_ADMIN_ROLE);
  if (!targetIsAdmin || params.actorUserId === params.targetUserId) return { allowed: true };
  if (params.targetRoles.includes(MAIN_ADMIN_ROLE)) {
    return { allowed: false, reason: "Akoonka Admin Guud waxaa beddeli kara isaga oo keliya." };
  }
  if (params.actorIsMainAdmin !== true) {
    return { allowed: false, reason: "Admin Guud oo keliya ayaa beddeli kara akoon Admin ah." };
  }
  return { allowed: true };
}

/** Accounts sign in with a username; Supabase Auth still needs an email, so one is derived from it. */
export const LOGIN_EMAIL_DOMAIN = "suldaan.local";
export const ADMIN_USERNAME = "admin";

/** Case-insensitive, spaces ignored: "Suld DBBet", "sulddbbet" and " SuldDBBet " are the same username. */
export function normalizeLoginUsername(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[^a-z0-9._-]/g, "");
}

/** A branch's login username is its own name, lowercased with spaces removed. */
export function usernameFromBranchName(branchName: string): string {
  return normalizeLoginUsername(branchName);
}

export function loginEmailFor(username: string): string {
  return `${normalizeLoginUsername(username)}@${LOGIN_EMAIL_DOMAIN}`;
}

/** What to show for an account's login: the username for username accounts, the email for older ones. */
export function displayLogin(email: string): string {
  const suffix = `@${LOGIN_EMAIL_DOMAIN}`;
  return email.toLowerCase().endsWith(suffix) ? email.slice(0, -suffix.length) : email;
}

/** A branch name must give a usable username that no other branch (or the Admin) already has. */
export function validateBranchUsername(
  branchName: string,
  otherBranchNames: readonly string[],
): { ok: true; username: string } | { ok: false; error: string } {
  const username = usernameFromBranchName(branchName);
  if (username.length < 2) {
    return { ok: false, error: "Magaca meheraddu waa inuu leeyahay ugu yaraan 2 xaraf ama tiro (username ahaan)." };
  }
  if (username === ADMIN_USERNAME) {
    return { ok: false, error: "Magaca 'admin' waxaa loo hayaa Admin-ka; dooro magac kale." };
  }
  if (otherBranchNames.some((name) => usernameFromBranchName(name) === username)) {
    return { ok: false, error: "Meherad kale ayaa leh username-kan; dooro magac ka duwan." };
  }
  return { ok: true, username };
}

/** A Second Admin's username must be usable and must not be "admin" or any branch's username. */
export function validateCoAdminUsername(
  input: string,
  branchNames: readonly string[],
): { ok: true; username: string } | { ok: false; error: string } {
  const username = normalizeLoginUsername(input);
  if (username.length < 3) {
    return { ok: false, error: "Username-ku waa inuu leeyahay ugu yaraan 3 xaraf ama tiro." };
  }
  if (username.length > 30) {
    return { ok: false, error: "Username-ku aad buu u dheer yahay (ugu badnaan 30 xaraf)." };
  }
  if (username === ADMIN_USERNAME) {
    return { ok: false, error: "Magaca 'admin' waxaa leh Admin Guud; dooro magac kale (tusaale: admin2)." };
  }
  if (branchNames.some((name) => usernameFromBranchName(name) === username)) {
    return { ok: false, error: "Meherad ayaa leh username-kan; dooro magac ka duwan." };
  }
  return { ok: true, username };
}
