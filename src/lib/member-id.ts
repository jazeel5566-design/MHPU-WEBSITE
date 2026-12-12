import "server-only";
import { db } from "./db";
import { can } from "./access";

type Who = Parameters<typeof can>[0];

/** Open ID copies: staff who handle applications or edit member records. */
export const canViewIdCopy = (u: Who) => can(u, "applications") || can(u, "membersEdit");
/** Upload or replace one: staff who edit member records. */
export const canUploadIdCopy = (u: Who) => can(u, "membersEdit");

/** A member's ID copy: the one on their record, else the one sent with their application
 *  (members approved before copies were kept on the member record). */
export async function memberIdCopy(memberId: string): Promise<{ file: string; at: Date | null; reference: string | null } | null> {
  const [m, app] = await Promise.all([
    db.member.findUnique({ where: { id: memberId }, select: { idDocFile: true, idDocAt: true } }),
    db.application.findFirst({ where: { memberId, idDocFile: { not: null } }, orderBy: { createdAt: "desc" }, select: { idDocFile: true, reference: true, createdAt: true } }),
  ]);
  if (m?.idDocFile && m.idDocFile !== app?.idDocFile) return { file: m.idDocFile, at: m.idDocAt, reference: null };
  return app?.idDocFile ? { file: app.idDocFile, at: app.createdAt, reference: app.reference } : null;
}
