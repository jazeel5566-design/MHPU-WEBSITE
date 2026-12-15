import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { endedLabel, formatWhen } from "@/lib/meetings";
import { readMinutes } from "@/lib/minutes";
import { MinutesView } from "@/components/minutes-view";
import { PrintBar } from "./print-bar";

export const dynamic = "force-dynamic";

const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The browser's "Save as PDF" names the file after the page title. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  await requireAccess("minutes", `/print/minutes/${id}`);
  const e = await db.event.findUnique({ where: { id }, select: { title: true, startsAt: true } });
  return { title: { absolute: e ? `MHPU minutes - ${e.title} - ${day(e.startsAt)}` : "MHPU minutes" }, robots: { index: false } };
}

/** Printable minutes (staff with "Meeting minutes" access); the browser saves it as a PDF. */
export default async function PrintMinutes({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAccess("minutes", `/print/minutes/${id}`);
  const e = await db.event.findUnique({ where: { id } });
  if (!e || !e.minutes) notFound();
  const m = readMinutes(e.minutesData);
  const polls = await db.meetingPoll.findMany({ where: { eventId: id, status: "CLOSED" }, orderBy: { createdAt: "asc" } });
  const by = e.minutesById ? await db.user.findUnique({ where: { id: e.minutesById }, select: { name: true } }) : null;
  return (
    <div className="min-h-screen bg-sand-100 py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 18mm 16mm; } @media print { html, body { background: #fff !important; } }`}</style>
      <PrintBar />
      <article className="mixed-script relative mx-auto max-w-[210mm] bg-white px-[16mm] py-[18mm] text-black shadow print:max-w-none print:p-0 print:shadow-none">
        {!e.minutesPublishedAt && <p className="mb-4 rounded border border-black/40 px-3 py-1.5 text-center text-sm font-bold uppercase tracking-widest">Draft · not published</p>}
        <header className="flex items-center gap-4 border-b-2 border-black pb-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/mhpu-mark.png" alt="" className="size-14" />
          <div>
            <p className="text-sm font-semibold">Maldives Health Professionals Union</p>
            <h1 className="text-[18pt] font-bold leading-tight">Minutes: <span dir="auto">{e.title}</span></h1>
          </div>
        </header>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[10.5pt]">
          <dt className="font-semibold">Date</dt><dd>{formatWhen(e.startsAt)}</dd>
          {e.endsAt && <><dt className="font-semibold">Ended</dt><dd>{(endedLabel(e) ?? "").replace(/^Ended on /, "") || formatWhen(e.endsAt)}</dd></>}
          <dt className="font-semibold">Place</dt><dd dir="auto">{e.location}</dd>
        </dl>
        <div className="mt-2">
          {m ? <MinutesView m={m} print polls={polls} /> : <div dir="auto" className="mt-6 whitespace-pre-wrap break-words text-[11pt] leading-relaxed">{e.minutes}</div>}
        </div>
        <footer className="mt-10 border-t border-black/30 pt-2 text-[9pt] text-black/70">
          {e.minutesPublishedAt ? `Published ${formatWhen(e.minutesPublishedAt)}` : "Draft"}
          {e.minutesUpdatedAt && ` · last saved ${formatWhen(e.minutesUpdatedAt)}${by ? ` by ${by.name}` : ""}`}
        </footer>
      </article>
    </div>
  );
}
