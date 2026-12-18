"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireActiveMember } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { optStr, str } from "@/lib/utils";
import { CONTACT_RESULTS, EDIT_HOURS, MAX_REMARKS, canStillEdit, isDay, todayMv, validResults } from "@/lib/contact-notes";

export type NoteState = { ok?: boolean; error?: string };

const NOT_YOURS = "This member isn't on your list any more. Reload the page.";

/** The signed-in organiser, only if the member is assigned to them right now. */
async function organiserOf(memberId: string) {
  const { user, member } = await requireActiveMember();
  if (!member.isOrganiser || !memberId) return null;
  const m = await db.member.findFirst({ where: { id: memberId, organiserId: member.id }, select: { id: true } });
  return m ? { user, organiser: member } : null;
}

/** Their own entry, still within the correction time, for a member they still look after. */
async function ownNote(id: string): Promise<{ error: string } | { error?: undefined; note: { id: string; memberId: string; followUpOn: string | null }; userId: string }> {
  const note = id ? await db.contactNote.findUnique({ where: { id } }) : null;
  const who = note && (await organiserOf(note.memberId));
  if (!note || !who || note.authorId !== who.organiser.id) return { error: "That note isn't yours to change. Reload the page." };
  if (!canStillEdit(note.createdAt)) return { error: `Notes can only be changed for ${EDIT_HOURS} hours. Add a new note instead.` };
  return { note, userId: who.user.id };
}

/** Add an entry (memberId), or correct one (id). */
export async function saveContactNote(fd: FormData): Promise<NoteState> {
  const id = str(fd, "id");
  const picked = fd.getAll("result").map(String);
  const result = CONTACT_RESULTS.filter((r) => picked.includes(r.key)).map((r) => r.key).join(",");
  const remarks = optStr(fd, "remarks");
  const followUpOn = optStr(fd, "followUpOn");
  const own = id ? await ownNote(id) : null;
  if (own?.error !== undefined) return { error: own.error };
  const memberId = own ? own.note.memberId : str(fd, "memberId");
  const who = await organiserOf(memberId);
  if (!who) return { error: NOT_YOURS };

  if (!picked.length) return { error: "Choose what happened. You can pick more than one." };
  if (!validResults(picked)) return { error: "Those choices don't go together. “No answer” can't be combined with “Reached” or “Will pay”." };
  if (remarks && remarks.length > MAX_REMARKS) return { error: `Keep the remarks under ${MAX_REMARKS} characters.` };
  if (followUpOn && followUpOn !== own?.note.followUpOn) {
    if (!isDay(followUpOn)) return { error: "That follow-up date isn't valid." };
    if (followUpOn < todayMv()) return { error: "The follow-up date is in the past." };
    if (followUpOn > todayMv(new Date(Date.now() + 366 * 864e5))) return { error: "Choose a follow-up date within a year." };
  }

  const data = { result, remarks, followUpOn };
  const saved = own
    ? await db.contactNote.update({ where: { id: own.note.id }, data: { ...data, editedAt: new Date() } })
    : await db.contactNote.create({ data: { ...data, memberId, authorId: who.organiser.id, authorName: who.organiser.fullName } });
  // The remarks themselves stay out of the audit log.
  await audit(who.user.id, own ? "contact_note_edit" : "contact_note_add", "Member", memberId, `${saved.id}: ${result}`);
  revalidatePath("/members/organiser");
  return { ok: true };
}

export async function deleteContactNote(fd: FormData): Promise<NoteState> {
  const own = await ownNote(str(fd, "id"));
  if (own.error !== undefined) return { error: own.error };
  await db.contactNote.delete({ where: { id: own.note.id } });
  await audit(own.userId, "contact_note_delete", "Member", own.note.memberId, own.note.id);
  revalidatePath("/members/organiser");
  return { ok: true };
}
