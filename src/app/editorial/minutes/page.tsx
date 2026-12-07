import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { endedLabel, formatWhen } from "@/lib/meetings";
import { Badge, Card, PageHeader, Table, Td, Th } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meeting minutes" };

const AUDIENCE: Record<string, string> = { PUBLIC: "Everyone", MEMBERS: "All members", SELECTED: "Selected members" };

export default async function MinutesList() {
  await requireAccess("minutes", "/editorial/minutes");
  const now = new Date();
  const events = await db.event.findMany({
    where: { startsAt: { lte: new Date(now.getTime() + 14 * 864e5) } },
    select: { id: true, title: true, startsAt: true, endsAt: true, visibility: true, minutes: true, minutesPublishedAt: true, _count: { select: { attendances: true } } },
    orderBy: { startsAt: "desc" }, take: 200,
  });
  return (
    <div>
      <PageHeader title="Meeting minutes" desc="Write the minutes of a meeting and publish them. Every member invited to the meeting can read them in their portal (Events → Past meetings), whether or not they attended." />
      <Card>
        <Table>
          <thead><tr><Th>Meeting</Th><Th>When</Th><Th>Invited</Th><Th>Minutes</Th></tr></thead>
          <tbody>
            {events.map((e) => {
              const ended = endedLabel(e, now);
              return (
                <tr key={e.id} className="hover:bg-sand-50">
                  <Td><Link href={`/editorial/minutes/${e.id}`} className="font-semibold hover:text-brand-700">{e.title}</Link></Td>
                  <Td className="whitespace-nowrap text-muted">{ended ?? (e.startsAt > now ? `Upcoming · ${formatWhen(e.startsAt)}` : `Now · started ${formatWhen(e.startsAt)}`)}</Td>
                  <Td><Badge tone={e.visibility === "SELECTED" ? "violet" : "brand"}>{AUDIENCE[e.visibility] ?? e.visibility}</Badge></Td>
                  <Td>{e.minutesPublishedAt ? <Badge tone="green">Published</Badge> : e.minutes ? <Badge tone="amber">Draft</Badge> : <Link href={`/editorial/minutes/${e.id}`} className="text-sm font-semibold text-brand-700">Write minutes</Link>}</Td>
                </tr>
              );
            })}
            {events.length === 0 && <tr><Td className="text-muted">No meetings yet.</Td></tr>}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
