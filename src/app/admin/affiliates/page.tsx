import { Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { deleteAffiliate } from "@/app/actions/admin";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { AffiliateForm } from "@/components/admin/forms";
import { SubmitButton } from "@/components/submit-button";

export const dynamic = "force-dynamic";

const coverage = (a: { covers: string; atolls: string[]; workplace: string | null }) =>
  a.covers === "DEFAULT" ? "Default union: every workplace not covered by another union"
    : a.covers === "ATOLLS" ? `Covers ${a.atolls.join(", ") || "no atolls yet"}${a.workplace ? ` · ${a.workplace}` : ""}`
      : `Covers ${a.workplace || "no workplaces yet"}`;

export default async function AffiliatesAdmin() {
  await requireAccess("unions", "/admin");
  const list = await db.affiliate.findMany({ include: { _count: { select: { members: true, elections: true } } }, orderBy: { name: "asc" } });
  return (
    <div className="space-y-6">
      <PageHeader title="Workplace unions" desc="New applicants are placed in a union automatically: first a union that names their workplace, then the union covering their workplace's atoll, otherwise the default union. They're told which union on the join form and in their approval email. Existing members are placed by hand on their member page. Only “Active” unions are used, and they're listed on the About page." />
      <Card><CardHeader title="Add a workplace union" /><div className="p-5"><AffiliateForm /></div></Card>
      {list.map((a) => (
        <Card key={a.id}>
          <CardHeader title={`${a.name}${a.active ? "" : " (inactive)"}`} desc={`${a._count.members} members on record · ${coverage(a)}`}
            action={a._count.elections ? <span className="text-xs text-muted">Has elections — untick “Active” instead of deleting</span> : <form action={deleteAffiliate}><input type="hidden" name="id" value={a.id} /><SubmitButton size="sm" variant="ghost" className="text-red-600" confirm={`Remove ${a.name}? Its ${a._count.members} members will be left without a workplace union.`}><Trash2 className="size-4" /></SubmitButton></form>} />
          <div className="p-5"><AffiliateForm a={a} /></div>
        </Card>
      ))}
    </div>
  );
}
