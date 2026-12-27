/** Browser-safe rules for Maamulka Awoodaha. The database (feature_level / feature_access) is the real boundary; these mirror it for the screens. */

export type FeatureLevel = "off" | "view" | "full";
export type Audience = "manager" | "employee";

export const FEATURE_LEVEL_LABEL: Record<FeatureLevel, string> = {
  off: "Dansan (OFF)",
  view: "Aragti Keliya (View Only)",
  full: "Isticmaal Buuxa (Full Access)",
};
export const AUDIENCE_LABEL: Record<Audience, string> = { manager: "Maamulaha Shaqada", employee: "Shaqaalaha Guud" };
export const AUDIENCES: ReadonlyArray<Audience> = ["manager", "employee"];

export const MODULE_LABEL_MIN = 2;
export const MODULE_LABEL_MAX = 60;
export const MODULE_DESCRIPTION_MAX = 500;
export const MODULE_ITEM_TITLE_MAX = 150;
export const MODULE_ITEM_BODY_MAX = 5000;

export type RegistryRow = {
  key: string;
  label: string;
  manager_default: string;
  employee_default: string;
  is_custom: boolean;
  hidden: boolean;
  description: string;
};
export type PermissionRow = { feature_key: string; audience: string; subject: string; level: string };

/** Built-in sections that only exist on one dashboard; staff files stay with Admin Guud behind the secret. */
const BUILT_IN_AUDIENCES: Record<string, ReadonlyArray<Audience>> = {
  "staff-files": [],
  "my-file": ["employee"],
  accounts: ["manager"],
  audit: ["manager"],
};

export function featureAudiences(key: string): ReadonlyArray<Audience> {
  return BUILT_IN_AUDIENCES[key] ?? AUDIENCES;
}

export function toLevel(value: string | null | undefined): FeatureLevel {
  return value === "full" || value === "view" ? value : "off";
}

/** Level a role gets: the saved role switch, otherwise the section's default. */
export function roleLevel(row: RegistryRow, audience: Audience, permissions: ReadonlyArray<PermissionRow>): FeatureLevel {
  const saved = permissions.find((p) => p.feature_key === row.key && p.audience === audience && p.subject === "");
  return toLevel(saved ? saved.level : audience === "manager" ? row.manager_default : row.employee_default);
}

/** An account's own override, or null when it follows its role. */
export function accountOverride(key: string, userId: string, permissions: ReadonlyArray<PermissionRow>): FeatureLevel | null {
  const saved = permissions.find((p) => p.feature_key === key && p.audience === "account" && p.subject === userId);
  return saved ? toLevel(saved.level) : null;
}

/** Admin Guud can never be restricted; everyone else gets what the database reported, and nothing while it is unknown. */
export function levelFor(levels: Readonly<Record<string, FeatureLevel>> | undefined, key: string, isMainAdmin: boolean): FeatureLevel {
  if (isMainAdmin) return "full";
  return levels?.[key] ?? "off";
}

export function moduleKey(uuid: string): string {
  return `module-${uuid}`;
}

export function validateModuleDraft(label: string, description: string): { ok: true; label: string; description: string } | { ok: false; error: string } {
  const name = label.trim();
  const text = description.trim();
  if (name.length < MODULE_LABEL_MIN || name.length > MODULE_LABEL_MAX) return { ok: false, error: `Magaca qaybtu waa inuu ahaadaa ${MODULE_LABEL_MIN} ilaa ${MODULE_LABEL_MAX} xaraf.` };
  if (text.length > MODULE_DESCRIPTION_MAX) return { ok: false, error: "Sharaxaaddu aad bay u dheer tahay." };
  return { ok: true, label: name, description: text };
}

/** Shop name suggested when a custom section is turned into a real shop: emoji and symbols go, since the name is also the login username. */
export function shopNameFromSection(label: string): string {
  return label.replace(/[^\p{L}\p{N} .&'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}
