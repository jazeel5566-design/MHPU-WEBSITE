import { CheckCircle2, CircleStop, Plus, Trash2, Vote } from "lucide-react";
import { closeMeetingPoll, createMeetingPoll, deleteMeetingPoll, setMeetingPollOutcome } from "@/app/actions/meeting-polls";
import { OUTCOME_LABEL, total } from "@/lib/meeting-polls";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge, Card, CardHeader, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

type Poll = { id: string; question: string; itemTitle: string | null; options: string[]; counts: number[]; status: string; outcome: string | null; _count: { voters: number } };

const SAVED: Record<string, string> = {
  opened: "Vote opened. Members at the meeting can vote now in their portal (Events → Vote now).",
  closed: "Vote closed. The results are below and in the minutes under the agenda item.",
  outcome: "Outcome recorded.",
  deleted: "Vote deleted.",
};

/** Staff: run votes during a meeting. Counts stay hidden until the vote is closed. */
export function MeetingPollsCard({ eventId, polls, items, joined, inPerson, saved, error }: { eventId: string; polls: Poll[]; items: string[]; joined: number; inPerson: number; saved?: string; error?: string }) {
  const voters = joined + inPerson;
  const open = polls.some((p) => p.status === "OPEN");
  return (
    <Card id="votes" className="mixed-script scroll-mt-24">
      {open && <AutoRefresh seconds={5} />}
      <CardHeader title={<span className="inline-flex items-center gap-2"><Vote className="size-5 text-brand-700" /> Votes</span>}
        desc={<>Members at the meeting can vote: {joined} joined online{inPerson ? `, ${inPerson} more in the saved attendance` : ""}. To let people in the room vote, add them under <b>1. Attendance</b> below and press <b>Save draft</b>; they vote on their phones in the portal. Each member votes once; MHPU records that they voted, never what they chose. Closed votes are added to the minutes under their agenda item.</>} />
      <div className="space-y-4 p-5">
        {error && <Notice tone="red">{error}</Notice>}
        {saved && SAVED[saved] && <Notice>{SAVED[saved]}</Notice>}

        {polls.map((p) => {
          const n = total(p);
          return (
            <div key={p.id} className="rounded-xl border border-line p-4">
              <div className="flex flex-wrap items-center gap-2">
                {p.status === "OPEN" ? <Badge tone="coral">Voting open</Badge> : <Badge>Closed</Badge>}
                {p.outcome && <Badge tone={p.outcome === "PASSED" ? "green" : "amber"}>{OUTCOME_LABEL[p.outcome]}</Badge>}
                <span className="text-xs text-muted">{p.itemTitle ? `Agenda item: ${p.itemTitle}` : "Not linked to an agenda item"}</span>
              </div>
              <p dir="auto" className="mt-2 font-semibold">{p.question}</p>
              {p.status === "OPEN" ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm"><b className="text-lg">{p._count.voters}</b> of {voters} voted <span className="text-muted">· choices: {p.options.join(" / ")} · results show when you close the vote</span></p>
                  <form action={closeMeetingPoll}><input type="hidden" name="id" value={p.id} />
                    <SubmitButton size="sm" confirm="Close this vote? Members can't vote after this."><CircleStop className="size-4" /> Close vote &amp; show results</SubmitButton></form>
                </div>
              ) : (
                <>
                  <ul className="mt-3 space-y-2">
                    {p.options.map((o, i) => {
                      const c = p.counts[i] ?? 0;
                      const pct = n ? Math.round((c / n) * 100) : 0;
                      return (
                        <li key={i}>
                          <div className="mb-1 flex justify-between text-sm"><span dir="auto" className="font-semibold">{o}</span><span className="text-muted">{c} ({pct}%)</span></div>
                          <div className="h-2 rounded-full bg-sand-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} /></div>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-2 text-xs text-muted">{n} vote{n === 1 ? "" : "s"} cast</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">Outcome:</span>
                    {(["PASSED", "NOT_PASSED"] as const).map((o) => (
                      <form key={o} action={setMeetingPollOutcome}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="outcome" value={p.outcome === o ? "" : o} />
                        <SubmitButton size="sm" variant={p.outcome === o ? "primary" : "outline"}>{p.outcome === o && <CheckCircle2 className="size-4" />} {OUTCOME_LABEL[o]}</SubmitButton></form>
                    ))}
                    <span className="text-xs text-muted">{p.outcome ? "Click again to clear." : "Optional. Shown in the minutes."}</span>
                  </div>
                </>
              )}
              <form action={deleteMeetingPoll} className="mt-3"><input type="hidden" name="id" value={p.id} />
                <SubmitButton size="sm" variant="ghost" className="text-red-600" confirm={`Delete this vote${n || p._count.voters ? " and its results" : ""}? This can't be undone.`}><Trash2 className="size-4" /> Delete</SubmitButton></form>
            </div>
          );
        })}

        <details className="rounded-xl border border-dashed border-line p-4" open={polls.length === 0}>
          <summary className="cursor-pointer font-semibold text-brand-700"><Plus className="inline size-4" /> New vote</summary>
          <form action={createMeetingPoll} className="mt-3 space-y-3">
            <input type="hidden" name="eventId" value={eventId} />
            <Field label="Question" required><Input name="question" required minLength={3} maxLength={500} dir="auto" placeholder="e.g. Do members approve the 2027 budget?" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Agenda item" hint="The result is added to this item in the minutes.">
                <Select name="itemTitle" defaultValue="">
                  <option value="">Not linked to an item</option>
                  {items.map((t, i) => <option key={i} value={t}>{i + 1}. {t.slice(0, 60)}</option>)}
                </Select>
              </Field>
              <Field label="Choices, one per line" hint="Leave empty for For / Against / Abstain. 2 to 8 choices.">
                <Textarea name="choices" rows={3} dir="auto" placeholder={"For\nAgainst\nAbstain"} />
              </Field>
            </div>
            <SubmitButton confirm="Open this vote now? Members at the meeting can vote straight away."><Vote className="size-4" /> Open vote</SubmitButton>
          </form>
        </details>
      </div>
    </Card>
  );
}
