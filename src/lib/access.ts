/**
 * Staff access, by area. Each built-in role is a ready-made set of areas (exactly the access it had
 * before custom roles existed). Admins can also create their own roles by ticking areas
 * (Admin → Staff & roles → Roles), and give a staff login several roles; its access is the union.
 *
 * Kept for the Administrator role only (never part of a custom role): staff & roles, site settings,
 * two-factor resets, member passwords and deletions, CSV exports and starting dues collection.
 *
 * Pure data and helpers (no database), so client components can use it too.
 */
import { ROLE_LABELS, type Role } from "./constants";

export type AreaKey =
  | "members" | "membersEdit" | "organisers" | "applications" | "dues" | "cases" | "finance"
  | "elections" | "unions" | "sms" | "sitePhotos" | "audit" | "features"
  | "write" | "publish" | "photoStories" | "minutes";

type Area = { key: AreaKey; label: string; desc?: string; portal: "admin" | "editorial"; roles: Role[] };

export const AREAS: Area[] = [
  { key: "members", portal: "admin", label: "Members: view records", desc: "Member list and records, dashboard.", roles: ["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "CASEWORKER", "TREASURER"] },
  { key: "membersEdit", portal: "admin", label: "Members: edit records & record payments", desc: "Includes viewing members.", roles: ["ADMIN", "TREASURER"] },
  { key: "organisers", portal: "admin", label: "Organisers: manage & monitor", desc: "Add organisers, assign and move members, give tasks, see their monthly work. Includes viewing members.", roles: ["ADMIN", "GENERAL_SECRETARY"] },
  { key: "applications", portal: "admin", label: "Applications (approve / reject)", roles: ["ADMIN", "PRESIDENT", "GENERAL_SECRETARY", "TREASURER"] },
  { key: "dues", portal: "admin", label: "Dues approvals", roles: ["ADMIN", "GENERAL_SECRETARY", "TREASURER"] },
  { key: "cases", portal: "admin", label: "Casework & inbox", roles: ["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "CASEWORKER"] },
  { key: "finance", portal: "admin", label: "Financial reports & online payments", roles: ["ADMIN", "TREASURER"] },
  { key: "elections", portal: "admin", label: "Elections & ballots", roles: ["ADMIN"] },
  { key: "unions", portal: "admin", label: "Workplace unions", roles: ["ADMIN"] },
  { key: "sms", portal: "admin", label: "SMS", roles: ["ADMIN"] },
  { key: "sitePhotos", portal: "admin", label: "Site photos", roles: ["ADMIN", "TREASURER"] },
  { key: "audit", portal: "admin", label: "Audit log", roles: ["ADMIN"] },
  { key: "features", portal: "admin", label: "Pages & features", roles: ["ADMIN"] },
  { key: "write", portal: "editorial", label: "Editorial: write articles", desc: "Their own drafts, sent for review.", roles: ["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "EDITOR", "AUTHOR"] },
  { key: "publish", portal: "editorial", label: "Editorial: publish & manage", desc: "All articles, columns, campaigns, events, documents. Includes writing.", roles: ["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "EDITOR"] },
  { key: "photoStories", portal: "editorial", label: "Photo stories", roles: ["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "EDITOR", "TREASURER"] },
  { key: "minutes", portal: "editorial", label: "Meeting minutes", desc: "Write and publish minutes; members invited to the meeting can read them.", roles: ["ADMIN", "GENERAL_SECRETARY"] },
];

/**
 * Areas that existed before a role's access was last saved. Areas added to the site later are given to
 * each built-in role as shipped, so an earlier change in Staff & roles doesn't silently withhold them.
 */
const AREAS_BEFORE_MINUTES: AreaKey[] = ["members", "membersEdit", "applications", "dues", "cases", "finance", "elections", "unions", "sms", "sitePhotos", "audit", "features", "write", "publish", "photoStories"];

export const AREA_KEYS = new Set<string>(AREAS.map((a) => a.key));
const ADMIN_AREAS = AREAS.filter((a) => a.portal === "admin").map((a) => a.key);
const EDITORIAL_AREAS = AREAS.filter((a) => a.portal === "editorial").map((a) => a.key);

/** Areas that come with another (editing members or managing organisers includes viewing members; publishing includes writing). */
const IMPLIES: Partial<Record<AreaKey, AreaKey[]>> = { membersEdit: ["members"], organisers: ["members"], publish: ["write"] };

/** Built-in roles whose access an admin can change (Admin → Staff & roles). The Administrator always has everything. */
export const EDITABLE_ROLES = ["GENERAL_SECRETARY", "PRESIDENT", "TREASURER", "EDITOR", "AUTHOR", "CASEWORKER"] as const;

/** Changes an admin made to built-in roles' access: role → its areas. Roles not listed keep their original access. */
export type RoleAccess = Partial<Record<string, AreaKey[]>>;

/** A built-in role's original areas (as shipped). */
export const defaultAreasOf = (role: string): AreaKey[] => AREAS.filter((a) => a.roles.includes(role as Role)).map((a) => a.key);

/** A built-in role's areas now: the Administrator has all; others use the admin's changes, else the original. */
export function areasOfRole(role: string, changes: RoleAccess = {}): AreaKey[] {
  if (role === "ADMIN") return AREAS.map((a) => a.key);
  if ((EDITABLE_ROLES as readonly string[]).includes(role) && changes[role]) return changes[role]!.filter((k) => AREA_KEYS.has(k));
  return defaultAreasOf(role);
}

/** Read the stored changes safely (bad or old values are ignored). */
export function parseRoleAccess(raw: string | null | undefined): RoleAccess {
  try {
    const v = JSON.parse(raw || "{}");
    const out: RoleAccess = {};
    const known = new Set<string>(Array.isArray(v?._known) ? v._known : AREAS_BEFORE_MINUTES);
    for (const r of EDITABLE_ROLES) {
      if (!Array.isArray(v?.[r])) continue;
      const saved = v[r].filter((k: unknown) => typeof k === "string" && AREA_KEYS.has(k)) as AreaKey[];
      const added = defaultAreasOf(r).filter((k) => !known.has(k) && !saved.includes(k));
      out[r] = AREAS.map((a) => a.key).filter((k) => saved.includes(k) || added.includes(k));
    }
    return out;
  } catch { return {}; }
}

/** Everything a login can do: its main role, its extra built-in roles, and its custom roles' areas. */
export function accessFor(roles: string[], customAreas: string[] = [], changes: RoleAccess = {}): AreaKey[] {
  const set = new Set<AreaKey>();
  for (const r of roles) for (const k of areasOfRole(r, changes)) set.add(k);
  for (const k of customAreas) if (AREA_KEYS.has(k)) set.add(k as AreaKey);
  for (const k of [...set]) for (const extra of IMPLIES[k] ?? []) set.add(extra);
  return AREAS.map((a) => a.key).filter((k) => set.has(k));
}

type Who = { role: string; extraRoles?: string[] | null; access?: string[] };

/** The login's built-in roles: main role first, then the extra ones. */
export const rolesOf = (u: Who) => [u.role, ...(u.extraRoles ?? []).filter((r) => r !== u.role)];
export const isAdmin = (u: Who | null | undefined) => !!u && rolesOf(u).includes("ADMIN");
const accessOf = (u: Who) => u.access ?? accessFor(rolesOf(u));
export const can = (u: Who | null | undefined, area: AreaKey) => !!u && accessOf(u).includes(area);
export const canAny = (u: Who | null | undefined, areas: AreaKey[]) => areas.some((a) => can(u, a));
export const canUseAdmin = (u: Who | null | undefined) => isAdmin(u) || canAny(u, ADMIN_AREAS);
export const canUseEditorial = (u: Who | null | undefined) => canAny(u, EDITORIAL_AREAS);

/** Where a login lands after signing in. */
export function homeFor(u: Who | string): string {
  const who: Who = typeof u === "string" ? { role: u } : u;
  if (who.role === "MEMBER") return "/members";
  // Finance-only staff (like the Treasurer) start on Financial reports.
  if (canUseAdmin(who)) return !isAdmin(who) && !can(who, "cases") && can(who, "finance") ? "/admin/finance" : "/admin";
  if (canUseEditorial(who)) return can(who, "write") ? "/editorial" : can(who, "photoStories") ? "/editorial/photo-stories" : "/editorial/minutes";
  return "/admin"; // a staff login without access yet: the admin portal explains it
}

/** "General Secretary · Caseworker / Organiser · Membership Officer": every role a login holds. */
export function roleNames(u: Who & { customRoleNames?: string[] }): string[] {
  const builtIn = rolesOf(u).filter((r) => r !== "STAFF" || !u.customRoleNames?.length).map((r) => ROLE_LABELS[r as Role] ?? r);
  return [...builtIn, ...(u.customRoleNames ?? [])];
}
