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

export function canDeleteAccount(params: {
  actorUserId: string;
  targetUserId: string;
  targetRoles: readonly string[];
}): { allowed: true } | { allowed: false; reason: string } {
  if (params.actorUserId === params.targetUserId) {
    return { allowed: false, reason: "Ma tirtiri kartid akoonkaaga Admin." };
  }
  if (params.targetRoles.includes("admin")) {
    return { allowed: false, reason: "Ma tirtiri kartid akoon leh doorka Admin." };
  }
  return { allowed: true };
}