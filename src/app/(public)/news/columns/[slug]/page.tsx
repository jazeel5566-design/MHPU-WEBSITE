import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, PenLine } from "lucide-react";
import { db } from "@/lib/db";
import { getLang, getT, pick } from "@/lib/i18n";
import { guardMembersOnly } from "@/lib/audience-server";
import { livePosts, liveOrder, postsForLang, withColumn } from "@/lib/content";
import { PostCard, PageHero } from "@/components/public/cards";
import { EmptyState } from "@/components/ui";
import { cn } from "@/lib/utils";
import { getSitePhotos } from "@/lib/site-photos";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await db.column.findUnique({ where: { slug }, select: { name: true, nameDv: true, description: true, descriptionDv: true } });
  if (!c) return {};
  const lang = await getLang();
  const description = pick(lang, c.description ?? "", c.descriptionDv) || undefined;
  return { title: pick(lang, c.name, c.nameDv), ...(description ? { description } : {}) };
}

export default async function ColumnPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> }) {
  const [{ slug }, { page = "1" }] = await Promise.all([params, searchParams]);
  const column = await db.column.findUnique({ where: { slug }, include: { writers: { select: { name: true }, orderBy: { name: "asc" } } } });
  if (!column) notFound();
  const a = await guardMembersOnly("page.news", `/news/columns/${slug}`);
  const [T, lang, photos] = await Promise.all([getT(), getLang(), getSitePhotos()]);
  const vis: ("PUBLIC" | "MEMBERS")[] = a.isMember ? ["PUBLIC", "MEMBERS"] : ["PUBLIC"];
  const take = 12;
  const where = { AND: [livePosts(vis), await postsForLang(lang), { columnId: column.id }] };
  const [posts, total] = await Promise.all([
    db.post.findMany({ where, include: withColumn, orderBy: liveOrder, take, skip: (Math.max(1, Number(page) || 1) - 1) * take }),
    db.post.count({ where }),
  ]);
  const pages = Math.ceil(total / take);
  const description = pick(lang, column.description ?? "", column.descriptionDv);

  return (
    <>
      <PageHero kicker={T("Column")} title={pick(lang, column.name, column.nameDv)} desc={description || undefined} image={photos.news}>
        {column.writers.length > 0 && (
          <p className="mt-5 inline-flex flex-wrap items-center gap-2 text-sm text-brand-100">
            <PenLine className="size-4" /> <span className="font-semibold">{T("Writers")}:</span> <bdi>{column.writers.map((w) => w.name).join(", ")}</bdi>
          </p>
        )}
      </PageHero>
      <div className="mx-auto max-w-7xl px-4 py-10">
        <Link href="/news" className="mb-8 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"><ArrowLeft className="size-4 rtl:rotate-180" /> {T("Newsroom")}</Link>
        {posts.length === 0 ? (
          <EmptyState title={T("No articles in this column yet.")} />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => <PostCard key={p.id} post={p} lang={lang} />)}
          </div>
        )}
        {pages > 1 && (
          <nav className="mt-10 flex justify-center gap-2" aria-label={T("Pagination")}>
            {Array.from({ length: pages }, (_, i) => String(i + 1)).map((p) => (
              <Link key={p} href={`/news/columns/${slug}?page=${p}`} className={cn("rounded-full px-4 py-2 text-sm font-semibold transition", p === page ? "bg-brand-700 text-white" : "bg-sand-100 text-ink hover:bg-sand-200")}>{p}</Link>
            ))}
          </nav>
        )}
      </div>
    </>
  );
}
