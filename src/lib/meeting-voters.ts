import "server-only";
import { db } from "@/lib/db";
import { presentMemberIds } from "@/lib/meeting-polls";

/*
 * Who may vote in a meeting: members who joined online through the website (Join button),
 * and members marked present in the saved minutes (in-person attendees added by staff).
 */

export async function meetingVoterIds(eventId: string): Promise<Set<string>> {
  const [joins, e] = await Promise.all([
    db.eventAttendance.findMany({ where: { eventId }, select: { memberId: true } }),
    db.event.findUnique({ where: { id: eventId }, select: { minutesData: true } }),
  ]);
  return new Set([...joins.map((j) => j.memberId), ...presentMemberIds(e?.minutesData)]);
}

export async function canVoteInMeeting(eventId: string, memberId: string) {
  return (await meetingVoterIds(eventId)).has(memberId);
}
