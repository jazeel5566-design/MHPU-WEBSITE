import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { SESSION_COOKIE, SESSION_MAX_AGE, signSession, verifySession } from "./session";
import { PORTAL_ACCESS, type Role } from "./constants";
import { needsTwoFactorSetup, twoFactorEnforced } from "./two-factor-policy";
import { accessFor, can, canUseAdmin, canUseEditorial, homeFor, isAdmin, rolesOf, type AreaKey } from "./access";

export { homeFor };

export async function createSession(user: { id: string; role: string; name: string; sessionVersion?: number }) {
  const token = await signSession({ uid: user.id, role: user.role, name: user.name, sv: user.sessionVersion ?? 0 });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Current user from the DB (null if signed out or deactivated). */
export async function getCurrentUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const s = await verifySession(token);
  if (!s) return null;
  const user = await db.user.findUnique({ where: { id: s.uid }, include: { member: true } });
  if (!user || !user.active) return null;
  if ((s.sv ?? 0) !== user.sessionVersion) return null; // signed out everywhere (password changed / reset / deactivated)
  // Access: the main role, extra built-in roles and custom roles together (src/lib/access.ts).
  const custom = user.role === "MEMBER" || !user.customRoleIds.length ? [] : await db.staffRole.findMany({ where: { id: { in: user.customRoleIds } }, select: { name: true, areas: true }, orderBy: { name: "asc" } });
  return Object.assign(user, {
    access: user.role === "MEMBER" ? [] : accessFor(rolesOf(user), custom.flatMap((r) => r.areas)),
    customRoleNames: custom.map((r) => r.name),
  });
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** For API routes (downloads, exports): the signed-in user, or null if they must first choose a new
 *  password or (staff, after the deadline) set up two-factor — the same gates as requireRole. */
export async function getPortalUser() {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || (needsTwoFactorSetup(user) && twoFactorEnforced())) return null;
  return user;
}

/** The checks every portal page and action makes after "who is it": temporary password, two-factor. */
function gates(user: CurrentUser, next: string) {
  // Still on a temporary password (new account or reset by an admin): choose a new one first.
  if (user.mustChangePassword) redirect(`/login/new-password?next=${encodeURIComponent(next)}`);
  // Staff signed in before two-factor became required: set it up before going on.
  if (needsTwoFactorSetup(user) && twoFactorEnforced()) redirect("/login/two-factor/setup");
  return user;
}

async function signedIn(next: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

/** Guard: the login has at least one of these access areas (from any of its roles). */
export async function requireAccess(areas: AreaKey | AreaKey[], next = "/") {
  const user = await signedIn(next);
  if (![areas].flat().some((a) => can(user, a))) redirect("/login?denied=1");
  return gates(user, next);
}

/** Guard: Administrator only (staff & roles, settings, deletions, exports…). */
export async function requireAdmin(next = "/admin") {
  const user = await signedIn(next);
  if (!isAdmin(user)) redirect("/login?denied=1");
  return gates(user, next);
}

/** Guard for a portal: any admin area (or Administrator) / any editorial area. */
export async function requirePortal(portal: "admin" | "editorial", next = `/${portal}`) {
  const user = await signedIn(next);
  if (!(portal === "admin" ? canUseAdmin(user) : canUseEditorial(user))) redirect("/login?denied=1");
  return gates(user, next);
}

/** Guard by role (used for the member portal, which every login may enter). */
export async function requireRole(roles: Role[], next = "/") {
  const user = await signedIn(next);
  if (!roles.includes(user.role as Role)) redirect("/login?denied=1");
  // Still on a temporary password (new account or reset by an admin): choose a new one first.
  if (user.mustChangePassword) redirect(`/login/new-password?next=${encodeURIComponent(next)}`);
  // Staff signed in before two-factor became required: set it up before going on.
  if (needsTwoFactorSetup(user) && twoFactorEnforced()) redirect("/login/two-factor/setup");
  return user;
}

export async function requireMember() {
  // Staff who are union members use the same login, once an admin links it to their member record.
  const user = await requireRole(PORTAL_ACCESS.members, "/members");
  if (!user.member) redirect(user.role === "MEMBER" ? "/login?nomember=1" : homeFor(user));
  return { user, member: user.member };
}

/** Member-only pages: only ACTIVE members (dues paid, or activated by an admin).
 *  Everyone else is sent to their membership card, which explains how to become active. */
export async function requireActiveMember() {
  const r = await requireMember();
  if (r.member.status !== "ACTIVE") redirect("/members/card");
  return r;
}

