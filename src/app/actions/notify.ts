"use server";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { clearLimit, hit } from "@/lib/security";
import { str } from "@/lib/utils";
import { NOTIFY_AREA, isNotifyKind, notifyItem, sendNotification } from "@/lib/notify";
import { smsReady } from "@/lib/sms";

export type NotifyState = { ok?: boolean; error?: string; message?: string };

/** "Notify members" on an item's page. */
export async function notifyMembers(_: NotifyState, fd: FormData): Promise<NotifyState> {
  const kind = str(fd, "kind"), id = str(fd, "itemId");
  if (!isNotifyKind(kind)) return { error: "Nothing to send." };
  const user = await requireAccess(NOTIFY_AREA[kind], "/");
  const channels = { email: fd.get("email") === "on", sms: fd.get("sms") === "on" && (await smsReady()) };
  if (!channels.email && !channels.sms) return { error: "Tick how to send it first." };
  const item = await notifyItem(kind, id);
  if (!item) return { error: "That item no longer exists." };
  if (item.notYet) return { error: item.notYet };
  // Stops a double click, or two staff at once, from sending it twice.
  const lock = `notify:${kind}:${id}`;
  if (!(await hit(lock, 1, 120)).ok) return { error: "This was just sent. Wait two minutes before sending it again." };

  const r = await sendNotification(kind, id, item, channels, user);
  const sent = r.emailSent + r.smsSent > 0;
  if (!sent) await clearLimit(lock);
  await audit(user.id, sent ? "notify_members" : "notify_failed", "Notification", id, `${item.label} “${item.title}”: ${r.emailSent} emails, ${r.smsSent} SMS${r.smsFailed ? `, ${r.smsFailed} SMS failed` : ""}${r.emailError ? ` · ${r.emailError}` : ""}`);
  revalidatePath("/editorial", "layout");
  revalidatePath("/admin", "layout");
  const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  const parts = [r.emailSent && n(r.emailSent, "email", "emails"), r.smsSent && n(r.smsSent, "SMS", "SMS")].filter(Boolean).join(" and ");
  const problems = [r.emailError && `The emails couldn't ${r.emailSent ? "all " : ""}be sent (${r.emailError}).`, r.smsFailed && `${r.smsFailed} SMS failed; see Admin → SMS.`].filter(Boolean).join(" ");
  if (!sent) return { error: problems || "Nobody to notify: none of these members has an address or number to send to." };
  return problems ? { error: `Sent ${parts}. ${problems}` } : { ok: true, message: `Sent ${parts}.` };
}
