import { smsReady } from "@/lib/sms";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleStop, Download, NotebookPen, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/access";
import { endMeetingNow } from "@/app/actions/minutes";
import { endedLabel, meetingState } from "@/lib/meetings";
import { deleteEvent } from "@/app/actions/editorial";
import { toLocalInput } from "@/lib/dates";
import { attendanceList, inviteOptions } from "@/lib/event-invites";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { EventForm } from "@/components/editorial/forms";
import { SubmitButton } from "@/components/submit-button";
import { NotifyPanel } from "@/components/notify-panel";

export default async function EditEvent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; mail?: string; ended?: string; error?: string }> }) {
  const user = await requireAccess("publish", "/editorial");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const e = await db.event.findUnique({ where: { id }, include: { rsvps: { include: { member: { select: { fullName: true, membershipNo: true, employer: true } } } } } });
  if (!e) notFound();
  const [options, att] = await Promise.all([inviteOptions(), attendanceList(id)]);
  const selected = e.visibility === "SELECTED";
  const ended = endedLabel(e);
  const live = !!e.meetingUrl && meetingState(e) === "LIVE" && !ended;
  const time = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div>
      <Link href="/editorial/events" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Events</Link>
      <PageHeader title={e.title} actions={<form action={deleteEvent}><input type="hidden" name="id" value={e.id} /><SubmitButton variant="ghost" className="text-red-600" confirm="Delete this event?"><Trash2 className="size-4" /> Delete</SubmitButton></form>} />
      <EventForm options={options} sms={await smsReady()} savedMsg={sp.saved ? ["Event created.", sp.mail].filter(Boolean).join(" ") : undefined}
        e={{ ...e, startsAt: toLocalInput(e.startsAt) ?? "", endsAt: toLocalInput(e.endsAt), emailedAt: e.emailedAt?.toISOString() ?? null }} />
      <NotifyPanel kind="event" id={e.id} className="mt-6" />

      {(sp.ended || sp.error) && <p className={`mt-4 rounded-xl border px-4 py-3 text-sm ${sp.error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>{sp.error ?? "Meeting marked as ended. The join button is closed."}</p>}
      {(ended || live || can(user, "minutes")) && (
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm">{ended ? <b>{ended}</b> : live ? "The meeting is open now." : "Minutes"}
            {e.minutesPublishedAt ? " · Minutes published" : e.minutes ? " · Minutes in draft" : ""}</p>
          <div className="flex flex-wrap gap-2">
            {live && <form action={endMeetingNow}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="back" value={`/editorial/events/${e.id}`} />
              <SubmitButton size="sm" variant="outline" confirm="Mark this meeting as ended now? The join button will close."><CircleStop className="size-4" /> End meeting now</SubmitButton></form>}
            {can(user, "minutes") && <Link href={`/editorial/minutes/${e.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-semibold text-brand-700 hover:bg-sand-50"><NotebookPen className="size-4" /> {e.minutes ? "Edit minutes" : "Write minutes"}</Link>}
          </div>
        </Card>
      )}

      {att && (
        <Card id="attendance" className="mt-6 scroll-mt-24">
          <CardHeader
            title={`Attendance: ${att.joined} joined${selected ? ` of ${att.invitedCount} invited` : ""}`}
            desc={e.meetingUrl ? "Members are recorded when they click “Join meeting” in their portal or in the invitation email." : "Attendance is recorded when members join online. Add a Google Meet link above to record it."}
            action={<div className="flex items-center gap-4">
              {e.meetingUrl && <a href={`/api/meetings/${e.id}/join`} target="_blank" className="text-sm font-semibold text-brand-700">Open meeting ↗</a>}
              {att.rows.length > 0 && <a href={`/api/export/attendance/${e.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><Download className="size-4" /> Download list</a>}
            </div>} />
          <ul className="divide-y divide-line text-sm">
            {att.rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                <span><span className="font-semibold">{r.fullName}</span> <span className="text-muted">· {r.membershipNo} · {r.employer}</span></span>
                {r.joinedAt
                  ? <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">Joined {time(r.joinedAt)}</span>
                  : <span className="rounded-full bg-sand-100 px-2.5 py-0.5 text-xs font-semibold text-muted">Didn&apos;t join</span>}
              </li>
            ))}
            {att.rows.length === 0 && <li className="px-5 py-4 text-muted">Nobody has joined yet.</li>}
          </ul>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader title={`RSVPs (${e.rsvps.length})`} />
        <ul className="divide-y divide-line text-sm">
          {e.rsvps.map((r) => <li key={r.id} className="flex justify-between px-5 py-2.5"><span className="font-semibold">{r.member.fullName}</span><span className="text-muted">{r.member.membershipNo} · {r.member.employer}</span></li>)}
          {e.rsvps.length === 0 && <li className="px-5 py-4 text-muted">No RSVPs yet.</li>}
        </ul>
      </Card>
    </div>
  );
}
