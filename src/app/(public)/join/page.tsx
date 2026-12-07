import { ShieldCheck, Megaphone, IdCard, GraduationCap } from "lucide-react";
import { joinFormProfessions } from "@/lib/professions";
import { getSettings } from "@/lib/settings";
import { joiningFee } from "@/lib/dues";
import { db } from "@/lib/db";
import { JoinForm } from "@/components/public/join-form";
import { PageHero } from "@/components/public/cards";
import { getSitePhotos } from "@/lib/site-photos";
import { getT } from "@/lib/i18n";

export const metadata = { title: "Join MHPU" };

export default async function JoinPage() {
  const T = await getT();
  const photos = await getSitePhotos();
  const [s, unions] = await Promise.all([getSettings(), db.affiliate.findMany({ where: { active: true }, select: { id: true, name: true, workplace: true, matchNames: true, covers: true, atolls: true }, orderBy: { name: "asc" } })]);
  // Joining fee by bank transfer (only once the union's account is entered in Site settings).
  const fee = joiningFee(s);
  const payment = s.bankAccountNumber.trim() && fee.total > 0
    ? { ...fee, bankName: s.bankName, accountName: s.bankAccountName, accountNumber: s.bankAccountNumber.trim(), details: s.bankDetails }
    : null;
  return (
    <>
      <PageHero kicker={T("Join")} title={T("Membership application")} desc={T("Anyone who works in the health sector in the Maldives — Maldivian or expatriate — is eligible to join. It takes about five minutes.")} image={photos.join} />
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-12 lg:grid-cols-[1fr_320px]">
        <JoinForm professions={await joinFormProfessions()} dues={Number(s.monthlyDues) || 100} registration={Number(s.registrationFee) || 100} unions={unions} payment={payment} />
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {[
            { icon: ShieldCheck, t: "Protection at work", d: "Advice and representation from day one." },
            { icon: Megaphone, t: "A stronger voice", d: "Collective bargaining on pay, overtime and staffing." },
            { icon: IdCard, t: "Digital membership card", d: "On your phone, verifiable with a QR code." },
            { icon: GraduationCap, t: "CPD & training", d: "Free and discounted sessions across the atolls." },
          ].map(({ icon: Icon, t, d }) => (
            <div key={t} className="flex gap-3 rounded-2xl border border-line p-4">
              <Icon className="size-6 shrink-0 text-coral-500" />
              <div><div className="font-bold">{T(t)}</div><div className="text-sm text-muted">{T(d)}</div></div>
            </div>
          ))}
        </aside>
      </div>
    </>
  );
}
