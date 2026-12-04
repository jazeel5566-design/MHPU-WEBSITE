import Link from "next/link";
import { Plus } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { formatDateTime } from "@/lib/utils";
import { Badge, ButtonLink, Card, PageHeader, Table, Td, Th } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function EventsAdmin() {
  await requireAccess("publish", "/editorial");
  const events = await db.event.findMany({ include: { _count: { select: { rsvps: true, attendances: true } } }, orderBy: { startsAt: "desc" } });
  const now = new Date();
  return (
    <div>
      <PageHeader title="Events" actions={<ButtonLink href="/editorial/events/new"><Plus className="size-4" /> New event</ButtonLink>} />
      <Card>
        <Table>
          <thead><tr><Th>Event</Th><Th>When</Th><Th>Audience</Th><Th>RSVPs</Th><Th>Joined</Th><Th>Emailed</Th></tr></thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className={`hover:bg-sand-50 ${e.startsAt < now ? "opacity-60" : ""}`}>
                <Td><Link href={`/editorial/events/${e.id}`} className="font-semibold hover:text-brand-700">{e.title}</Link>{!e.published && <Badge className="ms-2">Hidden</Badge>}</Td>
                <Td className="whitespace-nowrap text-muted">{formatDateTime(e.startsAt)}</Td>
                <Td><Badge tone={e.visibility === "PUBLIC" ? "brand" : "violet"}>{e.visibility === "MEMBERS" ? "All members" : e.visibility === "SELECTED" ? "Selected members" : "Public"}</Badge></Td>
                <Td>{e._count.rsvps}{e.capacity ? ` / ${e.capacity}` : ""}</Td>
                <Td>{e.meetingUrl || e._count.attendances ? <Link href={`/editorial/events/${e.id}#attendance`} className="font-semibold text-brand-700 hover:underline">{e._count.attendances}</Link> : <span className="text-muted">–</span>}</Td>
                <Td className="text-muted">{e.emailedAt ? e.emailedCount : "–"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
