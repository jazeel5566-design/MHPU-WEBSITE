import Link from "next/link";
import { db } from "@/lib/db";
import { requireActiveMember } from "@/lib/auth";
import { toggleRsvp } from "@/app/actions/member";
import { EventCard } from "@/components/public/cards";
import { PageHeader, EmptyState } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { endedLabel, meetingState, meetingWindow } from "@/lib/meetings";
import { CheckCircle2, Clock, NotebookText, Video, Vote } from "lucide-react";
import { eventsVisibleTo } from "@/lib/event-invites";
import { presentMemberIds } from "@/lib/meeting-polls";
import { Notice } from "@/components/ui";
import { AgendaList } from "@/components/members/agenda-list";

export const metadata = { title: "Events" };

/** Past meetings stay listed for a year (with their minutes). */
const PAST_DAYS = 365;

export default async function MemberEvents({ searchParams }: { searchParams: Promise<{ meeting?: string; tab?: string }> }) {
  const { member } = await requireActiveMember();
  const sp = await searchParams;
  const past = sp.tab === "past";
  const now = new Date();
  const visible = await eventsVisibleTo(member);
  const all = await db.event.findMany({
    where: { published: true, startsAt: past ? { gte: new Date(now.getTime() - PAST_DAYS * 864e5), lte: now } : { gte: new Date(now.getTime() - 864e5) }, ...visible },
    include: { _count: { select: { rsvps: true, polls: true } }, polls: { where: { status: "OPEN" }, select: { id: true } }, rsvps: { where: { memberId: member.id }, select: { id: true } }, attendances: { where: { memberId: member.id }, select: { id: true } } },
    orderBy: { startsAt: past ? "desc" : "asc" },
  });
  // Upcoming = not over yet; Past = over (ended, or its join window closed).
  const events = all.filter((e) => (endedLabel(e, now) ? past : !past));
  // At the meeting: joined online, or marked present in the minutes (in person).
  const atMeeting = (e: (typeof all)[number]) => e.attendances.length > 0 || presentMemberIds(e.minutesData).includes(member.id);
  const tab = (on: boolean) => `rounded-full px-4 py-1.5 text-sm font-semibold ${on ? "bg-brand-700 text-white" : "text-ink hover:bg-sand-100"}`;
  return (
    <div>
      <PageHeader title="Events" desc="RSVP to branch meetings and events. Online meetings can be joined from here. Minutes of past meetings are under Past meetings." />
      <div className="mb-5 inline-flex gap-1 rounded-full border border-line bg-white p-1">
        <Link href="/members/events" className={tab(!past)}>Upcoming</Link>
        <Link href="/members/events?tab=past" className={tab(past)}>Past meetings &amp; minutes</Link>
      </div>
      {sp.meeting === "closed" && <div className="mb-4"><Notice tone="amber">That meeting isn&apos;t open to join right now. Joining opens 15 minutes before the start.</Notice></div>}
      {events.length === 0 ? <EmptyState title={past ? "No past meetings yet" : "No upcoming events"} /> : (
        <div className="space-y-3">
          {events.map((e) => {
            if (past) {
              return (
                <EventCard key={e.id} e={e} action={
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1.5 text-xs font-semibold text-muted"><Clock className="size-3.5" /> {endedLabel(e, now)}</span>
                    {e.attendances.length > 0 && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="size-3.5" /> You joined</span>}
                    {atMeeting(e) && e._count.polls > 0 && <Link href={`/members/events/${e.id}/votes`} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-semibold text-brand-700 hover:bg-sand-50"><Vote className="size-4" /> Votes</Link>}
                    {e.minutesPublishedAt
                      ? <Link href={`/members/events/${e.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand-700 px-3 text-sm font-semibold text-white hover:bg-brand-800"><NotebookText className="size-4" /> Read minutes</Link>
                      : <span className="text-xs text-muted">Minutes not published yet</span>}
                  </div>
                } />
              );
            }
            const going = e.rsvps.length > 0;
            const full = !!e.capacity && e._count.rsvps >= e.capacity && !going;
            const state = meetingState(e, now);
            return (
              <EventCard key={e.id} e={e} rsvpCount={e._count.rsvps} action={<>
                {e.agenda.length > 0 && <div className="mb-3"><AgendaList items={e.agenda} /></div>}
                <div className="flex flex-wrap items-center gap-2">
                {e.meetingUrl && (state === "LIVE"
                  ? <a href={`/api/meetings/${e.id}/join`} target="_blank" rel="noopener" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700"><Video className="size-4" /> Join meeting now</a>
                  : state === "SOON"
                    ? <span className="inline-flex items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1.5 text-xs font-semibold text-muted"><Video className="size-3.5" /> Online · join opens {meetingWindow(e).opens.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                    : null)}
                {atMeeting(e) && (e.polls.length > 0 || state === "LIVE") && (
                  <Link href={`/members/events/${e.id}/votes`} className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${e.polls.length ? "bg-coral-600 text-white hover:bg-coral-700" : "border border-line text-brand-700 hover:bg-sand-50"}`}>
                    <Vote className="size-4" /> {e.polls.length ? `Vote now (${e.polls.length} open)` : "Meeting votes"}
                  </Link>
                )}
                <form action={toggleRsvp}>
                  <input type="hidden" name="eventId" value={e.id} />
                  {full ? <span className="text-sm font-semibold text-muted">Fully booked</span> :
                    <SubmitButton size="sm" variant={going ? "outline" : "primary"} pendingText="…">{going ? "✓ Going — cancel RSVP" : "RSVP"}</SubmitButton>}
                </form>
                </div>
              </>} />
            );
          })}
        </div>
      )}
    </div>
  );
}
