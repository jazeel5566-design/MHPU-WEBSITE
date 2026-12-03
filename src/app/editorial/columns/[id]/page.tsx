import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, PenSquare, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { deleteColumn } from "@/app/actions/editorial";
import { writerOptions } from "@/lib/column-staff";
import { ButtonLink, Notice, PageHeader } from "@/components/ui";
import { ColumnForm } from "@/components/editorial/column-form";
import { SubmitButton } from "@/components/submit-button";

export const dynamic = "force-dynamic";

export default async function EditColumn({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; inuse?: string }> }) {
  await requireRole(["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "EDITOR"], "/editorial");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const c = await db.column.findUnique({ where: { id }, include: { writers: { select: { id: true } }, _count: { select: { posts: true } } } });
  if (!c) notFound();
  const writerIds = c.writers.map((w) => w.id);
  return (
    <div>
      <Link href="/editorial/columns" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Columns</Link>
      <PageHeader kicker="Column" title={c.name} desc={`${c._count.posts} article${c._count.posts === 1 ? "" : "s"}`} actions={
        <div className="flex flex-wrap gap-2">
          {c.active && <ButtonLink href={`/editorial/posts/new?column=${c.id}`} variant="coral"><PenSquare className="size-4" /> Write in this column</ButtonLink>}
          <ButtonLink href={`/news/columns/${c.slug}`} variant="outline" target="_blank">View on site <ExternalLink className="size-3.5" /></ButtonLink>
          {c._count.posts === 0 && (
            <form action={deleteColumn}><input type="hidden" name="id" value={c.id} /><SubmitButton variant="ghost" className="text-red-600" confirm="Delete this column?"><Trash2 className="size-4" /> Delete</SubmitButton></form>
          )}
        </div>
      } />
      {sp.inuse && <div className="mb-4"><Notice tone="amber">This column has articles, so it can&apos;t be deleted. Untick “Open for new articles” to close it instead.</Notice></div>}
      <ColumnForm staff={await writerOptions(writerIds)} savedMsg={sp.saved ? "Column created." : undefined}
        c={{ id: c.id, name: c.name, nameDv: c.nameDv, slug: c.slug, description: c.description, descriptionDv: c.descriptionDv, active: c.active, writerIds }} />
    </div>
  );
}
