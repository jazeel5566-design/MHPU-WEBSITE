"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess, requireActiveMember } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/utils";
import { parseChoices } from "@/lib/meeting-polls";
import { canVoteInMeeting } from "@/lib/meeting-voters";

/* Staff (Meeting minutes access) run votes from the minutes page; members at the meeting vote (see src/lib/meeting-voters.ts). */

const back = (eventId: string, q: string) => redirect(`/editorial/minutes/${eventId}?${q}#votes`);
const err = (eventId: string, m: string) => back(eventId, "voteError=" + encodeURIComponent(m));

export async function createMeetingPoll(fd: FormData) {
  const user = await requireAccess("minutes", "/editorial/minutes");
  const eventId = str(fd, "eventId");
  const e = await db.event.findUnique({ where: { id: eventId }, select: { id: true, title: true } });
  if (!e) redirect("/editorial/minutes");
  const question = str(fd, "question").slice(0, 500);
  if (question.length < 3) err(eventId, "Write the question members will vote on.");
  const options = parseChoices(String(fd.get("choices") ?? ""));
  if (!options) err(eventId, "Give between 2 and 8 choices, one per line (or leave it empty for For / Against / Abstain).");
  const itemTitle = str(fd, "itemTitle").slice(0, 300) || null;
  const p = await db.meetingPoll.create({ data: { eventId, question, itemTitle, options: options!, counts: options!.map(() => 0), createdById: user.id } });
  await audit(user.id, "meeting_poll_open", "Event", eventId, question);
  revalidatePath(`/members/events/${eventId}/votes`);
  back(eventId, `voteSaved=opened&poll=${p.id}`);
}

export async function closeMeetingPoll(fd: FormData) {
  const user = await requireAccess("minutes", "/editorial/minutes");
  const id = str(fd, "id");
  const p = await db.meetingPoll.findUnique({ where: { id }, select: { eventId: true, question: true, status: true } });
  if (!p) redirect("/editorial/minutes");
  if (p.status === "OPEN") {
    await db.meetingPoll.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date() } });
    await audit(user.id, "meeting_poll_close", "Event", p.eventId, p.question);
  }
  revalidatePath(`/members/events/${p.eventId}/votes`);
  back(p.eventId, `voteSaved=closed&poll=${id}`);
}

export async function setMeetingPollOutcome(fd: FormData) {
  const user = await requireAccess("minutes", "/editorial/minutes");
  const id = str(fd, "id");
  const raw = str(fd, "outcome");
  const outcome = raw === "PASSED" || raw === "NOT_PASSED" ? raw : null;
  const p = await db.meetingPoll.findUnique({ where: { id }, select: { eventId: true, question: true, status: true } });
  if (!p) redirect("/editorial/minutes");
  if (p.status !== "CLOSED") err(p.eventId, "Close the vote before recording the outcome.");
  await db.meetingPoll.update({ where: { id }, data: { outcome } });
  await audit(user.id, "meeting_poll_outcome", "Event", p.eventId, `${p.question}: ${outcome ?? "none"}`);
  revalidatePath(`/members/events/${p.eventId}/votes`);
  back(p.eventId, `voteSaved=outcome&poll=${id}`);
}

export async function deleteMeetingPoll(fd: FormData) {
  const user = await requireAccess("minutes", "/editorial/minutes");
  const id = str(fd, "id");
  const p = await db.meetingPoll.findUnique({ where: { id }, select: { eventId: true, question: true } });
  if (!p) redirect("/editorial/minutes");
  await db.meetingPoll.delete({ where: { id } });
  await audit(user.id, "meeting_poll_delete", "Event", p.eventId, p.question);
  revalidatePath(`/members/events/${p.eventId}/votes`);
  back(p.eventId, "voteSaved=deleted");
}

/** A member's vote: only if they are at this meeting (joined online or marked present), the vote is open, and they haven't voted. */
export async function castMeetingVote(fd: FormData) {
  const { member } = await requireActiveMember();
  const id = str(fd, "pollId");
  const choice = Number(str(fd, "choice"));
  const p = await db.meetingPoll.findUnique({ where: { id }, select: { eventId: true, status: true, options: true } });
  if (!p) redirect("/members/events");
  const page = `/members/events/${p.eventId}/votes`;
  if (!(await canVoteInMeeting(p.eventId, member.id))) redirect(page);
  if (p.status !== "OPEN") redirect(`${page}?error=closed`);
  if (!Number.isInteger(choice) || choice < 0 || choice >= p.options.length) redirect(`${page}?error=choice`);
  try {
    await db.$transaction(async (tx) => {
      await tx.meetingPollVoter.create({ data: { pollId: id, memberId: member.id } });
      // Add one to the chosen count, only if nobody changed the counts meanwhile (retry if they did)
      // and the vote is still open.
      for (let attempt = 0; attempt < 20; attempt++) {
        const cur = await tx.meetingPoll.findUnique({ where: { id }, select: { counts: true, status: true } });
        if (!cur || cur.status !== "OPEN") throw new Error("closed");
        const next = cur.counts.map((c, i) => (i === choice ? c + 1 : c));
        const r = await tx.meetingPoll.updateMany({ where: { id, status: "OPEN", counts: { equals: cur.counts } }, data: { counts: next } });
        if (r.count === 1) return;
      }
      throw new Error("busy");
    });
  } catch (e) {
    const code = (e as { code?: string }).code;
    redirect(`${page}?error=${code === "P2002" ? "voted" : (e as Error).message === "busy" ? "busy" : "closed"}`);
  }
  redirect(`${page}?voted=1`);
}
