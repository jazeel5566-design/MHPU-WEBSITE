import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { sendBulkEmail } from "./email";
import { siteUrl } from "./security";

/*
 * Who an event is for, and the invitation email.
 *
 * Audience (Event.visibility): PUBLIC (everyone), MEMBERS (all members), SELECTED (only the chosen
 * members, plus staff). For SELECTED, Event.inviteGroups holds group tokens and Event.inviteMemberIds
 * individual members:
 *   UNION:<affiliateId> · PROF:<profession> · ATOLL:<atoll> · REPS · GROUP:<memberGroupId>
 * Groups are matched when someone looks, so a member who joins a union later also sees the event.
 */

export const isGroupToken = (t: string) => /^(UNION|PROF|ATOLL|GROUP):.+$/.test(t) || t === "REPS";

/** Statuses that get invited: active members, plus (if ticked) every other status except resigned. */
const statusesFor = (includeInactive: boolean) => (includeInactive ? ["ACTIVE", "INACTIVE", "LAPSED", "SUSPENDED"] : ["ACTIVE"]);

/** The tokens one member matches. */
export async function tokensForMember(m: { id: string; affiliateId: string | null; profession: string; atoll: string; isRep: boolean }) {
  const groups = await db.memberGroup.findMany({ where: { memberIds: { has: m.id } }, select: { id: true } });
  return [
    ...(m.affiliateId ? [`UNION:${m.affiliateId}`] : []),
    `PROF:${m.profession}`, `ATOLL:${m.atoll}`,
    ...(m.isRep ? ["REPS"] : []),
    ...groups.map((g) => `GROUP:${g.id}`),
  ];
}

/** Prisma filter: events this member may see (public, all-members, or selected events they're invited to). */
export async function eventsVisibleTo(m: Parameters<typeof tokensForMember>[0]): Promise<Prisma.EventWhereInput> {
  const tokens = await tokensForMember(m);
  return { OR: [{ visibility: { in: ["PUBLIC", "MEMBERS"] } }, { visibility: "SELECTED", OR: [{ inviteMemberIds: { has: m.id } }, { inviteGroups: { hasSome: tokens } }] }] };
}

/** Is this member invited to this event? (Always true for public and all-member events.) */
export async function memberCanSeeEvent(e: { visibility: string; inviteGroups: string[]; inviteMemberIds: string[] }, m: Parameters<typeof tokensForMember>[0]) {
  if (e.visibility !== "SELECTED") return true;
  if (e.inviteMemberIds.includes(m.id)) return true;
  const tokens = await tokensForMember(m);
  return e.inviteGroups.some((t) => tokens.includes(t));
}

type InviteSpec = { visibility: string; inviteGroups: string[]; inviteMemberIds: string[]; includeInactive: boolean };

/** Prisma filter for the members an event is for. */
export async function invitedMembersWhere(e: InviteSpec): Promise<Prisma.MemberWhereInput> {
  const status = { in: statusesFor(e.includeInactive) };
  if (e.visibility !== "SELECTED") return { status };
  const g = (p: string) => e.inviteGroups.filter((t) => t.startsWith(p)).map((t) => t.slice(p.length));
  const groupIds = g("GROUP:");
  const groupMembers = groupIds.length ? (await db.memberGroup.findMany({ where: { id: { in: groupIds } }, select: { memberIds: true } })).flatMap((x) => x.memberIds) : [];
  const or: Prisma.MemberWhereInput[] = [];
  const ids = [...new Set([...e.inviteMemberIds, ...groupMembers])];
  if (ids.length) or.push({ id: { in: ids } });
  if (g("UNION:").length) or.push({ affiliateId: { in: g("UNION:") } });
  if (g("PROF:").length) or.push({ profession: { in: g("PROF:") } });
  if (g("ATOLL:").length) or.push({ atoll: { in: g("ATOLL:") } });
  if (e.inviteGroups.includes("REPS")) or.push({ isRep: true });
  if (!or.length) return { id: { in: [] } };
  return { status, OR: or };
}

/** A usable email address (imported members without one have a placeholder). */
export const realEmail = (email: string | null | undefined) => !!email && /@/.test(email) && !/@no-email\.invalid$/i.test(email);

const when = (d: Date) => d.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Email the invitation to everyone the event is for. Returns how many were sent. */
export async function emailEventInvitation(eventId: string): Promise<{ ok: boolean; sent: number; noEmail: number; skipped?: boolean; error?: string }> {
  const e = await db.event.findUnique({ where: { id: eventId } });
  if (!e) return { ok: false, sent: 0, noEmail: 0, error: "Event not found." };
  const members = await db.member.findMany({ where: await invitedMembersWhere(e), select: { fullName: true, email: true } });
  const withEmail = members.filter((m) => realEmail(m.email));
  const noEmail = members.length - withEmail.length;
  if (!withEmail.length) return { ok: true, sent: 0, noEmail };
  const site = await siteUrl();
  const type = e.type.charAt(0) + e.type.slice(1).toLowerCase();
  const paragraphs = [
    "Dear {{params.name}},",
    `You are invited to the MHPU ${type.toLowerCase()}: **${e.title}**`,
    `**When:** ${when(e.startsAt)}${e.endsAt ? ` – ${e.endsAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}\n**Where:** ${e.location}`,
    ...(e.meetingUrl ? [`**Join online:** ${site}/api/meetings/${e.id}/join\nSign in with your MHPU login. The link opens 15 minutes before the start.`] : []),
    ...(e.description.trim() ? [e.description.trim().slice(0, 1500)] : []),
    ...(e.agenda.length ? [`**Agenda:**\n${e.agenda.map((a, i) => `${i + 1}. ${a}`).join("\n")}`] : []),
    `See your events and RSVP in the member portal: ${site}/members/events`,
    "Maldives Health Professionals Union (MHPU)",
  ];
  const r = await sendBulkEmail({
    recipients: withEmail.map((m) => ({ email: m.email!.trim(), name: m.fullName, params: { name: m.fullName.split(" ")[0] || m.fullName } })),
    subject: `${type}: ${e.title} · ${e.startsAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`,
    paragraphs, tag: "event-invite",
  });
  if (r.ok) await db.event.update({ where: { id: e.id }, data: { emailedAt: new Date(), emailedCount: r.sent } });
  return { ok: r.ok, sent: r.sent, noEmail, skipped: r.skipped, error: r.error };
}

/** Choices for the "Who's invited" picker on the event form. */
export async function inviteOptions() {
  const [unions, members, groups] = await Promise.all([
    db.affiliate.findMany({ select: { id: true, name: true, shortName: true }, orderBy: { name: "asc" } }),
    db.member.findMany({ where: { status: { not: "RESIGNED" } }, select: { id: true, fullName: true, membershipNo: true, affiliateId: true, profession: true, atoll: true, isRep: true, status: true, email: true }, orderBy: { fullName: "asc" } }),
    db.memberGroup.findMany({ select: { id: true, name: true, memberIds: true }, orderBy: { name: "asc" } }),
  ]);
  const distinct = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return {
    unions: unions.map((u) => ({ id: u.id, name: u.shortName && u.shortName !== u.name ? `${u.name} (${u.shortName})` : u.name })),
    professions: distinct(members.map((m) => m.profession)),
    atolls: distinct(members.map((m) => m.atoll)),
    groups,
    members: members.map((m) => ({ id: m.id, name: m.fullName, no: m.membershipNo, aff: m.affiliateId, prof: m.profession, atoll: m.atoll, rep: m.isRep, status: m.status, email: realEmail(m.email) })),
  };
}

/**
 * The attendance list: everyone who joined online, plus (for selected-member events) everyone invited
 * who didn't. Joined first, in the order they joined.
 */
export async function attendanceList(eventId: string) {
  const e = await db.event.findUnique({ where: { id: eventId } });
  if (!e) return null;
  const sel = { id: true, fullName: true, membershipNo: true, employer: true, profession: true } as const;
  const [joins, invited, invitedCount] = await Promise.all([
    db.eventAttendance.findMany({ where: { eventId }, include: { member: { select: sel } }, orderBy: { joinedAt: "asc" } }),
    e.visibility === "SELECTED" ? db.member.findMany({ where: await invitedMembersWhere(e), select: sel, orderBy: { fullName: "asc" } }) : Promise.resolve([]),
    db.member.count({ where: await invitedMembersWhere(e) }),
  ]);
  const joinedIds = new Set(joins.map((j) => j.memberId));
  const rows = [
    ...joins.map((j) => ({ ...j.member, joinedAt: j.joinedAt as Date | null })),
    ...invited.filter((m) => !joinedIds.has(m.id)).map((m) => ({ ...m, joinedAt: null as Date | null })),
  ];
  return { event: e, rows, joined: joins.length, invitedCount };
}
