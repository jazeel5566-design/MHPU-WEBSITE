import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleStop, Eye, EyeOff, Save, Send } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { saveMinutesDraft, publishMinutes, unpublishMinutes, endMeetingNow } from "@/app/actions/minutes";
import { endedLabel, formatWhen, meetingState } from "@/lib/meetings";
import { invitedMembersWhere } from "@/lib/event-invites";
import { Card, CardHeader, Notice, PageHeader, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export const dynamic = "force-dynamic";

const SAVED: Record<string, string> = {
  draft: "Draft saved. Members can't see it until you publish.",
  published: "Minutes published. Members invited to this meeting can now read them.",
  unpublished: "Minutes hidden from members again (kept as a draft).",
};

export default async function EditMinutes({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string; ended?: string }> }) {
  await requireAccess("minutes", "/editorial/minutes");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const e = await db.event.findUnique({ where: { id }, include: { _count: { select: { attendances: true } } } });
  if (!e) notFound();
  const [invited, by] = await Promise.all([
    db.member.count({ where: await invitedMembersWhere(e) }),
    e.minutesById ? db.user.findUnique({ where: { id: e.minutesById }, select: { name: true } }) : null,
  ]);
  const now = new Date();
  const ended = endedLabel(e, now);
  const live = meetingState(e, now) === "LIVE" && !ended;
  return (
    <div className="space-y-6">
      <Link href="/editorial/minutes" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Meeting minutes</Link>
      <PageHeader title={`Minutes: ${e.title}`} desc={`${ended ?? (e.startsAt > now ? `Starts ${formatWhen(e.startsAt)}` : `Started ${formatWhen(e.startsAt)}, still open`)} · ${e.location}`} />
      {sp.error && <Notice tone="red">{sp.error}</Notice>}
      {sp.saved && SAVED[sp.saved] && <Notice>{SAVED[sp.saved]}</Notice>}
      {sp.ended && <Notice>Meeting marked as ended{e.endsAt ? ` at ${formatWhen(e.endsAt)}` : ""}. The join button is closed.</Notice>}

      {live && (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm">The meeting is open. When it finishes, record the end time so members see when it ended.</p>
          <form action={endMeetingNow}><input type="hidden" name="id" value={e.id} />
            <SubmitButton size="sm" variant="outline" confirm="Mark this meeting as ended now? The join button will close."><CircleStop className="size-4" /> End meeting now</SubmitButton></form>
        </Card>
      )}

      <Card>
        <CardHeader title="Minutes"
          desc={`${e.minutesPublishedAt ? `Published ${formatWhen(e.minutesPublishedAt)}` : e.minutes ? "Draft: not visible to members" : "Not written yet"}${e.minutesUpdatedAt ? ` · last saved ${formatWhen(e.minutesUpdatedAt)}${by ? ` by ${by.name}` : ""}` : ""}`}
          action={<span className="text-sm text-muted">{invited} member{invited === 1 ? "" : "s"} invited · {e._count.attendances} joined online</span>} />
        <form action={saveMinutesDraft} className="space-y-4 p-5">
          <input type="hidden" name="id" value={e.id} />
          <Textarea name="minutes" dir="auto" defaultValue={e.minutes ?? ""} rows={18} maxLength={50000}
            placeholder={"Present: …\nApologies: …\n\n1. Opening\n2. Matters arising\n3. Decisions\n4. Next meeting"} className="font-[inherit] leading-relaxed" />
          <p className="text-xs text-muted">Plain text. Line breaks are kept. You can write in Dhivehi or English.</p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton formAction={saveMinutesDraft} variant="outline"><Save className="size-4" /> Save draft</SubmitButton>
            <SubmitButton formAction={publishMinutes}><Send className="size-4" /> {e.minutesPublishedAt ? "Save & keep published" : "Publish to invited members"}</SubmitButton>
            {e.minutesPublishedAt && <SubmitButton formAction={unpublishMinutes} variant="ghost" confirm="Hide these minutes from members?"><EyeOff className="size-4" /> Unpublish</SubmitButton>}
          </div>
        </form>
      </Card>
      {e.minutesPublishedAt && <p className="flex items-center gap-1.5 text-sm text-muted"><Eye className="size-4" /> Members see these minutes under Events → Past meetings.</p>}
    </div>
  );
}
