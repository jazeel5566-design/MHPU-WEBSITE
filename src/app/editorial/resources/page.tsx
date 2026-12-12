import Link from "next/link";
import { FileText, Link2, Pencil, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { deleteResource, updateResourceVisibility } from "@/app/actions/editorial";
import { RESOURCE_CATEGORIES, labelOf } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { Card, CardHeader, Notice, PageHeader, Table, Td, Th } from "@/components/ui";
import { ResourceForm } from "@/components/editorial/resource-form";
import { isLinkResource, linkHost } from "@/lib/resource-link";
import { SubmitButton } from "@/components/submit-button";

export const dynamic = "force-dynamic";

export default async function ResourcesAdmin({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireAccess("publish", "/editorial");
  const { saved } = await searchParams;
  const docs = await db.resource.findMany({ orderBy: { createdAt: "desc" } });
  return (
    <div className="space-y-6">
      <PageHeader title="Documents & links" desc="Shown on the Resources page. Members-only items can only be opened by logged-in members." />
      {saved && <Notice>Changes saved.</Notice>}
      <Card><CardHeader title="Add a document or link" /><div className="p-5"><ResourceForm /></div></Card>
      <Card>
        <Table>
          <thead><tr><Th>Title</Th><Th>Category</Th><Th>Access</Th><Th>Opened</Th><Th /></tr></thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id}>
                <Td><a href={`/api/resources/${d.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-2 font-semibold hover:text-brand-700">{isLinkResource(d.fileUrl) ? <Link2 className="size-4 shrink-0 text-brand-600" /> : <FileText className="size-4 shrink-0 text-brand-600" />}{d.title}</a><div className="text-xs text-muted">{formatDate(d.createdAt)}{isLinkResource(d.fileUrl) && ` · ${linkHost(d.fileUrl)}`}</div></Td>
                <Td className="text-muted">{labelOf(RESOURCE_CATEGORIES, d.category)}</Td>
                <Td>
                  <form action={updateResourceVisibility} className="flex items-center gap-1">
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="visibility" value={d.visibility === "PUBLIC" ? "MEMBERS" : "PUBLIC"} />
                    <span className={`text-xs font-bold ${d.visibility === "MEMBERS" ? "text-violet-700" : "text-brand-700"}`}>{d.visibility === "MEMBERS" ? "Members" : "Public"}</span>
                    <SubmitButton size="sm" variant="ghost" className="text-xs">switch</SubmitButton>
                  </form>
                </Td>
                <Td>{d.downloads}</Td>
                <Td className="text-end"><div className="flex items-center justify-end gap-1"><Link href={`/editorial/resources/${d.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50"><Pencil className="size-3.5" /> Edit</Link><form action={deleteResource}><input type="hidden" name="id" value={d.id} /><SubmitButton size="sm" variant="ghost" className="text-red-600" confirm={`Delete "${d.title}"?`} aria-label="Delete"><Trash2 className="size-4" /></SubmitButton></form></div></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
