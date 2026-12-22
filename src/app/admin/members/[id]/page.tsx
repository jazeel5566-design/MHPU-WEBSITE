import Link from "next/link";
import { getExtraProfessions } from "@/lib/professions";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { CASE_TYPES, ROLE_LABELS, labelOf, type Role } from "@/lib/constants";
import { formatDay } from "@/lib/contact-notes";
import { ContactResults } from "@/components/contact-results";
import { formatDate, formatDateTime, mvr } from "@/lib/utils";
import { Card, CardHeader, PageHeader, StatusBadge } from "@/components/ui";
import { MemberEditForm, PaymentForm, ResetPasswordForm, EmailLoginForm } from "@/components/admin/forms";
import { deleteMember, markReviewed } from "@/app/actions/admin";
import { SubmitButton } from "@/components/submit-button";
import { Notice } from "@/components/ui";
import { Trash2, ClipboardCheck, FileText, ExternalLink } from "lucide-react";
import { can, isAdmin as isAdminUser } from "@/lib/access";
import { realEmail } from "@/lib/event-invites";
import { canUploadIdCopy, canViewIdCopy, memberIdCopy } from "@/lib/member-id";
import { IdCopyForm } from "@/components/admin/id-copy-form";
import { smsReady } from "@/lib/sms";
import { normaliseMvMobile } from "@/lib/phone";

export default async function MemberDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const user = await requireAccess("members", "/admin");
  const { id } = await params;
  const { error } = await searchParams;
  const [m, affiliates, s] = await Promise.all([
    db.member.findUnique({ where: { id }, include: { organiser: { select: { id: true, fullName: true } }, _count: { select: { organisedMembers: true } }, contactNotes: { orderBy: { createdAt: "desc" } }, user: { select: { id: true, email: true, lastLoginAt: true, title: true, role: true } }, payments: { orderBy: { paidAt: "desc" }, take: 12 }, cases: { orderBy: { createdAt: "desc" } } } }),
    db.affiliate.findMany({ select: { id: true, name: true } }),
    getSettings(),
  ]);
  if (!m) notFound();
  const isAdmin = isAdminUser(user);
  const smsTo = (await smsReady()) ? normaliseMvMobile(m.phone) : null;
  const loginTo = m.user ? [m.user.email, m.email].find((e) => realEmail(e))?.trim() ?? null : null;
  const lastSent = isAdmin && m.user ? await db.auditLog.findFirst({ where: { action: "login_details_emailed", entityId: m.user.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }) : null;
  const canEdit = can(user, "membersEdit"); // Administrator and Treasurer, or a role with this access
  const canSeeId = canViewIdCopy(user);
  const idCopy = canSeeId ? await memberIdCopy(m.id) : null;
  return (
    <div>
      <Link href="/admin/members" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Members</Link>
      <PageHeader kicker={m.membershipNo} title={m.fullName} desc={`${m.profession} · ${m.employer} · joined ${formatDate(m.joinedAt)}`} actions={<StatusBadge status={m.status} />} />
      {error && <div className="mb-4"><Notice tone="red">{error}</Notice></div>}
      {m.needsReview && (
        <Card className="mb-6 border-amber-300 bg-amber-50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-bold text-amber-950"><ClipboardCheck className="size-5" /> Needs review</div>
              <p className="mt-1 text-sm text-amber-900">Some details are missing or may be duplicated. Correct them below, then mark the record as reviewed.</p>
              {m.reviewNote && <ul className="mt-2 list-disc space-y-0.5 ps-5 text-sm text-amber-950">{m.reviewNote.split(/;\s*/).map((x) => <li key={x}>{x}</li>)}</ul>}
            </div>
            {canEdit && (
              <form action={markReviewed}>
                <input type="hidden" name="id" value={m.id} />
                <SubmitButton size="sm" confirm="Mark this record as reviewed? It will leave the review list.">Mark as reviewed</SubmitButton>
              </form>
            )}
          </div>
        </Card>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card><CardHeader title="Member details" desc={canEdit ? undefined : "Read-only: only the Administrator and Treasurer can edit"} /><div className="p-5">
            <MemberEditForm readOnly={!canEdit} affiliates={affiliates} extraProfessions={await getExtraProfessions()} m={{ ...m, duesPaidUntil: m.duesPaidUntil?.toISOString().slice(0, 10) ?? "", joinedAt: m.joinedAt.toISOString().slice(0, 10), userTitle: m.user?.title ?? null, hasLogin: !!m.user, version: m.updatedAt.toISOString() }} />
          </div></Card>
          <Card>
            <CardHeader title={`Cases (${m.cases.length})`} />
            <ul className="divide-y divide-line text-sm">
              {m.cases.map((c) => <li key={c.id}><Link href={`/admin/cases/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-sand-50"><span><span className="font-semibold">{c.subject}</span><span className="block text-xs text-muted">{c.reference} · {labelOf(CASE_TYPES, c.type)} · {formatDate(c.createdAt)}</span></span><StatusBadge status={c.status} /></Link></li>)}
              {m.cases.length === 0 && <li className="px-5 py-4 text-muted">No cases.</li>}
            </ul>
          </Card>
          {(m.organiser || m.contactNotes.length > 0) && (
            <Card id="contact-log">
              <CardHeader title={`Contact log (${m.contactNotes.length})`} desc="Written by organisers after each call or message. The member can't see it." />
              <ul className="divide-y divide-line text-sm">
                {m.contactNotes.map((n, i) => (
                  <li key={n.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2"><ContactResults result={n.result} /><span className="text-xs text-muted">{formatDateTime(n.createdAt)} · {n.authorName}{n.editedAt && " · edited"}</span></div>
                    {n.remarks && <p dir="auto" className="mixed-script mt-1 whitespace-pre-wrap break-words">{n.remarks}</p>}
                    {i === 0 && n.followUpOn && <p className="mt-1 text-xs font-semibold text-muted">Follow up on {formatDay(n.followUpOn)}</p>}
                  </li>
                ))}
                {m.contactNotes.length === 0 && <li className="px-5 py-4 text-muted">No notes yet.</li>}
              </ul>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          {(m.organiser || m.isOrganiser) && (
            <Card className="p-5 text-sm">
              {m.isOrganiser && <p><span className="font-semibold">Organiser</span> for {m._count.organisedMembers} member{m._count.organisedMembers === 1 ? "" : "s"}. <Link href={`/admin/members/organisers#o-${m.id}`} className="font-semibold text-brand-700">See them</Link></p>}
              {m.organiser && <p className={m.isOrganiser ? "mt-2" : ""}>Organiser: <Link href={`/admin/members/${m.organiser.id}`} className="font-semibold text-brand-700">{m.organiser.fullName}</Link> · <Link href={`/admin/members/organisers#o-${m.organiser.id}`} className="text-brand-700">change</Link></p>}
            </Card>
          )}
          <Card>
            <CardHeader title="Contact & identity" />
            <dl className="divide-y divide-line text-sm">
              {[["Union number", m.unionMemberNo ?? "—"], ["Email", m.email || "—"], ["Phone", m.phone || "—"], ["Address", m.address ?? "—"], ["ID / passport", canEdit ? m.idNumber : m.idNumber.replace(/.(?=.{3})/g, "•")], ["Nationality", m.nationality], ["Location", [m.island, m.atoll].filter(Boolean).join(", ")], ["Last login", formatDateTime(m.user?.lastLoginAt)], ["Automatic payment", m.autopay ? `On · ${m.autopayMonths} month(s)${m.autopayCardLabel ? ` · ${m.autopayCardLabel}` : " · pay link by SMS"}` : "Off"]].map(([k, v]) => <div key={k} className="flex justify-between gap-3 px-5 py-2.5"><dt className="text-muted">{k}</dt><dd className="break-all text-end font-medium">{v}</dd></div>)}
            </dl>
            {canSeeId && (
              <div className="space-y-4 border-t border-line p-5">
                {idCopy ? (
                  <div>
                    <a href={`/api/members/${m.id}/id`} target="_blank" className="flex items-center gap-2 rounded-xl bg-white p-3 text-sm font-semibold ring-1 ring-line hover:ring-brand-400">
                      <FileText className="size-5 text-brand-600" /> ID / passport copy <ExternalLink className="ms-auto size-3.5 text-muted" />
                    </a>
                    <p className="mt-2 text-xs text-muted">{idCopy.reference ? `Sent with application ${idCopy.reference} on ${formatDate(idCopy.at)}.` : `Received ${formatDate(idCopy.at)}.`}</p>
                  </div>
                ) : <p className="text-sm text-muted">No ID / passport copy on file.</p>}
                {canUploadIdCopy(user) && <IdCopyForm memberId={m.id} replace={!!idCopy} />}
              </div>
            )}
          </Card>
          {canEdit && <Card><CardHeader title="Record a payment" /><div className="p-5"><PaymentForm memberId={m.id} dues={Number(s.monthlyDues) || 100} registrationFee={Number(s.registrationFee) || 100} smsTo={smsTo} /></div></Card>}
          <Card>
            <CardHeader title="Payment history" />
            <ul className="divide-y divide-line text-sm">
              {m.payments.map((p) => <li key={p.id} className="flex justify-between px-5 py-2.5"><span>{formatDate(p.paidAt)} <span className="text-xs text-muted">· {p.method.replace(/_/g, " ").toLowerCase()}</span></span><span className="font-semibold">{mvr(p.amount)}</span></li>)}
              {m.payments.length === 0 && <li className="px-5 py-4 text-muted">No payments.</li>}
            </ul>
          </Card>
          {isAdmin && m.user && <Card><CardHeader title="Portal login" desc={m.user.role === "MEMBER" ? m.user.email : `${m.user.email} · staff login (${ROLE_LABELS[m.user.role as Role] ?? m.user.role}), linked in Staff & roles`} />
            <div className="p-5"><EmailLoginForm key={loginTo} memberId={m.id} to={loginTo} lastSent={lastSent ? formatDateTime(lastSent.createdAt) : null} /></div>
            <div className="border-t border-line p-5"><p className="mb-3 text-sm text-muted">Or make a new password now{smsTo ? " and text it to them" : " to give them yourself, by phone for example"}. Their current one stops working.</p><ResetPasswordForm userId={m.user.id} smsTo={smsTo} /></div>
          </Card>}
          {isAdmin && (
            <Card className="border-red-200">
              <CardHeader title="Delete member" desc="Removes the member record, portal login, cases, dues history, event RSVPs and ballot votes. To keep their history, set Status to Resigned instead." />
              <form action={deleteMember} className="p-5">
                <input type="hidden" name="id" value={m.id} />
                <SubmitButton variant="danger" size="sm" confirm={`Permanently delete ${m.fullName} (${m.membershipNo}) and all their records? This can't be undone.`}>
                  <Trash2 className="size-4" /> Delete member permanently
                </SubmitButton>
              </form>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
