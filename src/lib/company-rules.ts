/** Browser-safe rules for Xeerarka Shirkadda (company rules every employee can read). */
export const RULE_TITLE_MAX = 150;
export const RULE_BODY_MAX = 5000;

export interface RuleDraft {
  title: string;
  body: string;
}

export type RuleValidation = { ok: true; rule: RuleDraft } | { ok: false; error: string };

/** Admin Guud and Maamulaha Shaqada add, edit and delete rules; the database policies enforce the same rule. */
export function canManageCompanyRules(role: string): boolean {
  return role === "admin";
}

/** Every signed-in shop account and both admins read the rules. */
export function canReadCompanyRules(role: string): boolean {
  return role === "admin" || role === "branch";
}

export function validateRuleDraft(draft: RuleDraft): RuleValidation {
  const title = draft.title.trim();
  if (!title) return { ok: false, error: "Geli cinwaanka xeerka." };
  if (title.length > RULE_TITLE_MAX) return { ok: false, error: `Cinwaanku kama badnaan karo ${RULE_TITLE_MAX} xaraf.` };
  const body = draft.body.trim();
  if (body.length > RULE_BODY_MAX) return { ok: false, error: `Qoraalka xeerku kama badnaan karo ${RULE_BODY_MAX} xaraf.` };
  return { ok: true, rule: { title, body } };
}

/** Last-updated time in East Africa Time, e.g. 17/12/2026, 06:14. */
export function formatRuleTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Mogadishu" }).format(new Date(iso));
}

/** Rules are listed in the order they were written; each position gets its own colour token (--rule-N in styles.css). */
export const RULE_COLOR_COUNT = 12;
export function ruleColorIndex(position: number): number {
  return (Math.max(0, Math.floor(position)) % RULE_COLOR_COUNT) + 1;
}
