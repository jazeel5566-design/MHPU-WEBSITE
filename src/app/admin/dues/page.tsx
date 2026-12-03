import Link from "next/link";
import { Check, FileText, X } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { approveDues, rejectDues } from "@/app/actions/dues";
import { DUES_APPROVERS } from "@/lib/constants";
import { formatDate, formatDateTime, mvr } from "@/lib/utils";
import { Badge, Card, EmptyState, Input, PageHeader, Table, Td, Th } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Dues approvals" };
export const dynamic = "force-dynamic";

const HOW: Record<string, string> = { BANK_TRANSFER: "Bank transfer", CARD: "Card (BML)", TEST: "Card (test)" };
const months = (n: number) => `${n} month${n > 1 ? "s" : ""}`;

export default async function DuesApprovals({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireRole([...DUES_APPROVERS], "/admin/dues");
  const show = (await searchParams).show === "done" ? "done" : "pending";
  const [rows, pendingCount] = await Promise.all([
    db.duesSubmission.findMany({
      where: show === "pending" ? { status: "PENDING" } : { status: { in: ["APPROVED", "REJECTED"] } },
      include: { member: { select: { id: true, fullName: true, membershipNo: true, duesPaidUntil: true } }, reviewedBy: { select: { name: true } } },
      orderBy: show === "pending" ? { createdAt: "asc" } : { reviewedAt: "desc" },
      take: 200,
    }),
    db.duesSubmission.count({ where: { status: "PENDING" } }),
  ]);
  const tab = (key: string, label: string) => (
    <Link href={key === "pending" ? "/admin/dues" : "/admin/dues?show=done"} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${show === key ? "bg-brand-700 text-white" : "bg-white text-muted ring-1 ring-line hover:text-ink"}`}>{label}</Link>
  );
  return (
    <div className="space-y-4">
      <PageHeader title="Dues approvals" desc="Bank-transfer slips uploaded by members and card payments confirmed by the bank. Approving records the payment and extends the member's dues; the member gets an SMS either way." />
      <div className="flex gap-2">{tab("pending", `Waiting (${pendingCount})`)}{tab("done", "Approved & rejected")}</div>
      <Card>
        {rows.length === 0 ? <div className="p-6"><EmptyState title={show === "pending" ? "Nothing waiting for approval" : "No decisions yet"} /></div> : (
          <Table>
            <thead><tr><Th>Sent</Th><Th>Member</Th><Th>For</Th><Th>How</Th><Th>{show === "pending" ? "Decision" : "Result"}</Th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id} className="align-top">
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(x.createdAt)}</Td>
                  <Td>
                    <Link href={`/admin/members/${x.member.id}`} className="font-semibold hover:text-brand-700">{x.member.fullName}</Link>
                    <div className="font-mono text-xs text-muted">{x.member.membershipNo}</div>
                    <div className="text-xs text-muted">Paid until {formatDate(x.member.duesPaidUntil)}</div>
                  </Td>
                  <Td><div className="font-semibold">{mvr(x.amount)}</div><div className="text-xs text-muted">{months(x.months)}</div></Td>
                  <Td>
                    <div>{HOW[x.method] ?? x.method}</div>
                    {x.reference && <div className="font-mono text-xs text-muted">{x.reference}</div>}
                    {x.slipFile && <a href={`/api/dues-slips/${x.id}`} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"><FileText className="size-4" /> View slip</a>}
                  </Td>
                  <Td className="min-w-72">
                    {x.status === "PENDING" ? (
                      <div className="space-y-2">
                        <form action={approveDues}>
                          <input type="hidden" name="id" value={x.id} />
                          <SubmitButton size="sm" confirm={`Approve MVR ${x.amount} (${months(x.months)}) for ${x.member.fullName}? Their dues are extended and they get an SMS.`}><Check className="size-4" /> Approve</SubmitButton>
                        </form>
                        <form action={rejectDues} className="flex flex-wrap gap-2">
                          <input type="hidden" name="id" value={x.id} />
                          <Input name="note" required minLength={3} maxLength={300} placeholder="Reason, e.g. slip unreadable" aria-label={`Reason for not approving ${x.member.fullName}'s payment`} className="h-9 min-w-0 flex-1 py-1.5" />
                          <SubmitButton size="sm" variant="outline" confirm={x.method === "BANK_TRANSFER" ? `Reject this payment? ${x.member.fullName} gets an SMS with your reason.` : `Reject this card payment? The money was already taken by the bank, so refund it through BML. ${x.member.fullName} gets an SMS with your reason.`}><X className="size-4" /> Reject</SubmitButton>
                        </form>
                      </div>
                    ) : (
                      <div>
                        <Badge tone={x.status === "APPROVED" ? "green" : "red"}>{x.status === "APPROVED" ? "Approved" : "Rejected"}</Badge>
                        <div className="mt-1 text-xs text-muted">{x.reviewedBy?.name ?? "—"} · {formatDateTime(x.reviewedAt)}</div>
                        {x.reviewNote && <div className="mt-1 text-xs">{x.reviewNote}</div>}
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
