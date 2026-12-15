"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/utils";
import { MinutesSchema, cleanMinutes, hasContent, minutesText } from "@/lib/minutes";

/*
 * Meeting minutes (General Secretary, or anyone given "Meeting minutes" in Staff & roles).
 * Published minutes are shown to every member invited to the meeting, whether or not they joined.
 */

const MAX = 200_000; // plain-text copy

/* One action per button (the pressed button's name/value isn't reliably sent with the form). */
export async function saveMinutesDraft(fd: FormData) { await saveMinutes(fd, "draft"); }
export async function publishMinutes(fd: FormData) { await saveMinutes(fd, "publish"); }
export async function unpublishMinutes(fd: FormData) { await saveMinutes(fd, "unpublish"); }

async function saveMinutes(fd: FormData, intent: "draft" | "publish" | "unpublish") {
  const user = await requireAccess("minutes", "/editorial/minutes");
  const id = str(fd, "id");
  const e = await db.event.findUnique({ where: { id }, select: { id: true, title: true, minutesPublishedAt: true } });
  if (!e) redirect("/editorial/minutes");
  const back = (q: string) => redirect(`/editorial/minutes/${id}?${q}`);
  let parsed: unknown;
  try { parsed = JSON.parse(String(fd.get("data") ?? "")); } catch { parsed = null; }
  const r = MinutesSchema.safeParse(parsed);
  if (!r.success) back("error=" + encodeURIComponent("The minutes couldn't be read (a section may be too long). Nothing was saved."));
  const m = cleanMinutes(r.data!);
  const text = minutesText(m).slice(0, MAX);
  if (intent === "publish" && !hasContent(m)) back("error=" + encodeURIComponent("Write the minutes before publishing them: add notes to an agenda item, a decision or other notes."));
  const now = new Date();
  await db.event.update({
    where: { id },
    data: {
      minutes: text, minutesData: m, minutesUpdatedAt: now, minutesById: user.id,
      minutesPublishedAt: intent === "publish" ? (e.minutesPublishedAt ?? now) : intent === "unpublish" ? null : e.minutesPublishedAt,
    },
  });
  await audit(user.id, intent === "publish" ? "minutes_publish" : intent === "unpublish" ? "minutes_unpublish" : "minutes_save", "Event", id, e.title);
  revalidatePath("/members/events");
  back("saved=" + (intent === "publish" ? "published" : intent === "unpublish" ? "unpublished" : "draft"));
}

/** Record that a meeting has finished now (closes the join button; members see when it ended). */
export async function endMeetingNow(fd: FormData) {
  const user = await requireAccess(["publish", "minutes"], "/editorial");
  const id = str(fd, "id");
  const back = str(fd, "back") || `/editorial/minutes/${id}`;
  const e = await db.event.findUnique({ where: { id }, select: { title: true, startsAt: true } });
  if (!e) redirect("/editorial");
  const now = new Date();
  if (e.startsAt > now) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent("This meeting hasn't started yet.")}`);
  await db.event.update({ where: { id }, data: { endsAt: now } });
  await audit(user.id, "meeting_end", "Event", id, e.title);
  revalidatePath("/members/events");
  redirect(`${back}${back.includes("?") ? "&" : "?"}ended=1`);
}
