import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleStop, Eye, FileDown } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { saveMinutesDraft, publishMinutes, unpublishMinutes, endMeetingNow } from "@/app/actions/minutes";
import { endedLabel, formatWhen, meetingState } from "@/lib/meetings";
import { invitedMembersWhere } from "@/lib/event-invites";
import { Card, Notice, PageHeader } from "@/components/ui";
import { MinutesEditor } from "@/components/editorial/minutes-editor";
import { MeetingPollsCard } from "@/components/editorial/meeting-polls-card";
import { EMPTY_MINUTES, readMinutes } from "@/lib/minutes";
import { presentMemberIds } from "@/lib/meeting-polls";
import { SubmitButton } from "@/components/submit-button";
import { NotifyPanel } from "@/components/notify-panel";

export const dynamic = "force-dynamic";

const SAVED: Record<string, string> = {
  draft: "Draft saved. Members can't see it until you publish.",
  published: "Minutes published. Members invited to this meeting can now read them.",
  unpublished: "Minutes hidden from members again (kept as a draft).",
};

export default async function EditMinutes({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string; ended?: string; voteSaved?: string; voteError?: string }> }) {
  await requireAccess("minutes", "/editorial/minutes");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const e = await db.event.findUnique({ where: { id }, include: { _count: { select: { attendances: true } } } });
  if (!e) notFound();
  const [invited, by, joins, members, polls] = await Promise.all([
    db.member.count({ where: await invitedMembersWhere(e) }),
    e.minutesById ? db.user.findUnique({ where: { id: e.minutesById }, select: { name: true } }) : null,
    db.eventAttendance.findMany({ where: { eventId: id }, select: { member: { select: { id: true, fullName: true, membershipNo: true } } }, orderBy: { joinedAt: "asc" } }),
    db.member.findMany({ where: { status: { not: "RESIGNED" } }, select: { id: true, fullName: true, membershipNo: true }, orderBy: { fullName: "asc" } }),
    db.meetingPoll.findMany({ where: { eventId: id }, include: { _count: { select: { voters: true } } }, orderBy: { createdAt: "asc" } }),
  ]);
  const person = (m: { id: string; fullName: string; membershipNo: string }) => ({ memberId: m.id, name: m.fullName, no: m.membershipNo });
  const joined = joins.map((j) => person(j.member));
  const joinedIds = new Set(joined.map((j) => j.memberId));
  const inPerson = presentMemberIds(e.minutesData).filter((x) => !joinedIds.has(x)).length; // marked present in the saved minutes
  // Saved minutes in sections; otherwise start from who joined online and the agenda (older plain-text minutes go into Other notes).
  const initial = readMinutes(e.minutesData) ?? {
    ...EMPTY_MINUTES,
    present: joined.map((p) => ({ ...p, online: true })),
    items: e.agenda.map((title) => ({ title, notes: "", added: false })),
    other: e.minutes ?? "",
  };
  // Agenda items a vote can belong to: the minutes' items, then any agenda items not in them yet.
  const itemTitles: string[] = [];
  for (const t of [...initial.items.map((i) => i.title), ...e.agenda]) if (t && !itemTitles.some((x) => x.toLowerCase() === t.toLowerCase())) itemTitles.push(t);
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

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm">
          <b>{e.minutesPublishedAt ? `Published ${formatWhen(e.minutesPublishedAt)}` : e.minutes ? "Draft: not visible to members" : "Not written yet"}</b>
          {e.minutesUpdatedAt && <span className="text-muted"> · last saved {formatWhen(e.minutesUpdatedAt)}{by ? ` by ${by.name}` : ""}</span>}
          <span className="block text-muted">{invited} member{invited === 1 ? "" : "s"} invited · {e._count.attendances} joined online</span>
        </p>
        {e.minutes
          ? <div className="flex flex-col items-end gap-1">
              <a href={`/print/minutes/${e.id}`} target="_blank" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold text-brand-700 hover:bg-sand-50"><FileDown className="size-4" /> Download PDF</a>
              <span className="text-xs text-muted">Shows the last saved version</span>
            </div>
          : <span className="text-xs text-muted">Save the minutes to download a PDF.</span>}
      </Card>

      <MeetingPollsCard eventId={e.id} polls={polls} items={itemTitles} joined={joins.length} inPerson={inPerson} saved={sp.voteSaved} error={sp.voteError} />

      <MinutesEditor eventId={e.id} initial={initial} polls={polls.filter((p) => p.status === "CLOSED")} agenda={e.agenda} joined={joined} published={!!e.minutesPublishedAt}
        people={members.map(person)} actions={{ draft: saveMinutesDraft, publish: publishMinutes, unpublish: unpublishMinutes }} />
      {e.minutesPublishedAt && <p className="flex items-center gap-1.5 text-sm text-muted"><Eye className="size-4" /> Members see these minutes under Events → Past meetings.</p>}
      <NotifyPanel kind="minutes" id={e.id} />
    </div>
  );
}
