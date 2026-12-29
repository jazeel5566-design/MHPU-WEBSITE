import Link from "next/link";
import { getExtraProfessions } from "@/lib/professions";
import { Download, KeyRound, Search, UsersRound } from "lucide-react";
import { isAdmin } from "@/lib/access";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { ATOLLS, LEGACY_PROFESSIONS, MEMBER_STATUSES, PROFESSIONS } from "@/lib/constants";
import { duesCollection, overdueWhere } from "@/lib/dues";
import { formatDate } from "@/lib/utils";
import { memberSearchWhere } from "@/lib/member-search";
import { Badge, Card, Notice, PageHeader, Select, StatusBadge, Table, Td, Th, buttonClass, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function MembersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; profession?: string; atoll?: string; dues?: string; page?: string; deleted?: string; union?: string; review?: string }> }) {
  const user = await requireAccess("members", "/admin");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const take = 25;
  const now = new Date();
  const dues = await duesCollection();
  const where: Prisma.MemberWhereInput = {
    ...(sp.review ? { needsReview: true } : {}),
    ...(sp.status ? { status: sp.status } : {}),
    ...(sp.profession ? { profession: sp.profession } : {}),
    ...(sp.atoll ? { atoll: sp.atoll } : {}),
    ...(sp.union ? { affiliateId: sp.union === "none" ? null : sp.union } : {}),
    ...(sp.dues === "overdue" ? overdueWhere(dues, now) : {}),
    ...memberSearchWhere(sp.q),
  };
  const unions = await db.affiliate.findMany({ select: { id: true, shortName: true }, orderBy: { shortName: "asc" } });
  const extraProfessions = await getExtraProfessions();
  const [members, total] = await Promise.all([
    db.member.findMany({ where, include: { affiliate: { select: { shortName: true } } }, orderBy: sp.review ? { membershipNo: "asc" } : { joinedAt: "desc" }, take, skip: (page - 1) * take }),
    db.member.count({ where }),
  ]);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page" && k !== "deleted") as [string, string][]);
  const pages = Math.ceil(total / take);

  return (
    <div>
      <PageHeader title="Members" desc={`${total.toLocaleString()} matching members`} actions={<div className="flex flex-wrap gap-2"><Link href="/admin/members/groups" className={buttonClass("outline")}><UsersRound className="size-4" /> Groups</Link><Link href="/admin/members/organisers" className={buttonClass("outline")}><UsersRound className="size-4" /> Organisers</Link>{isAdmin(user) && <Link href="/admin/members/never-signed-in" className={buttonClass("outline")}><KeyRound className="size-4" /> Never signed in</Link>}<a href={`/api/export/members?${qs}`} className={buttonClass("outline")}><Download className="size-4" /> Export CSV</a></div>} />
      {sp.deleted && <div className="mb-4"><Notice>Member deleted: {sp.deleted}</Notice></div>}
      <Card className="mb-4 space-y-3 p-3">
        {/* Search: its own box, looks through all members (filters are cleared). */}
        <form key={`s-${sp.q ?? ""}`} role="search" className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input type="search" name="q" defaultValue={sp.q} aria-label="Search members" placeholder="Name or member no. (e.g. 0028)" title="Name or membership number. Phone, email and ID card numbers work too." className="h-11 w-full rounded-xl border border-line ps-9 pe-3 text-sm" />
          </div>
          <button className={buttonClass("primary")}>Search</button>
          {sp.q && <Link href="/admin/members" className={buttonClass("outline")}>Clear</Link>}
        </form>
        {/* Filters: narrow the list (and any search above). */}
        <form key={`f-${qs}`} className="grid gap-2 border-t border-line pt-3 sm:grid-cols-3 lg:grid-cols-[repeat(6,minmax(0,1fr))_auto]">
          {sp.q && <input type="hidden" name="q" value={sp.q} />}
          <Select name="status" defaultValue={sp.status ?? ""} className="h-10 py-2"><option value="">Any status</option>{MEMBER_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select name="profession" defaultValue={sp.profession ?? ""} className="h-10 py-2"><option value="">Any profession</option><optgroup label="NPC job matrix disciplines">{PROFESSIONS.map((s) => <option key={s}>{s}</option>)}</optgroup>{extraProfessions.length > 0 && <optgroup label="Added from applications">{extraProfessions.map((s) => <option key={s}>{s}</option>)}</optgroup>}<optgroup label="Earlier categories">{LEGACY_PROFESSIONS.map((s) => <option key={s}>{s}</option>)}</optgroup></Select>
          <Select name="atoll" defaultValue={sp.atoll ?? ""} className="h-10 py-2"><option value="">Any atoll</option>{ATOLLS.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select name="union" defaultValue={sp.union ?? ""} className="h-10 py-2"><option value="">Any union</option>{unions.map((u) => <option key={u.id} value={u.id}>{u.shortName}</option>)}<option value="none">No union</option></Select>
          <Select name="dues" defaultValue={sp.dues ?? ""} className="h-10 py-2"><option value="">Any dues</option><option value="overdue">Overdue</option></Select>
          <Select name="review" defaultValue={sp.review ?? ""} className="h-10 py-2"><option value="">All records</option><option value="1">Needs review</option></Select>
          <button className={buttonClass("outline")}>Filter</button>
        </form>
      </Card>
      <Card>
        {members.length === 0 ? <div className="p-6"><EmptyState title="No members match" /></div> : (
          <Table>
            <thead><tr><Th>Member</Th><Th>Profession / workplace</Th><Th>Atoll</Th><Th>Status</Th><Th>Dues until</Th></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-sand-50">
                  <Td><Link href={`/admin/members/${m.id}`} className="font-semibold hover:text-brand-700">{m.fullName}</Link><div className="font-mono text-xs text-muted">{m.membershipNo} {m.isRep && <Badge tone="brand" className="ms-1">Rep</Badge>} {m.affiliate && <Badge className="ms-1">{m.unionMemberNo ?? m.affiliate.shortName}</Badge>} {m.needsReview && <Badge tone="amber" className="ms-1">Review</Badge>}</div></Td>
                  <Td><div>{m.profession}</div><div className="text-xs text-muted">{m.employer}</div></Td>
                  <Td className="text-muted">{m.atoll}</Td>
                  <Td><StatusBadge status={m.status} /></Td>
                  <Td className={m.duesPaidUntil && m.duesPaidUntil >= now ? "" : "font-semibold text-amber-700"}>{formatDate(m.duesPaidUntil)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted">Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className={buttonClass("outline", "sm")} href={`/admin/members?${qs}&page=${page - 1}`}>Previous</Link>}
            {page < pages && <Link className={buttonClass("outline", "sm")} href={`/admin/members?${qs}&page=${page + 1}`}>Next</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
