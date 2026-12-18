import Link from "next/link";
import { redirect } from "next/navigation";
import { Phone, Users, AlertTriangle, Clock, CheckCircle2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireActiveMember } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { collecting, duesCollectionOf, duesOwed } from "@/lib/dues";
import { canStillEdit, followUpDue, formatDay, todayMv } from "@/lib/contact-notes";
import { cn, formatDate, formatDateTime, mvr } from "@/lib/utils";
import { ContactLog } from "@/components/members/contact-log";
import { OrganiserTasks } from "@/components/members/organiser-tasks";
import { Badge, Card, EmptyState, Notice, PageHeader, StatusBadge } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "My members" };

const FILTERS = [
  { key: "all", label: "All" },
  { key: "owing", label: "Owing dues" },
  { key: "inactive", label: "Not active" },
  { key: "new", label: "Not contacted yet" },
  { key: "due", label: "Follow-up due" },
] as const;

/**
 * For organisers: the members assigned to them (Admin → Members → Organisers), with each one's
 * job title, profession, status, paid-until date, dues owed and payments waiting for approval, and the contact log
 * (including entries by an earlier organiser). Nobody else's records.
 */
export default async function MyMembers({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { member } = await requireActiveMember();
  if (!member.isOrganiser) redirect("/members");
  const show = (await searchParams).show ?? "all";
  const s = await getSettings();
  const collection = duesCollectionOf(s);
  const monthly = Number(s.monthlyDues) || 100;
  const now = new Date();

  // Open tasks (soonest date first), and ones finished in the last 30 days.
  const tasks = await db.organiserTask.findMany({ where: { organiserId: member.id, OR: [{ doneAt: null }, { doneAt: { gte: new Date(now.getTime() - 30 * 864e5) } }] }, orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] });

  const list = await db.member.findMany({
    where: { organiserId: member.id },
    orderBy: { fullName: "asc" },
    select: {
      id: true, fullName: true, membershipNo: true, employer: true, phone: true, status: true, duesPaidUntil: true, joinedAt: true, role: true, profession: true,
      duesSubmissions: { where: { status: "PENDING" }, select: { amount: true } },
      contactNotes: { orderBy: { createdAt: "desc" } },
    },
  });
  const rows = list.map((m) => ({ ...m, owed: duesOwed(m, collection, monthly, now), waiting: m.duesSubmissions.reduce((a, x) => a + x.amount, 0) }));
  const owing = rows.filter((r) => r.owed.amount > 0);
  const inactive = rows.filter((r) => r.status !== "ACTIVE");
  const waiting = rows.filter((r) => r.waiting > 0);
  const today = todayMv(now);
  const lists: Record<string, typeof rows> = {
    all: rows, owing, inactive,
    new: rows.filter((r) => r.contactNotes.length === 0),
    due: rows.filter((r) => followUpDue(r.contactNotes[0], today)),
  };
  const shown = lists[show] ?? rows;

  return (
    <div>
      <PageHeader title="My members" desc="The members you look after as an organiser. Help those who are behind to pay their dues, and add a note after each call or message. Please keep these details to yourself." />
      {!collecting(collection, now) && <div className="mb-4"><Notice tone="brand">Dues collection hasn&apos;t started yet, so nobody owes dues for now.</Notice></div>}

      <OrganiserTasks tasks={tasks.map((t) => ({ id: t.id, title: t.title, details: t.details, due: t.dueOn ? formatDay(t.dueOn) : null, late: !t.doneAt && !!t.dueOn && t.dueOn < today, done: t.doneAt ? formatDate(t.doneAt) : null, doneNote: t.doneNote }))} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4"><div className="flex items-center gap-1.5 text-xs font-medium text-muted"><Users className="size-4" /> Members</div><div className="mt-1 text-2xl font-extrabold">{rows.length}</div></Card>
        <Card className="p-4"><div className="flex items-center gap-1.5 text-xs font-medium text-muted"><CheckCircle2 className="size-4 text-emerald-600" /> Active</div><div className="mt-1 text-2xl font-extrabold">{rows.length - inactive.length}</div></Card>
        <Card className={cn("p-4", owing.length && "border-amber-300 bg-amber-50")}><div className="flex items-center gap-1.5 text-xs font-medium text-muted"><AlertTriangle className="size-4 text-amber-600" /> Owing dues</div><div className="mt-1 text-2xl font-extrabold">{owing.length}</div><div className="text-xs text-muted">{owing.length ? `${mvr(owing.reduce((a, r) => a + r.owed.amount, 0))} in total` : "Everyone is up to date"}</div></Card>
        <Card className="p-4"><div className="flex items-center gap-1.5 text-xs font-medium text-muted"><Clock className="size-4" /> Waiting for approval</div><div className="mt-1 text-2xl font-extrabold">{waiting.length}</div><div className="text-xs text-muted">{waiting.length ? `${mvr(waiting.reduce((a, r) => a + r.waiting, 0))} sent, being checked` : "No payments being checked"}</div></Card>
      </div>

      {rows.length === 0 ? (
        <div className="mt-6"><EmptyState icon={<Users className="size-8" />} title="No members assigned yet" desc="The union office will add the members you look after." /></div>
      ) : (
        <>
          <nav className="mt-6 flex flex-wrap gap-2" aria-label="Filter members">
            {FILTERS.map((f) => {
              const n = lists[f.key].length;
              return (
                <Link key={f.key} href={f.key === "all" ? "/members/organiser" : `/members/organiser?show=${f.key}`} aria-current={show === f.key ? "page" : undefined}
                  className={cn("rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1", show === f.key ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-ink ring-line hover:ring-brand-400")}>
                  {f.label} ({n})
                </Link>
              );
            })}
          </nav>
          <Card className="mt-4">
            <ul className="divide-y divide-line">
              {shown.map((m) => (
                <li key={m.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="font-semibold">{m.fullName}</div>
                    <div className="text-xs text-muted">{m.membershipNo} · {m.employer}</div>
                    <div className="mt-0.5 text-xs text-muted">Job title: <span className="font-medium text-ink">{m.role?.trim() || "not recorded"}</span></div>
                    <div className="text-xs text-muted">Profession: <span className="font-medium text-ink">{m.profession.trim() || "not recorded"}</span></div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={m.status} />
                      {m.owed.amount > 0 && <Badge tone="amber">Owes {mvr(m.owed.amount)} · {m.owed.months} month{m.owed.months > 1 ? "s" : ""}</Badge>}
                      {m.owed.exempt && <Badge>Student · no dues</Badge>}
                      {m.waiting > 0 && <Badge tone="brand">{mvr(m.waiting)} waiting for approval</Badge>}
                    </div>
                  </div>
                  <div className="text-sm sm:text-end">
                    <div className="text-xs text-muted">Paid until</div>
                    <div className="font-semibold">{m.duesPaidUntil ? formatDate(m.duesPaidUntil) : "Never paid"}</div>
                    {m.phone && <a href={`tel:${m.phone.replace(/[^\d+]/g, "")}`} className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><Phone className="size-3.5" /> <span dir="ltr">{m.phone}</span></a>}
                  </div>
                  <ContactLog memberId={m.id} memberName={m.fullName} today={today} notes={m.contactNotes.map((n) => ({
                    id: n.id, result: n.result, remarks: n.remarks, followUpOn: n.followUpOn, when: formatDateTime(n.createdAt),
                    by: n.authorId === member.id ? "you" : n.authorName, edited: !!n.editedAt, canEdit: n.authorId === member.id && canStillEdit(n.createdAt, now),
                  }))} />
                </li>
              ))}
              {shown.length === 0 && <li className="px-5 py-4 text-sm text-muted">Nobody in this list.</li>}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
