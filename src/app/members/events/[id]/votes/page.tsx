import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Lock, Vote } from "lucide-react";
import { db } from "@/lib/db";
import { requireActiveMember } from "@/lib/auth";
import { memberCanSeeEvent } from "@/lib/event-invites";
import { OUTCOME_LABEL, total } from "@/lib/meeting-polls";
import { castMeetingVote } from "@/app/actions/meeting-polls";
import { canVoteInMeeting } from "@/lib/meeting-voters";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge, Card, EmptyState, Notice, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Meeting votes" };

const ERRORS: Record<string, string> = {
  closed: "That vote has closed, so your vote wasn't counted.",
  voted: "You have already voted on that question.",
  choice: "Choose one of the options, then press Vote.",
  busy: "Many members voted at the same moment. Please press Vote again.",
};

/** Votes during a meeting, for members at it (joined online, or marked present by staff). Refreshes itself. */
export default async function MeetingVotes({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; voted?: string }> }) {
  const { member } = await requireActiveMember();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const e = await db.event.findUnique({ where: { id } });
  if (!e || !e.published || !(await memberCanSeeEvent(e, member))) notFound();
  const joined = await canVoteInMeeting(id, member.id);
  const back = <Link href="/members/events" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Events</Link>;
  if (!joined) {
    return (
      <div className="space-y-6">
        {back}
        <PageHeader title={`Votes: ${e.title}`} />
        <EmptyState icon={<Lock className="size-8" />} title="Only for members at the meeting" desc="Votes are open to members who joined online with the “Join meeting” button, and to members at the meeting in person once the General Secretary has added them to the attendance. If you are in the room, ask to be added, then reload this page." />
      </div>
    );
  }
  const polls = await db.meetingPoll.findMany({ where: { eventId: id }, include: { voters: { where: { memberId: member.id }, select: { id: true } } }, orderBy: { createdAt: "desc" } });
  const open = polls.filter((p) => p.status === "OPEN");
  return (
    <div className="mixed-script space-y-6">
      <AutoRefresh seconds={open.length ? 5 : 15} />
      {back}
      <PageHeader title={`Votes: ${e.title}`} desc="New votes appear here during the meeting by themselves. Your vote is secret: MHPU records that you voted, never what you chose." />
      {sp.error && ERRORS[sp.error] && <Notice tone="red">{ERRORS[sp.error]}</Notice>}
      {sp.voted && <Notice>Thank you, your vote is in.</Notice>}
      {polls.length === 0 && <EmptyState icon={<Vote className="size-8" />} title="No votes yet" desc="When a vote is opened at the meeting, it appears here." />}
      {polls.map((p) => {
        const voted = p.voters.length > 0;
        const n = total(p);
        return (
          <Card key={p.id} className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              {p.status === "OPEN" ? <Badge tone="coral">Voting open</Badge> : <Badge>Closed</Badge>}
              {voted && <Badge tone="green">You voted</Badge>}
              {p.outcome && <Badge tone={p.outcome === "PASSED" ? "green" : "amber"}>{OUTCOME_LABEL[p.outcome]}</Badge>}
            </div>
            {p.itemTitle && <p dir="auto" className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">Agenda: {p.itemTitle}</p>}
            <h2 dir="auto" className="mt-1 text-lg font-bold">{p.question}</h2>
            {p.status === "OPEN" && !voted && (
              <form action={castMeetingVote} className="mt-4 space-y-2">
                <input type="hidden" name="pollId" value={p.id} />
                {p.options.map((o, i) => (
                  <label key={i} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-4 py-3 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                    <input type="radio" name="choice" value={i} required className="size-4 accent-brand-700" />
                    <span dir="auto" className="font-semibold">{o}</span>
                  </label>
                ))}
                <SubmitButton className="mt-2" pendingText="Sending…" confirm="Send your vote? You can't change it afterwards."><Vote className="size-4" /> Vote</SubmitButton>
              </form>
            )}
            {p.status === "OPEN" && voted && <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 className="size-5" /> Your vote is in. Results show when the vote closes.</p>}
            {p.status === "CLOSED" && (
              <div className="mt-4 space-y-2">
                {p.options.map((o, i) => {
                  const c = p.counts[i] ?? 0;
                  const pct = n ? Math.round((c / n) * 100) : 0;
                  return (
                    <div key={i}>
                      <div className="mb-1 flex justify-between text-sm"><span dir="auto" className="font-semibold">{o}</span><span className="text-muted">{c} ({pct}%)</span></div>
                      <div className="h-2.5 rounded-full bg-sand-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} /></div>
                    </div>
                  );
                })}
                <p className="text-xs text-muted">{n} vote{n === 1 ? "" : "s"} cast</p>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
