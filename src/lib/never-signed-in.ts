import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { realEmail } from "./event-invites";
import { normaliseMvMobile } from "./phone";

/** Members who have never signed in: an active member login, never used, made more than 7 days ago
 *  (newer ones have just been sent their details). */
export const neverSignedInWhere = (): Prisma.UserWhereInput => ({
  role: "MEMBER", active: true, lastLoginAt: null, createdAt: { lt: new Date(Date.now() - 7 * 864e5) }, member: { isNot: null },
});

export const RESENT = "login_details_resent";

/** Everyone who hasn't signed in, and whether they were already sent new details from this page. */
export async function neverSignedIn() {
  const users = await db.user.findMany({
    where: neverSignedInWhere(),
    select: { id: true, email: true, member: { select: { id: true, fullName: true, membershipNo: true, email: true, phone: true } } },
    orderBy: { member: { membershipNo: "asc" } },
  });
  const sent = new Map((await db.auditLog.findMany({ where: { action: RESENT, entityId: { in: users.map((u) => u.id) } }, select: { entityId: true, createdAt: true }, orderBy: { createdAt: "asc" } })).map((a) => [a.entityId!, a.createdAt]));
  return users.map((u) => {
    const m = u.member!;
    const to = realEmail(u.email) ? u.email.trim() : realEmail(m.email) ? m.email.trim() : null;
    return { userId: u.id, loginEmail: u.email, memberId: m.id, fullName: m.fullName, membershipNo: m.membershipNo, email: to, phone: normaliseMvMobile(m.phone), sentAt: sent.get(u.id) ?? null };
  });
}
