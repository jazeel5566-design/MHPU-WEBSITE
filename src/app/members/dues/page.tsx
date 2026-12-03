import { Landmark, CheckCircle2, AlertTriangle, CreditCard, Clock, Upload, FileText, RefreshCw } from "lucide-react";
import { startOnlinePayment, testCheckoutAllowed, setAutopay, removeSavedCard } from "@/app/actions/member";
import { supportsSavedCards } from "@/lib/payments";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { formatDate, mvr } from "@/lib/utils";
import { DUES_MONTHS } from "@/lib/constants";
import { Badge, Card, CardHeader, EmptyState, Notice, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { CopyButton } from "@/components/members/copy-button";
import { DuesSlipForm } from "@/components/members/dues-slip-form";

export const metadata = { title: "Dues" };

const NOTICES: Record<string, [tone: "green" | "red" | "amber" | "brand", text: string]> = {
  paid: ["green", "Payment received, thank you! It is now waiting for approval; your dues are updated once it is approved."],
  cancelled: ["amber", "The payment was cancelled. Nothing was charged."],
  failed: ["red", "The payment didn't go through. Nothing was recorded — please try again or pay by bank transfer."],
  pending: ["brand", "We're still waiting for the bank to confirm your payment. It will update automatically — check back later today."],
  off: ["amber", "Online payment isn't available right now."],
};
const AUTOPAY_NOTICES: Record<string, string> = {
  on: "Automatic payment is on.", off: "Automatic payment is off.", "card-removed": "Your saved card was removed.",
};

const monthsLabel = (n: number) => `${n} month${n > 1 ? "s" : ""}`;

export default async function DuesPage({ searchParams }: { searchParams: Promise<{ payment?: string; msg?: string; autopay?: string }> }) {
  const [{ user, member }, s, sp] = await Promise.all([requireMember(), getSettings(), searchParams]);
  const provider = s.paymentProvider === "BML" ? "BML" : "TEST";
  const canPayOnline = s.paymentsEnabled === "true" && (provider === "BML" || (await testCheckoutAllowed(user.role)));
  const dues = Number(s.monthlyDues) || 100;
  const choices = DUES_MONTHS.map((m) => ({ months: m, amount: m * dues }));
  const notice = sp.payment === "error" ? (["red", sp.msg ?? "Online payment couldn't start."] as const) : sp.payment ? NOTICES[sp.payment] : undefined;
  const [payments, submissions] = await Promise.all([
    db.payment.findMany({ where: { memberId: member.id }, orderBy: { paidAt: "desc" } }),
    db.duesSubmission.findMany({ where: { memberId: member.id }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  const waiting = submissions.filter((x) => x.status === "PENDING");
  const ok = member.duesPaidUntil && member.duesPaidUntil >= new Date();
  const total = payments.reduce((a, p) => a + p.amount, 0);
  const accountNo = s.bankAccountNumber.trim();

  return (
    <div>
      <PageHeader title="Dues & payments" desc={`Standard dues are MVR ${s.monthlyDues} per month. Students are free.`} />
      {notice && <div className="mb-4"><Notice tone={notice[0]}>{notice[1]}</Notice></div>}
      {sp.autopay && AUTOPAY_NOTICES[sp.autopay] && <div className="mb-4"><Notice>{AUTOPAY_NOTICES[sp.autopay]}</Notice></div>}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className={`p-5 ${ok ? "" : "border-amber-300 bg-amber-50"}`}>
          <div className="flex items-center gap-2 text-sm font-medium text-muted">{ok ? <CheckCircle2 className="size-4 text-emerald-600" /> : <AlertTriangle className="size-4 text-amber-600" />} Status</div>
          <div className="mt-2 text-2xl font-extrabold">{ok ? "In good standing" : "Payment due"}</div>
          <div className="text-xs text-muted">Paid until {formatDate(member.duesPaidUntil)}</div>
        </Card>
        <Card className="p-5"><div className="text-sm font-medium text-muted">Total paid</div><div className="mt-2 text-2xl font-extrabold">{mvr(total)}</div><div className="text-xs text-muted">{payments.length} payments</div></Card>
        <Card className={`p-5 ${waiting.length ? "border-brand-200 bg-brand-50/50" : ""}`}>
          <div className="flex items-center gap-2 text-sm font-medium text-muted"><Clock className="size-4" /> Waiting for approval</div>
          <div className="mt-2 text-2xl font-extrabold">{waiting.length ? mvr(waiting.reduce((a, x) => a + x.amount, 0)) : "None"}</div>
          <div className="text-xs text-muted">{waiting.length ? `${waiting.length} payment${waiting.length > 1 ? "s" : ""} sent, being checked` : "Payments you send show here until approved"}</div>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {/* Bank transfer details */}
        <Card className="p-5">
          <div className="flex items-center gap-2 font-bold"><Landmark className="size-5 text-brand-600" /> Pay by bank transfer</div>
          {accountNo ? (
            <dl className="mt-4 space-y-3 text-sm">
              <div><dt className="text-xs text-muted">Bank</dt><dd className="font-semibold">{s.bankName}</dd></div>
              {s.bankAccountName && <div><dt className="text-xs text-muted">Account name</dt><dd className="font-semibold">{s.bankAccountName}</dd></div>}
              <div>
                <dt className="text-xs text-muted">Account number (MVR)</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-3"><span dir="ltr" className="font-mono text-lg font-bold tracking-wider">{accountNo}</span><CopyButton value={accountNo.replace(/\s+/g, "")} label="Copy account number" /></dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Remark to write on the transfer</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-3"><span className="font-mono font-semibold">{member.membershipNo}</span><CopyButton value={member.membershipNo} /></dd>
              </div>
              <div><dt className="text-xs text-muted">Amount</dt><dd>{choices.map((c) => `${monthsLabel(c.months)}: MVR ${c.amount.toLocaleString()}`).join(" · ")}</dd></div>
              {s.bankDetails && <p className="rounded-xl bg-sand-50 p-3 text-muted">{s.bankDetails}</p>}
            </dl>
          ) : (
            <p className="mt-3 text-sm text-muted">The bank account details will appear here soon. Until then, contact the membership office: <span dir="ltr">{s.hotline}</span></p>
          )}
        </Card>

        {/* Card payment through the BML gateway */}
        {canPayOnline ? (
          <Card className="flex flex-col border-brand-200 bg-brand-50/50 p-5">
            <div className="flex items-center gap-2 font-bold"><CreditCard className="size-5 text-brand-600" /> Pay by card</div>
            <p className="mt-1 text-sm text-muted">Secure card payment{provider === "BML" ? " through Bank of Maldives" : ""}. No slip needed: once the bank confirms, your payment is sent for approval automatically.</p>
            {provider === "TEST" && <p className="mt-1 text-xs font-semibold text-amber-700">Test mode: only admins see this; no real money is taken.</p>}
            <form action={startOnlinePayment} className="mt-auto flex flex-wrap items-end gap-2 pt-4">
              <label className="min-w-0 flex-1 text-sm sm:flex-none"><span className="mb-1 block font-medium">Pay for</span>
                <Select name="months" defaultValue="1" className="w-full sm:w-56">
                  {choices.map((c) => <option key={c.months} value={c.months}>{monthsLabel(c.months)} — MVR {c.amount.toLocaleString()}</option>)}
                </Select>
              </label>
              <SubmitButton variant="coral" pendingText="Starting…">Pay now</SubmitButton>
            </form>
          </Card>
        ) : (
          <Card className="flex flex-col justify-center border-dashed p-5 text-sm">
            <div className="flex items-center gap-2 font-bold text-muted"><CreditCard className="size-5" /> Pay by card (Bank of Maldives)</div>
            <p className="mt-1 text-muted">Coming soon. You&apos;ll be able to pay here by card; the payment is then sent for approval automatically, with no slip needed.</p>
          </Card>
        )}
      </div>

      <Card className="mt-6">
        <CardHeader title="Paid by bank transfer? Upload your slip" />
        <div className="p-5">
          <p className="mb-4 flex items-start gap-2 text-sm text-muted"><Upload className="mt-0.5 size-4 shrink-0" /> After transferring, upload the slip here and press Submit. The treasurer, general secretary or an administrator checks it, and your dues are updated once it is approved.</p>
          <DuesSlipForm choices={choices} />
        </div>
      </Card>

      {submissions.length > 0 && (
        <Card className="mt-6">
          <CardHeader title="Payments you sent" />
          <Table>
            <thead><tr><Th>Sent</Th><Th>For</Th><Th>How</Th><Th>Status</Th><Th className="text-end">Amount</Th></tr></thead>
            <tbody>
              {submissions.map((x) => (
                <tr key={x.id}>
                  <Td className="whitespace-nowrap">{formatDate(x.createdAt)}</Td>
                  <Td>{monthsLabel(x.months)}</Td>
                  <Td>
                    {x.method === "BANK_TRANSFER" ? "Bank transfer" : "Card"}
                    {x.slipFile && <a href={`/api/dues-slips/${x.id}`} target="_blank" rel="noopener" className="ms-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"><FileText className="size-3.5" />Slip</a>}
                  </Td>
                  <Td>
                    {x.status === "PENDING" && <Badge tone="amber">Waiting for approval</Badge>}
                    {x.status === "APPROVED" && <Badge tone="green">Approved</Badge>}
                    {x.status === "REJECTED" && <><Badge tone="red">Not approved</Badge>{x.reviewNote && <div className="mt-1 text-xs text-muted">{x.reviewNote}</div>}</>}
                  </Td>
                  <Td className="text-end font-semibold">{mvr(x.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      {canPayOnline && (
        <Card className="mt-6 p-5">
          <div className="flex items-center gap-2 font-bold"><RefreshCw className="size-5 text-brand-600" /> Automatic payment {member.autopay ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">On</span> : <span className="rounded-full bg-sand-100 px-2 py-0.5 text-xs font-bold text-muted">Off</span>}</div>
          <p className="mt-1 text-sm text-muted">
            {member.autopay
              ? member.autopayToken && supportsSavedCards(provider)
                ? <>We&apos;ll charge your saved card ({member.autopayCardLabel}) MVR {(member.autopayMonths * dues).toLocaleString()} for {monthsLabel(member.autopayMonths)}, 3 days before your dues are due, and text you a receipt.</>
                : <>3 days before your dues are due we&apos;ll text you a one-tap payment link for MVR {(member.autopayMonths * dues).toLocaleString()} ({monthsLabel(member.autopayMonths)}).{supportsSavedCards(provider) ? " Pay once online and tick “Save this card” to have it charged automatically instead." : ""}</>
              : "Never miss a payment: switch on to have your dues paid automatically (or get a one-tap payment link by SMS) before they're due."}
          </p>
          <form action={setAutopay} className="mt-4 flex flex-wrap items-end gap-3">
            <input type="hidden" name="autopay" value={member.autopay ? "off" : "on"} />
            {!member.autopay && (
              <>
                <label className="text-sm"><span className="mb-1 block font-medium">Pay each time</span>
                  <Select name="months" defaultValue={String(member.autopayMonths)} className="w-56">
                    {choices.map((c) => <option key={c.months} value={c.months}>{monthsLabel(c.months)} — MVR {c.amount.toLocaleString()}</option>)}
                  </Select>
                </label>
                <label className="flex max-w-md items-start gap-2 text-xs text-muted"><input type="checkbox" required className="mt-0.5 size-4 accent-brand-600" /> I authorise MHPU to collect my union dues automatically as described above. I can switch this off at any time.</label>
              </>
            )}
            <SubmitButton variant={member.autopay ? "outline" : "primary"} confirm={member.autopay ? "Switch off automatic payment?" : undefined}>{member.autopay ? "Switch off" : "Switch on automatic payment"}</SubmitButton>
          </form>
          {member.autopayToken && (
            <form action={removeSavedCard} className="mt-3"><SubmitButton size="sm" variant="ghost" confirm="Remove your saved card?">Remove saved card ({member.autopayCardLabel})</SubmitButton></form>
          )}
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader title="Payment history" />
        {payments.length === 0 ? <div className="p-5"><EmptyState title="No payments recorded" /></div> : (
          <Table>
            <thead><tr><Th>Date</Th><Th>Period</Th><Th>Method</Th><Th>Reference</Th><Th className="text-end">Amount</Th></tr></thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}><Td>{formatDate(p.paidAt)}</Td><Td>{p.period}</Td><Td>{p.method.replace(/_/g, " ").toLowerCase()}</Td><Td className="font-mono text-xs">{p.reference ?? "—"}</Td><Td className="text-end font-semibold">{mvr(p.amount)}</Td></tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
