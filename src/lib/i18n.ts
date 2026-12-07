import { cookies, headers } from "next/headers";
import { makeT } from "./dv";
import { getSettings } from "./settings";

export type Lang = "en" | "dv";

// NOTE: Dhivehi strings are a first draft and should be reviewed by a native
// speaker on the MHPU communications team before launch.
const dict = {
  home: { en: "Home", dv: "ފުރަތަމަ ޞަފްޙާ" },
  about: { en: "About", dv: "ތަޢާރަފް" },
  news: { en: "Newsroom", dv: "ޚަބަރު" },
  campaigns: { en: "Campaigns", dv: "ކެމްޕެއިންތައް" },
  events: { en: "Events", dv: "ހަރަކާތްތައް" },
  photoStories: { en: "Photo stories", dv: "ފޮޓޯ ސްޓޯރީތައް" },
  resources: { en: "Resources", dv: "ވަސީލަތްތައް" },
  getHelp: { en: "Get help", dv: "އެހީ ހޯދާ" },
  join: { en: "Join MHPU", dv: "މެމްބަރުވޭ" },
  login: { en: "Member login", dv: "ލޮގިން" },
  contact: { en: "Contact", dv: "ގުޅުއްވާ" },
  hotline: { en: "Help line", dv: "އެހީތެރިކަމުގެ ނަންބަރު" },
  heroKicker: { en: "Trade union federation for healthcare workers", dv: "Trade union federation for healthcare workers" }, // Dhivehi to come
  heroTitle: { en: "Decent Work, Quality Care", dv: "Decent Work, Quality Care" }, // Dhivehi to come
  heroBody: { en: "The Maldives Health Professionals Union (MHPU) is the national trade union federation representing and advocating for the rights, welfare and professional interests of healthcare workers across the Maldives, from professional to support cadres, and including both Maldivian and expatriate workers.", dv: "The Maldives Health Professionals Union (MHPU) is the national trade union federation representing and advocating for the rights, welfare and professional interests of healthcare workers across the Maldives, from professional to support cadres, and including both Maldivian and expatriate workers." }, // Dhivehi to come
  howHelp: { en: "How can we help you today?", dv: "މިއަދު އަޅުގަނޑުމެން އެހީތެރިވެދެވޭނީ ކިހިނެއް؟" },
  latestNews: { en: "Latest news", dv: "އެންމެ ފަހުގެ ޚަބަރު" },
  viewAll: { en: "View all", dv: "ހުރިހާ ދެއްކުން" },
  upcoming: { en: "Upcoming events", dv: "ކުރިއަށް އޮތް ހަރަކާތްތައް" },
  activeCampaigns: { en: "Campaigns we're fighting", dv: "ކުރިއަށް ގެންދާ ކެމްޕެއިންތައް" },
  signPetition: { en: "Sign the petition", dv: "ޕެޓިޝަނުގައި ސޮއިކުރައްވާ" },
  joinCtaTitle: { en: "Stronger together. Join MHPU today.", dv: "އެކުގައި ވަރުގަދަ. މިއަދުވެސް MHPU އަށް މެމްބަރުވެލައްވާ." },
  newsletter: { en: "Get union updates", dv: "ޔޫނިއަންގެ ޚަބަރު ލިބިވަޑައިގަތުމަށް" },
  subscribe: { en: "Subscribe", dv: "ސަބްސްކްރައިބް" },
  readMore: { en: "Read more", dv: "އިތުރަށް ކިޔުއްވާ" },
  footerAbout: { en: "The Maldives Health Professionals Union (MHPU) is the national trade union federation representing healthcare workers across the Maldives.", dv: "The Maldives Health Professionals Union (MHPU) is the national trade union federation representing healthcare workers across the Maldives." }, // Dhivehi to come
} as const;

export type DictKey = keyof typeof dict;

export async function getLang(): Promise<Lang> {
  if (!(await isDhivehiEnabled())) return "en";
  // The staff and member portals are English-only (left-to-right) for now.
  const path = (await headers()).get("x-path") ?? "";
  if (/^\/(admin|editorial|members)(\/|$)/.test(path)) return "en";
  const v = (await cookies()).get("lang")?.value;
  return v === "dv" ? "dv" : "en";
}

/** Admins can switch the Dhivehi version off in Site settings. */
export async function isDhivehiEnabled() {
  return (await getSettings()).dhivehiEnabled !== "false";
}

/** In server components: `const T = await getT(); T("Who we represent")` (see src/lib/dv.ts). */
export async function getT() {
  return makeT(await getLang());
}

export function t(lang: Lang, key: DictKey) {
  return dict[key][lang];
}

/** Pick the Dhivehi version of a content field when available. */
export function pick(lang: Lang, en: string, dv?: string | null) {
  return lang === "dv" && dv ? dv : en;
}
