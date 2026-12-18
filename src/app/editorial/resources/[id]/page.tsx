import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { isLinkResource } from "@/lib/resource-link";
import { Card, PageHeader } from "@/components/ui";
import { ResourceForm } from "@/components/editorial/resource-form";
import { NotifyPanel } from "@/components/notify-panel";

export default async function EditResource({ params }: { params: Promise<{ id: string }> }) {
  await requireAccess("publish", "/editorial");
  const { id } = await params;
  const r = await db.resource.findUnique({ where: { id } });
  if (!r) notFound();
  const link = isLinkResource(r.fileUrl);
  return (
    <div>
      <Link href="/editorial/resources" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Documents &amp; links</Link>
      <PageHeader title={r.title} actions={<a href={`/api/resources/${r.id}`} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-1 rounded-full px-4 text-sm font-semibold text-brand-700 hover:bg-brand-50">Open <ExternalLink className="size-3.5" /></a>} />
      <Card className="p-5">
        <ResourceForm r={{ id: r.id, title: r.title, description: r.description, category: r.category, visibility: r.visibility, kind: link ? "link" : "file", url: link ? r.fileUrl : "" }} />
      </Card>
      <NotifyPanel kind="resource" id={r.id} className="mt-6" />
    </div>
  );
}
