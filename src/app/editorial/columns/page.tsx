import Link from "next/link";
import { Plus } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Columns" };

export default async function ColumnsAdmin() {
  await requireRole(["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "EDITOR"], "/editorial");
  const columns = await db.column.findMany({
    include: { writers: { select: { name: true }, orderBy: { name: "asc" } }, _count: { select: { posts: true } } },
    orderBy: [{ active: "desc" }, { createdAt: "asc" }],
  });
  return (
    <div>
      <PageHeader title="Columns" desc="Regular columns in the Newsroom, each with its own writers and page. A column appears in the Newsroom once it has a published article." actions={<ButtonLink href="/editorial/columns/new"><Plus className="size-4" /> New column</ButtonLink>} />
      <Card>
        {columns.length === 0 ? <div className="p-6"><EmptyState title="No columns yet" desc="Create one, pick its writers, and they can start filing articles in it." /></div> : (
          <Table>
            <thead><tr><Th>Column</Th><Th>Writers</Th><Th>Articles</Th><Th>Status</Th></tr></thead>
            <tbody>
              {columns.map((c) => (
                <tr key={c.id} className="hover:bg-sand-50">
                  <Td><Link href={`/editorial/columns/${c.id}`} className="font-semibold hover:text-brand-700">{c.name}</Link><div className="text-xs text-muted">/news/columns/{c.slug}</div></Td>
                  <Td className="text-muted">{c.writers.map((w) => w.name).join(", ") || "None yet"}</Td>
                  <Td>{c._count.posts}</Td>
                  <Td>{c.active ? <Badge tone="green">Open</Badge> : <Badge>Closed</Badge>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
