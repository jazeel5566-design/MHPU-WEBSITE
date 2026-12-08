import { Target, Eye, Handshake, Users } from "lucide-react";
import { guardMembersOnly } from "@/lib/audience-server";
import { db } from "@/lib/db";
import { features } from "@/lib/features-server";
import { getLang, pick, getT } from "@/lib/i18n";
import { PageHero, SectionHead } from "@/components/public/cards";
import { ButtonLink, Card } from "@/components/ui";
import { getSitePhotos } from "@/lib/site-photos";

export const metadata = { title: "About MHPU" };
export const dynamic = "force-dynamic";

/** Our story. Shown newest-last; the first few are visible and the rest open with "Show full history". */
const TIMELINE = [
  ["10th September 2019", "Founded by a small group of laboratory technologists with a vision to unite healthcare workers and advance their rights, welfare, and professional interests."],
  ["2020-2021", "COVID-19 Pandemic Response — MHPU members volunteered at the National Emergency Operations Centre (NEOC) during the COVID-19 pandemic, contributing both to management operations and frontline field activities."],
  ["20th September 2020", "Black Ribbon Campaign — Launched a nationwide campaign advocating for the establishment of structured job classifications and a fair State Pay Framework for healthcare workers."],
  ["2021", "Overtime Pay Protection — A Major Win — When changes to overtime pay regulations introduced during the COVID-19 pandemic threatened to leave healthcare and other essential workers working beyond their hours without pay, MHPU immediately mobilised to protect workers’ wages. Direct action by MHPU members led to the reversal of the policy within 24 hours, protecting overtime pay for workers across the civil service."],
  ["01st December 2021", "MHPU affiliated with Public Services International (PSI), the global union federation representing workers in public services."],
  ["08th May 2022", "Thaareeheh Hoadhan & Support Staff Matter Campaigns — Launched weekly online picketing campaigns to intensify the job structure campaign and advocate for the inclusion of healthcare support staff in the new job structures."],
  ["01st May 2023", "Healthcare Job Structure Campaign — Secured the implementation of job structures for technical healthcare workers, marking a major milestone in MHPU’s campaign, while advocacy for support staff continued. Overtime Campaign — Launched a campaign against the 10% overtime cap introduced under the new Pay Framework, advocating for fair compensation for healthcare workers required to work beyond the cap due to staffing shortages."],
  ["17 September 2023", "A worker with an undergraduate degree holds an equivalent position— A Major Win — Following MHPU’s pressure the President’s Office directed the Civil Service Commission to place undergraduate degree holders in their designated positions (PS7) under the new Pay Framework, benefiting qualified civil servants across the public service, including healthcare workers."],
  ["18th December 2023", "IR & OSH Bills — A Collective Advocacy Win — Following sustained advocacy by MHPU and other Maldivian unions since 2019, Parliament passed the Industrial Relations and Occupational Safety & Health Bills, strengthening the legal framework for workers’ rights and workplace safety."],
  ["02nd January 2024", "Industrial Relations & OSH Acts — Legislative Milestone — The Industrial Relations and Occupational Safety & Health Bills were ratified by the President, becoming Acts and strengthening the legal framework for workers’ rights and workplace safety."],
  ["1st May 2024", "Launch of “Heyriyaa” — Launched MHPU’s union advocacy television programme Heyriyaa in collaboration with NTV, providing a platform to advocate for workers’ rights and discuss wider issues affecting workers, their families, and society, including social justice, public accountability, occupational safety, healthcare, resource management, and good governance."],
  ["27th October 2024", "Occupational Safety & Health Advocacy Campaign — Launched a workplace-focused campaign to promote safer and healthier working environments and strengthen awareness of occupational safety and health rights."],
  ["15th January 2025", "Maternity Policy Reform Campaign — Launched a campaign to reform the existing maternity policy by addressing gaps in provisions for fostering and adoption, fertility and related medical treatments, pregnancy and infant loss, workplace childcare facilities, and other family-friendly workplace measures."],
  ["03rd March 2025", "Overtime Campaign Escalation — Escalated the overtime campaign to daily online picketing, intensifying calls for fair compensation for healthcare workers working beyond the prescribed overtime limit."],
  ["20th March 2025", "Overtime Campaign — A Major Win — Following MHPU’s campaign, the Public Sector Pay Framework Standards were amended to ensure work on public holidays is paid as overtime without counting toward the overtime cap."],
  ["06th August 2025", "MHPU registered as a trade federation under the Industrial Relations Act"],
  ["01st November 2025", "Public Sector Pay Framework — A Major Win — MHPU’s advocacy contributed to the extension of the Pay Framework to local workers across the public sector, including healthcare support staff and other public service workers."],
  ["2026", "Launches its new digital platform: online membership, member portal and e-ballots."],
];
const TIMELINE_SHOWN = 3;

export default async function AboutPage() {
  await guardMembersOnly("page.about", "/about");
  const T = await getT();
  const photos = await getSitePhotos();
  const lang = await getLang();
  const f = await features();
  const affiliates = await db.affiliate.findMany({ where: { active: true }, include: { _count: { select: { members: true } } }, orderBy: { name: "asc" } });
  return (
    <>
      <PageHero kicker={T("About us")} title={T("Built by healthcare workers. United in solidarity.")} desc={T("MHPU brings together healthcare worker unions and individual members across public and private healthcare, providing a collective voice for Maldivian and expatriate healthcare workers throughout the Maldives.")} image={photos.about} />

      {f.on("about.values") && <section className="mx-auto grid max-w-7xl gap-6 px-4 py-16 md:grid-cols-3">
        {[
          { icon: Target, title: "Our mission", body: "To promote a safe working environment for healthcare workers and advance their well-being, education and training." },
          { icon: Eye, title: "Our vision", body: "To strive for higher standards in healthcare services, protect the interests of healthcare workers, and advance their economic and social well-being." },
          { icon: Handshake, title: "Our values", body: "Independence — Maintaining independent union decision-making, free from employer or political influence.\n\nSolidarity — Standing together to protect the rights, dignity, and welfare of all healthcare workers, with every member treated equally regardless of role, profession, nationality, or island.\n\nAccountability — Ensuring union leadership is elected by the members and remains transparent, responsible, and accountable to them." },
        ].map(({ icon: Icon, title, body }) => (
          <Card key={title} className="p-7">
            <span className="grid size-12 place-items-center rounded-2xl bg-coral-50 text-coral-600"><Icon className="size-6" /></span>
            <h2 className="mt-4 text-xl font-bold">{T(title)}</h2>
            <p dir="auto" className="mt-2 whitespace-pre-line leading-relaxed text-muted">{T(body)}</p>
          </Card>
        ))}
      </section>}

      {f.on("about.story") && <section className="bg-sand-50 py-16">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 lg:grid-cols-2">
          <div>
            <SectionHead kicker={T("Our story")} title={T("From a pay campaign to a national federation")} />
            <ol className="relative space-y-6 border-s-2 border-brand-200 ps-6">
              {TIMELINE.slice(0, TIMELINE_SHOWN).map(([date, text]) => <StoryItem key={date} date={date} text={T(text)} />)}
            </ol>
            {TIMELINE.length > TIMELINE_SHOWN && (
              <details className="group">
                <summary className="mt-4 inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-brand-200 bg-white px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">{T("Show full history")} ({TIMELINE.length - TIMELINE_SHOWN})</span>
                  <span className="hidden group-open:inline">{T("Show less")}</span>
                </summary>
                <ol className="relative mt-6 space-y-6 border-s-2 border-brand-200 ps-6">
                  {TIMELINE.slice(TIMELINE_SHOWN).map(([date, text]) => <StoryItem key={date} date={date} text={T(text)} />)}
                </ol>
              </details>
            )}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photos.islands} alt={T("Aerial view of a Maldivian island")} className="aspect-[4/3] w-full self-start rounded-3xl object-cover lg:sticky lg:top-24" />
        </div>
      </section>}

      {affiliates.length > 0 && f.on("about.unions") && (
      <section id="affiliates" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16">
        <SectionHead kicker={T("Federation")} title={T("Workplace unions")} action={f.path("/contact") ? <ButtonLink href="/contact" variant="outline">{T("Register your workplace union")}</ButtonLink> : undefined} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {affiliates.map((a) => (
            <Card key={a.id} className="p-6">
              <div className="flex items-start justify-between gap-3">
                <span className="grid size-12 place-items-center rounded-2xl bg-brand-700 text-sm font-extrabold text-white">{a.shortName.slice(0, 4)}</span>
                {a._count.members > 0 && <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted"><Users className="size-3.5" /> {a._count.members.toLocaleString()}</span>}
              </div>
              <h3 className="mt-4 font-bold">{pick(lang, a.name, a.nameDv)}</h3>
              {a.workplace && <p className="mt-0.5 text-sm font-medium text-brand-700">{a.workplace}</p>}
              {a.description && <p className="mt-1 text-sm text-muted">{a.description}</p>}
            </Card>
          ))}
        </div>
      </section>
      )}

    </>
  );
}

/** One milestone: the date, then the text. A leading "Title — " is shown in bold. */
function StoryItem({ date, text }: { date: string; text: string }) {
  const i = text.indexOf(" — ");
  return (
    <li className="relative">
      <span className="absolute -start-[33px] top-1 size-4 rounded-full border-4 border-sand-50 bg-coral-500" />
      <div className="text-sm font-extrabold text-brand-700">{date}</div>
      <p dir="auto" className="mt-1 text-ink">{i > 0 && i < 90 ? <><b>{text.slice(0, i)}</b>{text.slice(i)}</> : text}</p>
    </li>
  );
}
