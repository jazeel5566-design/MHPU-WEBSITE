import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Clock, MapPin, NotebookText } from "lucide-react";
import { db } from "@/lib/db";
import { requireActiveMember } from "@/lib/auth";
import { memberCanSeeEvent } from "@/lib/event-invites";
import { endedLabel, formatWhen } from "@/lib/meetings";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { MinutesView } from "@/components/minutes-view";
import { readMinutes } from "@/lib/minutes";
import { AgendaList } from "@/components/members/agenda-list";

export const metadata = { title: "Meeting minutes" };

/** A past meeting and its minutes, for members invited to it (whether or not they joined). */
export default async function MemberMeeting({ params }: { params: Promise<{ id: string }> }) {
  const { member } = await requireActiveMember();
  const { id } = await params;
  const e = await db.event.findUnique({ where: { id } });
  if (!e || !e.published || !(await memberCanSeeEvent(e, member))) notFound();
  const ended = endedLabel(e);
  const sections = readMinutes(e.minutesData);
  const polls = await db.meetingPoll.findMany({ where: { eventId: id, status: "CLOSED" }, orderBy: { createdAt: "asc" } });
  return (
    <div className="space-y-6">
      <Link href="/members/events?tab=past" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Past meetings</Link>
      <PageHeader title={e.title} />
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" /> {formatWhen(e.startsAt)}</span>
        {ended && <span className="inline-flex items-center gap-1.5"><Clock className="size-4" /> {ended}</span>}
        <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" /> {e.location}</span>
      </div>
      {!(e.minutesPublishedAt && sections) && <AgendaList items={e.agenda} />}
      <Card>
        <CardHeader title="Minutes" desc={e.minutesPublishedAt ? `Published ${formatWhen(e.minutesPublishedAt)}` : undefined} />
        {e.minutesPublishedAt && sections
          ? <div className="px-5 pb-6"><MinutesView m={sections} polls={polls} /></div>
          : e.minutesPublishedAt && e.minutes
          ? <div dir="auto" className="whitespace-pre-wrap break-words px-5 pb-6 text-[15px] leading-relaxed text-ink">{e.minutes}</div>
          : <div className="p-5"><EmptyState icon={<NotebookText className="size-8" />} title="Minutes not published yet" desc="The General Secretary will publish them here after the meeting." /></div>}
      </Card>
    </div>
  );
}
