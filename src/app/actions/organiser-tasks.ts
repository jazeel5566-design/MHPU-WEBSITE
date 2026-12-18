"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAccess, requireActiveMember } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formatDay, isDay, todayMv } from "@/lib/contact-notes";
import { deliver } from "@/lib/notify";
import { siteUrl } from "@/lib/security";
import { smsReady } from "@/lib/sms";
import { optStr, str } from "@/lib/utils";

export type TaskState = { ok?: boolean; error?: string; message?: string };
const PAGE = "/admin/members/organisers/work";
const refresh = () => { revalidatePath(PAGE); revalidatePath("/members", "layout"); };

/** Give one task to one or more organisers (each gets their own copy to finish). */
export async function addTask(_: TaskState, fd: FormData): Promise<TaskState> {
  const user = await requireAccess("membersEdit", PAGE);
  const title = str(fd, "title"), details = optStr(fd, "details"), dueOn = optStr(fd, "dueOn");
  const picked = [...new Set(fd.getAll("organiserIds").map(String).filter(Boolean))];
  if (title.length < 3) return { error: "Write what needs to be done (3+ characters)." };
  if (title.length > 150) return { error: "Keep the task under 150 characters and put the rest in Details." };
  if (details && details.length > 2000) return { error: "Keep the details under 2,000 characters." };
  if (dueOn && !isDay(dueOn)) return { error: "That date isn't valid." };
  if (dueOn && dueOn < todayMv()) return { error: "The date is in the past." };
  const organisers = await db.member.findMany({ where: { id: { in: picked }, isOrganiser: true }, select: { id: true, fullName: true } });
  if (!organisers.length) return { error: "Tick at least one organiser." };
  await db.organiserTask.createMany({ data: organisers.map((o) => ({ organiserId: o.id, title, details, dueOn, createdByName: user.name })) });
  await audit(user.id, "organiser_task_add", "OrganiserTask", undefined, `${title} → ${organisers.map((o) => o.fullName).join(", ")}`);

  const channels = { email: fd.get("email") === "on", sms: fd.get("sms") === "on" && (await smsReady()) };
  let told = "";
  if (channels.email || channels.sms) {
    const url = `${await siteUrl()}/members/organiser`;
    const r = await deliver({
      where: { id: { in: organisers.map((o) => o.id) } }, channels, tag: "organiser-task", sentById: user.id,
      subject: `New task: ${title}`,
      paragraphs: [`You have a new task as an MHPU organiser: **${title}**`, ...(details ? [details] : []), ...(dueOn ? [`**Please finish by:** ${formatDay(dueOn)}`] : []), `See your tasks and mark them as done here: ${url}`],
      sms: `MHPU: new organiser task: ${title.slice(0, 90)}${dueOn ? `, by ${formatDay(dueOn)}` : ""}. ${url}`,
    });
    const parts = [r.emailSent && `${r.emailSent} emailed`, r.smsSent && `${r.smsSent} SMS sent`].filter(Boolean).join(", ");
    told = r.emailError ? ` The email couldn't be sent (${r.emailError}); they will still see it under My members.` : parts ? ` ${parts}.` : " Nobody could be emailed: no email address on their record.";
  }
  refresh();
  return { ok: true, message: `Task given to ${organisers.length} organiser${organisers.length === 1 ? "" : "s"}.${told}` };
}

export async function deleteTask(fd: FormData) {
  const user = await requireAccess("membersEdit", PAGE);
  const t = await db.organiserTask.findUnique({ where: { id: str(fd, "id") }, include: { organiser: { select: { fullName: true } } } });
  if (!t) return refresh();
  await db.organiserTask.delete({ where: { id: t.id } });
  await audit(user.id, "organiser_task_delete", "OrganiserTask", t.id, `${t.title} (${t.organiser.fullName})`);
  refresh();
}

/** The organiser finishes their own task (with an optional note), or opens it again. */
export async function setTaskDone(_: TaskState, fd: FormData): Promise<TaskState> {
  const { user, member } = await requireActiveMember();
  const done = str(fd, "done") === "1", doneNote = optStr(fd, "doneNote");
  if (doneNote && doneNote.length > 1000) return { error: "Keep the note under 1,000 characters." };
  const r = member.isOrganiser ? await db.organiserTask.updateMany({ where: { id: str(fd, "id"), organiserId: member.id }, data: done ? { doneAt: new Date(), doneNote } : { doneAt: null, doneNote: null } }) : { count: 0 };
  if (!r.count) return { error: "That task isn't on your list any more. Reload the page." };
  await audit(user.id, done ? "organiser_task_done" : "organiser_task_reopen", "OrganiserTask", str(fd, "id"));
  refresh();
  return { ok: true };
}
