import QRCode from "qrcode";
import { ShieldCheck } from "lucide-react";
import { requireMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { siteUrl, verifyCode } from "@/lib/security";
import { formatDate } from "@/lib/utils";
import { LogoMark } from "@/components/logo";
import { PageHeader, Card, Notice, ButtonLink } from "@/components/ui";
import { getSettings } from "@/lib/settings";
import { duesCollectionOf } from "@/lib/dues";
import { PrintButton } from "@/components/members/print-button";

export const metadata = { title: "Membership card" };

export default async function CardPage() {
  const { member } = await requireMember();
  const affiliate = member.affiliateId ? await db.affiliate.findUnique({ where: { id: member.affiliateId } }) : null;
  const verifyUrl = `${await siteUrl()}/verify/${member.membershipNo}?c=${verifyCode(member.membershipNo)}`;
  const qr = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 240, color: { dark: "#1f2129", light: "#ffffff" } });
  const active = member.status === "ACTIVE";
  const statusLabel = active ? "Active" : member.status === "INACTIVE" ? "Not active" : member.status.charAt(0) + member.status.slice(1).toLowerCase();
  const dues = duesCollectionOf(await getSettings());
  const start = dues.on ? dues.start : null;

  return (
    <div>
      <PageHeader title="Digital membership card" desc="Show this card at your workplace, events or partner offers. Anyone can scan the QR code to verify it." actions={<PrintButton />} />
      {member.status === "INACTIVE" && (
        <div className="mb-6 print:hidden">
          <Notice tone="amber">
            <strong>Your membership is not active yet.</strong> Pay your union dues{start && start > new Date() ? ` (collected from ${formatDate(start)})` : ""} to become an active member. You&apos;ll then see the member pages: notices, elections, ballots, events, documents and help with cases. If you have already paid, contact the office.
            <div className="mt-3"><ButtonLink href="/members/dues" size="sm">Pay dues</ButtonLink></div>
          </Notice>
        </div>
      )}
      {(member.status === "LAPSED" || member.status === "SUSPENDED") && <div className="mb-6 print:hidden"><Notice tone="amber">Your membership is {statusLabel.toLowerCase()}. Member pages are available again once it is active. <a href="/members/dues" className="font-semibold underline">Dues & payments</a></Notice></div>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,440px)_1fr]">
        {/* The card grows with its content, so long names are never cut off on phones: only the
            background layer clips (overflow-hidden here would stop aspect-ratio from growing). */}
        <div data-member-card className="relative isolate flex aspect-[1.586] w-full max-w-[440px] flex-col self-start rounded-3xl text-white shadow-xl shadow-black/25 [print-color-adjust:exact] print:shadow-none">
          <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden rounded-3xl bg-black">
            <LogoMark className="absolute inset-0 size-full object-cover opacity-20" />
          </div>
          <div className="flex flex-1 flex-col px-5 pt-5 sm:px-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <LogoMark className="h-9 shrink-0" />
                <div className="min-w-0 font-[family-name:var(--font-wordmark)] text-[13px] uppercase leading-none tracking-[0.01em] min-[380px]:text-[15px]"><span className="font-light">Maldives</span> <span className="font-semibold">Health</span><span className="block font-semibold">Professionals Union</span></div>
              </div>
              <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${active ? "bg-emerald-300 text-emerald-950" : "bg-amber-300 text-amber-950"}`}>{statusLabel}</span>
            </div>
            <div className="mt-auto flex items-end justify-between gap-4 pb-4 pt-5">
              <div className="min-w-0">
                <div className="text-lg font-extrabold leading-tight wrap-break-word min-[380px]:text-xl">{member.fullName}</div>
                <div className="mt-1 text-[13px] leading-snug text-white/90 wrap-break-word">{member.profession}{affiliate && <> · <span className="whitespace-nowrap">{affiliate.shortName}</span></>}</div>
                <div className="mt-3 whitespace-nowrap font-mono text-base font-bold tracking-wider">{member.membershipNo}</div>
                {member.unionMemberNo && <div className="font-mono text-[11px] tracking-wider text-white/90 wrap-break-word">{member.unionMemberNo}</div>}
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="Verification QR code" className="size-24 shrink-0 rounded-xl bg-white p-1 sm:size-28" />
            </div>
          </div>
          {/* Dark blue base (a deep shade of the logo blue) with the white line from the logo */}
          <div className="flex items-center justify-between gap-3 rounded-b-3xl border-t-4 border-white bg-[#0f4f70] px-5 py-2.5 text-[11px] font-semibold sm:px-6">
            <span>Member since {formatDate(member.joinedAt, { month: "short", year: "numeric" })}</span>
            <span>mhpu.org</span>
          </div>
        </div>
        <Card className="p-6 print:hidden">
          <div className="flex items-center gap-2 font-bold"><ShieldCheck className="size-5 text-brand-600" /> How verification works</div>
          <p className="mt-2 text-sm text-muted">Scanning the QR code opens a secure MHPU page that confirms your membership is active and shows only your first name, last initial and profession — never your ID number or contact details. Typing your number by hand only shows whether it is valid.</p>
          <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-muted">Workplace</dt><dd className="font-semibold">{member.employer}</dd></div>
            <div><dt className="text-muted">Atoll</dt><dd className="font-semibold">{member.atoll}</dd></div>
            <div><dt className="text-muted">Dues paid until</dt><dd className="font-semibold">{formatDate(member.duesPaidUntil)}</dd></div>
            <div><dt className="text-muted">Status</dt><dd className="font-semibold">{statusLabel}</dd></div>
            <div><dt className="text-muted">Workplace union</dt><dd className="font-semibold">{affiliate ? `${affiliate.shortName}${member.unionMemberNo ? ` · ${member.unionMemberNo}` : ""}` : "—"}</dd></div>
            <div><dt className="text-muted">Workplace rep</dt><dd className="font-semibold">{member.isRep ? "Yes" : "No"}</dd></div>
          </dl>
          <p className="mt-5 break-all text-xs text-muted">Verify link: {verifyUrl}</p>
        </Card>
      </div>
    </div>
  );
}
