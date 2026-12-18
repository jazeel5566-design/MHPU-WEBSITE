import { db } from "@/lib/db";
import { EMAILS_A_DAY, type NotifyKind, emailsToday, notifyCounts, notifyItem } from "@/lib/notify";
import { smsReady } from "@/lib/sms";
import { cn, formatDateTime } from "@/lib/utils";
import { Card, CardHeader, Notice } from "@/components/ui";
import { NotifyForm } from "@/components/notify-form";

/** "Notify members" for one item: who can see it, how to send, and what was sent before. The page checks access. */
export async function NotifyPanel({ kind, id, className }: { kind: NotifyKind; id: string; className?: string }) {
  const item = await notifyItem(kind, id);
  if (!item) return null;
  if (item.notYet) return <Card id="notify" className={cn("scroll-mt-24", className)}><CardHeader title="Notify members" desc={item.notYet} /></Card>;
  const [c, sms, history, today] = await Promise.all([
    notifyCounts(item), smsReady(), emailsToday(),
    db.notification.findMany({ where: { kind, itemId: id }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]).then(([a, b, t, h]) => [a, b, h, t] as const);
  return (
    <Card id="notify" className={cn("scroll-mt-24", className)}>
      <CardHeader title="Notify members" desc={`Goes to ${c.members} ${item.who}.${c.noEmail ? ` ${c.noEmail} of them ${c.noEmail === 1 ? "has" : "have"} no email address.` : ""}`} />
      <div className="space-y-3 p-5">
        {today + c.emails > EMAILS_A_DAY && <Notice tone="amber">The email service allows about {EMAILS_A_DAY} emails a day. {today ? `${today} notification emails have gone out today, so` : "With this many members,"} some of these may not be sent today.</Notice>}
        <NotifyForm kind={kind} id={id} emails={c.emails} phones={c.phones} sms={sms} again={history.length > 0} />
        {history.length > 0 && (
          <ul className="space-y-0.5 text-xs text-muted">
            {history.map((h) => <li key={h.id}>Sent {formatDateTime(h.createdAt)} by {h.sentByName}: {[h.emailSent && `${h.emailSent} email${h.emailSent === 1 ? "" : "s"}`, h.smsSent && `${h.smsSent} SMS`].filter(Boolean).join(", ")}</li>)}
          </ul>
        )}
      </div>
    </Card>
  );
}
