import Link from "next/link";
import { postIn } from "@/lib/post-lang";
import { audience } from "@/lib/audience-server";
import {
  ArrowRight, Banknote, Clock, ShieldAlert, Scale, Globe2, GraduationCap, HeartHandshake, Stethoscope,
  Hospital, Ambulance, FlaskConical, Building2, Users, MapPinned, BadgeCheck,
} from "lucide-react";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { features } from "@/lib/features-server";
import { getLang, t, pick, getT } from "@/lib/i18n";
import { livePosts, liveOrder, postsForLang, withColumn } from "@/lib/content";
import { ButtonLink, Progress } from "@/components/ui";
import { PostCard, CampaignCard, EventCard, SectionHead } from "@/components/public/cards";
import { coverFor } from "@/lib/images";
import { getSitePhotos } from "@/lib/site-photos";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

const HELP_TASKS = [
  { icon: Banknote, label: "Unpaid or capped overtime", href: "/get-help#pay" },
  { icon: Clock, label: "Rosters & working hours", href: "/get-help#hours" },
  { icon: ShieldAlert, label: "Unsafe staffing or violence", href: "/get-help#safety" },
  { icon: Scale, label: "Disciplinary or grievance", href: "/get-help#discipline" },
  { icon: Globe2, label: "Expatriate worker rights", href: "/get-help#expat" },
  { icon: GraduationCap, label: "Training & CPD", href: "/events?type=CPD" },
];

const SECTORS = [
  { icon: Hospital, label: "Hospitals", desc: "Tertiary, regional & atoll hospitals" },
  { icon: Building2, label: "Island health centres", desc: "Primary care across 180+ islands" },
  { icon: Ambulance, label: "Emergency & ambulance", desc: "Paramedics, EMTs, sea ambulance crews" },
  { icon: FlaskConical, label: "Diagnostics", desc: "Labs, imaging and pharmacy" },
  { icon: Stethoscope, label: "Private sector", desc: "Clinics, private hospitals & resorts" },
  { icon: HeartHandshake, label: "Public health", desc: "Community, mental & public health" },
];

export default async function HomePage() {
  const T = await getT();
  const [lang, settings, photos, f, { hiddenNews }] = await Promise.all([getLang(), getSettings(), getSitePhotos(), features(), audience()]);
  const [featured, campaigns, posts, events, memberCount, affiliateCount, wins] = await Promise.all([
    db.campaign.findFirst({ where: { featured: true, status: "ACTIVE" }, include: { _count: { select: { signatures: true } } } }),
    db.campaign.findMany({ where: { status: { in: ["ACTIVE", "WON"] } }, include: { _count: { select: { signatures: true } } }, orderBy: [{ featured: "desc" }, { updatedAt: "desc" }], take: 3 }),
    db.post.findMany({ where: { AND: [livePosts(), { category: { notIn: hiddenNews } }, await postsForLang(lang)] }, include: withColumn, orderBy: liveOrder, take: 4 }),
    db.event.findMany({ where: { published: true, startsAt: { gte: new Date() }, visibility: "PUBLIC" }, orderBy: { startsAt: "asc" }, take: 3 }),
    db.member.count({ where: { status: "ACTIVE" } }),
    db.affiliate.count({ where: { active: true } }),
    db.campaign.count({ where: { status: "WON" } }),
  ]);
  const reps = await db.member.count({ where: { isRep: true, status: "ACTIVE" } });
  const [lead, ...rest] = posts;
  const signed = featured?._count.signatures ?? 0;

  return (
    <>
      {/* ─── Hero ─────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-brand-950 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos.home} alt="" className="absolute inset-0 size-full object-cover opacity-35" />
        <div className="absolute inset-0 bg-gradient-to-r from-brand-950 via-brand-950/85 to-brand-900/30 rtl:bg-gradient-to-l" />
        <svg className="absolute -bottom-px start-0 w-full text-white" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden="true">
          <path fill="currentColor" d="M0 40c120-20 240-30 360-20s240 30 360 30 240-20 360-30 240 0 360 20v20H0z" />
        </svg>
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 pb-24 pt-16 lg:grid-cols-[1.25fr_1fr] lg:items-center lg:pb-32 lg:pt-24">
          <div className="animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-brand-100 ring-1 ring-white/15 backdrop-blur">
              <span className="size-1.5 rounded-full bg-coral-400" /> {t(lang, "heroKicker")}
            </div>
            <h1 dir="auto" className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl">{t(lang, "heroTitle")}</h1>
            <p dir="auto" className="mt-5 max-w-xl text-lg leading-relaxed text-brand-100">{t(lang, "heroBody")}</p>
            {f.on("home.heroButtons") && (f.path("/join") || f.path("/get-help")) && <div className="mt-8 flex flex-wrap gap-3">
              {f.path("/join") && <ButtonLink href="/join" variant="coral" size="lg">{t(lang, "join")} <ArrowRight className="size-4 rtl:rotate-180" /></ButtonLink>}
              {f.path("/get-help") && <ButtonLink href="/get-help" size="lg" className="bg-white text-brand-900 hover:bg-brand-50">{t(lang, "getHelp")}</ButtonLink>}
            </div>}
            {f.on("home.stats") && <dl className="mt-10 grid max-w-lg grid-cols-3 gap-6 border-t border-white/15 pt-6">
              {memberCount >= 50 && <Stat value={memberCount.toLocaleString()} label={T("Active members")} />}
              {affiliateCount > 0 && <Stat value={affiliateCount} label={T("Workplace unions")} />}
              <Stat value="21" label={T("Atolls & cities")} />
            </dl>}
          </div>

          {featured && f.on("home.featured") && (
            <div className="animate-fade-up rounded-3xl bg-white p-6 text-ink shadow-2xl shadow-black/30 [animation-delay:120ms]">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-coral-600">
                <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-coral-400 opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-coral-500" /></span>
                {T("Live campaign")}
              </div>
              <h2 className="mt-3 text-2xl font-extrabold leading-tight">{pick(lang, featured.title, featured.titleDv)}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">{pick(lang, featured.summary, featured.summaryDv)}</p>
              <div className="mt-5">
                <div className="mb-2 flex items-baseline justify-between">
                  <span className="text-3xl font-extrabold">{signed.toLocaleString()}</span>
                  <span className="text-sm text-muted">{T("of")} {featured.goal.toLocaleString()} {T("signatures")}</span>
                </div>
                <Progress value={signed} max={featured.goal} />
              </div>
              <ButtonLink href={`/campaigns/${featured.slug}`} variant="coral" size="lg" className="mt-5 w-full">{t(lang, "signPetition")}</ButtonLink>
            </div>
          )}
        </div>
      </section>

      {/* ─── Task router ──────────────────────────────────────── */}
      {f.on("home.help") && <section className="mx-auto max-w-7xl px-4 py-16">
        <div className="text-center">
          <h2 className="text-3xl font-extrabold tracking-tight">{t(lang, "howHelp")}</h2>
          <p className="mt-2 text-muted">{T("Pick a topic for practical guidance")}{f.path("/members/help") && <> {T("— or")} <Link href="/members/help/new" className="font-semibold text-brand-700 underline underline-offset-2">{T("open a case")}</Link> {T("if you're a member")}</>}.</p>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {HELP_TASKS.filter((x) => f.path(x.href)).map(({ icon: Icon, label, href }) => (
            <Link key={label} href={href} className="group flex flex-col items-center gap-3 rounded-2xl border border-line bg-white p-5 text-center transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
              <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700 transition group-hover:bg-brand-700 group-hover:text-white"><Icon className="size-6" /></span>
              <span className="text-sm font-semibold leading-snug">{T(label)}</span>
            </Link>
          ))}
        </div>
      </section>}

      {/* ─── News ─────────────────────────────────────────────── */}
      {lead && f.on("home.news") && (
        <section className="bg-sand-50 py-16">
          <div className="mx-auto max-w-7xl px-4">
            <SectionHead kicker={T("Newsroom")} title={t(lang, "latestNews")} action={<ButtonLink href="/news" variant="outline">{t(lang, "viewAll")}</ButtonLink>} />
            <div className="grid gap-6 lg:grid-cols-2">
              <PostCard post={lead} lang={lang} large />
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1">
                {rest.slice(0, 3).map((p) => (
                  <Link key={p.slug} href={`/news/${p.slug}`} className="group flex gap-4 rounded-2xl border border-line bg-white p-3 transition hover:shadow-md">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.coverImage || coverFor(p.slug)} alt="" className="aspect-square w-28 shrink-0 rounded-xl object-cover" loading="lazy" />
                    <div className="py-1">
                      <div className="text-xs text-muted">{p.publishedAt?.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</div>
                      <h3 className={`mt-1 font-bold leading-snug group-hover:text-brand-700 ${postIn(p, lang).dv ? "dv-text" : ""}`} dir={postIn(p, lang).dv ? "rtl" : undefined}>{postIn(p, lang).title}</h3>
                      <p className={`mt-1 line-clamp-2 text-sm text-muted ${postIn(p, lang).dv ? "dv-text" : ""}`} dir={postIn(p, lang).dv ? "rtl" : undefined}>{postIn(p, lang).excerpt}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ─── Campaigns ────────────────────────────────────────── */}
      {campaigns.length > 0 && f.on("home.campaigns") && (
        <section className="mx-auto max-w-7xl px-4 py-16">
          <SectionHead kicker={wins > 0 ? `${wins} ${T(wins === 1 ? "campaign won" : "campaigns won")}` : T("Campaigns")} title={t(lang, "activeCampaigns")} action={<ButtonLink href="/campaigns" variant="outline">{t(lang, "viewAll")}</ButtonLink>} />
          <div className="grid gap-6 md:grid-cols-3">
            {campaigns.map((c) => <CampaignCard key={c.slug} c={c} lang={lang} fallbackImage={photos.campaigns} />)}
          </div>
        </section>
      )}

      {/* ─── Sectors ──────────────────────────────────────────── */}
      {f.on("home.sectors") && <section className="relative overflow-hidden bg-brand-900 py-20 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos.islands} alt="" className="absolute inset-0 size-full object-cover opacity-20" />
        <div className="relative mx-auto max-w-7xl px-4">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
            <div>
              <div className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-coral-400">{T("Who we represent")}</div>
              <h2 dir="auto" className="text-3xl font-extrabold tracking-tight sm:text-4xl">{T("Every healthcare worker. Every island.")}</h2>
              <p dir="auto" className="mt-4 text-brand-100">{T("From major hospitals to the smallest island health posts, from the far north to the far south, across public and private healthcare, MHPU brings together Maldivian and expatriate healthcare workers — clinical and support staff alike.")}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                {f.path("/about") && <ButtonLink href={affiliateCount > 0 && f.on("about.unions") ? "/about#affiliates" : "/about"} className="bg-white text-brand-900 hover:bg-brand-50"><Users className="size-4" /> {T(affiliateCount > 0 && f.on("about.unions") ? "Our workplace unions" : "About MHPU")}</ButtonLink>}
                {reps > 0 && f.path("/contact") && <ButtonLink href="/contact#reps" variant="ghost" className="text-white hover:bg-white/10"><MapPinned className="size-4" /> {T("Find your rep")}</ButtonLink>}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {SECTORS.map(({ icon: Icon, label, desc }) => (
                <div key={label} className="flex gap-4 rounded-2xl bg-white/[0.07] p-5 ring-1 ring-white/10 backdrop-blur-sm">
                  <Icon className="size-6 shrink-0 text-brand-300" />
                  <div>
                    <div className="font-bold">{T(label)}</div>
                    <div className="text-sm text-brand-200">{T(desc)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>}

      {/* ─── Events + Join ────────────────────────────────────── */}
      {(f.on("home.events") || f.on("home.join")) && <section className={cn("mx-auto grid max-w-7xl gap-10 px-4 py-16", f.on("home.events") && f.on("home.join") && "lg:grid-cols-[1.2fr_1fr]")}>
        {f.on("home.events") && <div>
          <SectionHead kicker={T("Get involved")} title={t(lang, "upcoming")} action={<ButtonLink href="/events" variant="outline">{t(lang, "viewAll")}</ButtonLink>} />
          <div className="space-y-3">
            {events.length ? events.map((e) => <EventCard key={e.id} e={e} lang={lang} />) : <p className="text-muted">{T("No public events scheduled — check back soon.")}</p>}
          </div>
        </div>}
        {f.on("home.join") && <div className="relative overflow-hidden rounded-3xl bg-coral-500 p-8 text-white">
          <svg className="absolute -end-10 -top-10 size-56 text-white/10" viewBox="0 0 48 48" aria-hidden="true"><path d="M19 9h10v10h10v10H29v10H19V29H9V19h10z" fill="currentColor" /></svg>
          <h2 className="relative text-3xl font-extrabold leading-tight">{t(lang, "joinCtaTitle")}</h2>
          <p className="relative mt-2 text-sm font-semibold text-white/85">{T("Registration")} MVR {settings.registrationFee} · {T("Monthly")} MVR {settings.monthlyDues}</p>
          <ul className="relative mt-6 space-y-3 text-sm font-medium">
            {["Confidential advice and representation at work", "A collective voice on pay, overtime and safe staffing", "Digital membership card & member-only resources", "CPD training, events and a say in every ballot"].map((b) => (
              <li key={b} className="flex gap-2.5"><BadgeCheck className="size-5 shrink-0" />{T(b)}</li>
            ))}
          </ul>
          <div className="relative mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/join" size="lg" className="bg-white text-coral-700 hover:bg-coral-50">{t(lang, "join")}</ButtonLink>
            {f.path("/get-help") && <ButtonLink href="/get-help" size="lg" variant="ghost" className="text-white hover:bg-white/15">{T("Why join?")}</ButtonLink>}
          </div>
        </div>}
      </section>}
    </>
  );
}

function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd className="text-3xl font-extrabold">{value}</dd>
      <div className="text-xs font-medium text-brand-200">{label}</div>
    </div>
  );
}
