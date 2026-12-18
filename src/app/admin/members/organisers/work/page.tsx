import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/access";
import { followUpDue, formatDay, todayMv } from "@/lib/contact-notes";
import { FIRST_MONTH, addMonths, cleanMonth, monthLabel, monthStart, summarise, thisMonth } from "@/lib/organiser-work";
import { smsReady } from "@/lib/sms";
import { cn, formatDate } from "@/lib/utils";
import { deleteTask } from "@/app/actions/organiser-tasks";
import { Badge, Card, CardHeader, PageHeader, Table, Td, Th } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { TaskForm } from "@/components/admin/task-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Organisers' work" };
const PAGE = "/admin/members/organisers/work";
const MONTHS = 6;

/** For the office: how many members each organiser reached or tried each month, and the tasks given to them. */
export default async function OrganisersWork({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireAccess("members", PAGE);
  const edit = can(user, "membersEdit");
  const now = new Date(), today = todayMv(now), current = thisMonth(now);
  const month = cleanMonth((await searchParams).month, now);
  const months = Array.from({ length: MONTHS }, (_, i) => addMonths(month, i - MONTHS + 1)).filter((m) => m >= FIRST_MONTH);

  const [organisers, notes, tasks, sms] = await Promise.all([
    db.member.findMany({ where: { isOrganiser: true }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, organisedMembers: { select: { id: true, contactNotes: { orderBy: { createdAt: "desc" }, take: 1, select: { followUpOn: true, createdAt: true } } } } } }),
    db.contactNote.findMany({ where: { createdAt: { gte: monthStart(months[0]), lt: monthStart(addMonths(month, 1)) } }, select: { memberId: true, authorId: true, authorName: true, result: true, createdAt: true } }),
    db.organiserTask.findMany({ include: { organiser: { select: { fullName: true, isOrganiser: true } } }, orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], where: { OR: [{ doneAt: null }, { doneAt: { gte: new Date(now.getTime() - 90 * 864e5) } }] } }),
    smsReady(),
  ]);
  const inMonth = (m: string) => { const a = monthStart(m), b = monthStart(addMonths(m, 1)); return (n: { createdAt: Date }) => n.createdAt >= a && n.createdAt < b; };
  const selected = notes.filter(inMonth(month));

  // Everyone who is an organiser now, and anyone who wrote notes in these months but no longer is one.
  const people = [
    ...organisers.map((o) => ({ key: o.id, name: o.fullName, former: false, members: o.organisedMembers })),
    ...[...new Map(notes.filter((n) => !organisers.some((o) => o.id === n.authorId)).map((n) => [n.authorId ?? n.authorName, n.authorName])).entries()].map(([key, name]) => ({ key, name, former: true, members: [] as (typeof organisers)[number]["organisedMembers"] })),
  ];
  const mine = (key: string) => (n: { authorId: string | null; authorName: string }) => (n.authorId ?? n.authorName) === key;
  const touched = new Set(selected.map((n) => n.memberId));
  const rows = people.map((p) => ({
    ...p, ...summarise(selected.filter(mine(p.key))),
    left: p.members.filter((m) => !touched.has(m.id)).length,
    due: p.members.filter((m) => followUpDue(m.contactNotes[0], today)).length,
    open: tasks.filter((t) => t.organiserId === p.key && !t.doneAt).length,
  }));
  const total = summarise(selected);
  const isNow = month === current;
  const open = tasks.filter((t) => !t.doneAt), done = tasks.filter((t) => t.doneAt).sort((a, b) => +b.doneAt! - +a.doneAt!);
  const nav = "inline-flex size-9 items-center justify-center rounded-full border border-line bg-white hover:border-brand-400";

  return (
    <div className="space-y-6">
      <Link href="/admin/members/organisers" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Organisers</Link>
      <PageHeader title="Organisers' work" desc="How many members each organiser reached or tried to reach, from the notes they write, and the tasks you give them." />

      <Card>
        <CardHeader title={monthLabel(month)} desc={`${total.reached} member${total.reached === 1 ? "" : "s"} reached and ${total.tried} more tried, in ${total.notes} note${total.notes === 1 ? "" : "s"}.`}
          action={<div className="flex gap-2">
            {month > FIRST_MONTH ? <Link href={`${PAGE}?month=${addMonths(month, -1)}`} className={nav} aria-label="Earlier month"><ChevronLeft className="size-4" /></Link> : null}
            {!isNow ? <Link href={`${PAGE}?month=${addMonths(month, 1)}`} className={nav} aria-label="Later month"><ChevronRight className="size-4" /></Link> : null}
          </div>} />
        <Table>
          <thead><tr><Th>Organiser</Th><Th>Reached</Th><Th>Tried, not reached</Th>{isNow && <Th>Not contacted this month</Th>}<Th>Will pay</Th><Th>Needs help</Th><Th>Wrong number</Th><Th>Notes</Th>{isNow && <><Th>Follow-ups due</Th><Th>Open tasks</Th></>}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <Td>{r.former ? <span className="font-semibold">{r.name}</span> : <Link href={`/admin/members/organisers#o-${r.key}`} className="font-semibold hover:text-brand-700">{r.name}</Link>}<span className="block whitespace-nowrap text-xs text-muted">{r.former ? "No longer an organiser" : `${r.members.length} members now`}</span></Td>
                <Td className="font-bold text-emerald-700">{r.reached}</Td><Td>{r.tried}</Td>
                {isNow && <Td className={cn(r.left > 0 && "font-semibold text-amber-700")}>{r.former ? "—" : r.left}</Td>}
                <Td>{r.willPay}</Td><Td>{r.needsHelp}</Td><Td>{r.wrongNumber}</Td><Td>{r.notes}</Td>
                {isNow && <><Td className={cn(r.due > 0 && "font-semibold text-red-700")}>{r.due}</Td><Td>{r.open}</Td></>}
              </tr>
            ))}
            {rows.length === 0 && <tr><Td>No organisers yet.</Td></tr>}
          </tbody>
        </Table>
        <p className="border-t border-line px-5 py-3 text-xs text-muted">Each member counts once a month. <b>Reached</b> means a note says Reached, Will pay or Needs help. <b>Tried</b> means only No answer, Wrong number or a remark.</p>
      </Card>

      {months.length > 1 && (
        <Card>
          <CardHeader title="Month by month" desc="Members reached / all members contacted or tried." />
          <Table>
            <thead><tr><Th>Organiser</Th>{months.map((m) => <Th key={m}>{monthLabel(m, "short")}</Th>)}</tr></thead>
            <tbody>{people.map((p) => <tr key={p.key}><Td className="font-semibold">{p.name}</Td>{months.map((m) => { const s = summarise(notes.filter(inMonth(m)).filter(mine(p.key))); return <Td key={m} className="whitespace-nowrap">{s.contacted ? <><b>{s.reached}</b> / {s.contacted}</> : <span className="text-muted">0</span>}</Td>; })}</tr>)}</tbody>
          </Table>
        </Card>
      )}

      <Card id="tasks" className="scroll-mt-24">
        <CardHeader title={`Open tasks (${open.length})`} desc="Organisers see these at the top of “My members” and mark them as done." />
        <TaskList tasks={open} today={today} edit={edit} empty="No open tasks." />
        {done.length > 0 && <details className="border-t border-line px-5 py-3"><summary className="cursor-pointer text-sm font-semibold text-brand-700">Finished in the last 90 days ({done.length})</summary><div className="-mx-5 mt-2"><TaskList tasks={done} today={today} edit={edit} empty="" /></div></details>}
      </Card>

      {edit && organisers.length > 0 && <Card id="new-task"><CardHeader title="Give a task" desc="Each organiser you tick gets their own copy to finish." /><div className="p-5"><TaskForm organisers={organisers.map((o) => ({ id: o.id, name: o.fullName }))} today={today} sms={sms} /></div></Card>}
    </div>
  );
}

type TaskRow = { id: string; title: string; details: string | null; dueOn: string | null; createdAt: Date; createdByName: string; doneAt: Date | null; doneNote: string | null; organiser: { fullName: string; isOrganiser: boolean } };
function TaskList({ tasks, today, edit, empty }: { tasks: TaskRow[]; today: string; edit: boolean; empty: string }) {
  return (
    <ul className="divide-y divide-line text-sm">
      {tasks.map((t) => (
        <li key={t.id} className="flex items-start justify-between gap-3 px-5 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{t.title}</span>
              {t.doneAt ? <Badge tone="green">Done {formatDate(t.doneAt)}</Badge> : t.dueOn && <Badge tone={t.dueOn < today ? "red" : "amber"}>{t.dueOn < today ? "Late: was due" : "Due"} {formatDay(t.dueOn)}</Badge>}</div>
            {t.details && <p className="whitespace-pre-wrap text-muted">{t.details}</p>}
            {t.doneNote && <p className="whitespace-pre-wrap">Organiser&apos;s note: {t.doneNote}</p>}
            <p className="text-xs text-muted">{t.organiser.fullName}{!t.organiser.isOrganiser && " (no longer an organiser)"} · given {formatDate(t.createdAt)} by {t.createdByName}</p>
          </div>
          {edit && <form action={deleteTask}><input type="hidden" name="id" value={t.id} /><SubmitButton size="sm" variant="ghost" className="text-red-600" confirm={`Delete “${t.title}” for ${t.organiser.fullName}?`} aria-label={`Delete ${t.title} for ${t.organiser.fullName}`}><Trash2 className="size-4" /></SubmitButton></form>}
        </li>
      ))}
      {tasks.length === 0 && empty && <li className="px-5 py-4 text-muted">{empty}</li>}
    </ul>
  );
}
