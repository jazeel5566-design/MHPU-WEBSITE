import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { PostEditor } from "@/components/editorial/post-editor";
import { columnChoices } from "@/lib/columns";
import { COLUMN_CATEGORY } from "@/lib/constants";

export const metadata = { title: "New article" };

export default async function NewPost({ searchParams }: { searchParams: Promise<{ column?: string }> }) {
  const user = await requireRole(["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "EDITOR", "AUTHOR"], "/editorial");
  const media = await db.media.findMany({ orderBy: { createdAt: "desc" }, take: 60, select: { url: true, alt: true } });
  const canPublish = user.role !== "AUTHOR";
  const columns = await columnChoices(user);
  // "Write in this column" links open the editor with the column already chosen.
  const { column } = await searchParams;
  const start = columns.find((c) => c.id === column);
  const authors = canPublish ? await db.user.findMany({ where: { OR: [{ role: { not: "MEMBER" } }, { id: user.id }] }, orderBy: { name: "asc" }, select: { id: true, name: true, title: true } }) : [];
  return (
    <div>
      <PageHeader kicker="Editorial" title="New article" />
      <PostEditor canPublish={canPublish} media={media} authors={authors} columns={columns}
        post={{ title: "", titleDv: null, slug: "", excerpt: null, excerptDv: null, body: "", bodyDv: null, coverImage: null, category: start ? COLUMN_CATEGORY : "NEWS", columnId: start?.id ?? null, tags: null, status: "DRAFT", visibility: "PUBLIC", featured: false, publishAt: null, reviewNote: null, authorId: user.id, hideAuthor: false }} />
    </div>
  );
}
