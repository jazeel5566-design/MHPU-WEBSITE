import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import type { AreaKey } from "./access";
import { getMembersOnly } from "./audience-server";
import { getDisabled } from "./features-server";
import { featureOn } from "./features";
import { emailEventInvitation, invitedMembersWhere, realEmail } from "./event-invites";
import { sendBulkEmail } from "./email";
import { normaliseMvMobile } from "./phone";
import { getPhotoStories } from "./photo-stories";
import { getSettings } from "./settings";
import { siteUrl } from "./security";
import { sendBulk, smsReady } from "./sms";
import { formatDateTime } from "./utils";

/*
 * "Notify members": tell every member who can see something that it has been posted, by email and/or SMS.
 * Always sent by hand from the item's page, never automatically. Only things that are live can be sent.
 */

/** What can be announced, and the staff access it needs (the same access that posts it). */
export const NOTIFY_AREA = {
  post: "publish", campaign: "publish", event: "publish", resource: "publish",
  photoStory: "photoStories", minutes: "minutes", election: "elections", ballot: "elections",
} as const satisfies Record<string, AreaKey>;
export type NotifyKind = keyof typeof NOTIFY_AREA;
export const isNotifyKind = (k: string): k is NotifyKind => Object.hasOwn(NOTIFY_AREA, k);

/** Brevo's free plan. */
export const EMAILS_A_DAY = 300;

export type NotifyItem = {
  label: string; title: string; lines: string[]; path: string;
  /** Only active members can open it, after signing in. */
  membersOnly: boolean;
  /** The members who can see it. */
  where: Prisma.MemberWhereInput;
  who: string;
  /** Why it can't be sent yet (not live). */
  notYet?: string;
  /** The SMS text, when it isn't the usual "Label: title. link". (The sender ID already shows MHPU.) */
  sms?: string;
};

/** Meeting invitation SMS: when it is, and to log in to the website to join. */
export function meetingSms(e: { title: string; startsAt: Date; type: string; isOnline: boolean; meetingUrl?: string | null }, site: string) {
  const title = e.title.length > 60 ? e.title.slice(0, 59).trimEnd() + "…" : e.title;
  const when = e.startsAt.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  const meeting = ["MEETING", "AGM", "WEBINAR"].includes(e.type) || e.isOnline || !!e.meetingUrl;
  return `You are invited to ${title} on ${when}. Please log in at ${site.replace(/^https?:\/\//, "")} and open Events to ${meeting ? "join the meeting" : "see the details"}.`;
}

const ACTIVE: Prisma.MemberWhereInput = { status: "ACTIVE" };
const EVERYONE: Prisma.MemberWhereInput = { status: { not: "RESIGNED" } };
const everyoneOrActive = (membersOnly: boolean) => membersOnly
  ? { membersOnly, where: ACTIVE, who: "active members (only they can open it)" }
  : { membersOnly, where: EVERYONE, who: "members, including those not active yet (anyone can open it)" };
const short = (s: string | null | undefined, n = 300) => { const t = (s ?? "").trim(); return t ? [t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t] : []; };

/** What to announce and who can see it, or null if the item doesn't exist. */
export async function notifyItem(kind: NotifyKind, id: string): Promise<NotifyItem | null> {
  if (!id) return null;
  const [only, disabled] = await Promise.all([getMembersOnly(), getDisabled()]);
  const off = (key: string) => featureOn(disabled, key) ? undefined : "This part of the website is switched off (Pages & features), so members can't open it.";
  const now = new Date();

  switch (kind) {
    case "post": {
      const p = await db.post.findUnique({ where: { id } });
      if (!p) return null;
      const live = p.status === "PUBLISHED" || (p.status === "SCHEDULED" && !!p.publishAt && p.publishAt <= now);
      const hidden = p.category === "PRESS_RELEASE" && (await getSettings()).showPressReleases !== "true";
      const membersOnly = p.visibility === "MEMBERS" || only.has(`news.${p.category}`) || only.has("page.news");
      return {
        label: p.category === "NOTICE" ? "Notice" : "Article", title: p.title || p.titleDv || "Article", lines: short(p.excerpt || p.excerptDv), path: `/news/${p.slug}`, ...everyoneOrActive(membersOnly),
        notYet: live ? (hidden ? "Press releases are switched off in Site settings, so members can't see this." : undefined)
          : p.status === "SCHEDULED" ? `This goes live on ${formatDateTime(p.publishAt)}. Come back after that to notify members.` : "Publish this first, then you can notify members here.",
      };
    }
    case "campaign": {
      const c = await db.campaign.findUnique({ where: { id } });
      return c && { label: "Campaign", title: c.title, lines: short(c.summary), path: `/campaigns/${c.slug}`, ...everyoneOrActive(only.has("page.campaigns")), notYet: c.status === "DRAFT" ? "This campaign is a draft. Make it active first, then you can notify members here." : off("page.campaigns") };
    }
    case "photoStory": {
      const s = (await getPhotoStories()).find((x) => x.id === id);
      return s ? { label: "Photo story", title: s.title, lines: short(s.summary), path: `/photo-stories/${s.slug}`, ...everyoneOrActive(only.has("page.photoStories")), notYet: s.published ? off("page.photoStories") : "Publish this first, then you can notify members here." } : null;
    }
    case "resource": {
      const r = await db.resource.findUnique({ where: { id } });
      if (!r) return null;
      const membersOnly = r.visibility === "MEMBERS" || only.has(`resource.${r.category}`) || only.has("page.resources");
      return { label: "Document", title: r.title, lines: short(r.description), path: membersOnly ? "/members/documents" : `/resources?category=${r.category}`, ...everyoneOrActive(membersOnly), notYet: off(membersOnly ? "members.documents" : "page.resources") };
    }
    case "event": {
      const e = await db.event.findUnique({ where: { id } });
      if (!e) return null;
      const over = (e.endsAt ?? new Date(e.startsAt.getTime() + 864e5)) < now;
      return {
        label: "Event", title: e.title, lines: [`**When:** ${formatDateTime(e.startsAt)}\n**Where:** ${e.location}`], path: "/members/events", membersOnly: true, where: await invitedMembersWhere(e),
        who: `${e.visibility === "SELECTED" ? "invited members" : "members"} (${e.includeInactive ? "active and not active" : "active only; tick “Include members who are not active” above and save to include the rest"})`,
        notYet: !e.published ? "Publish this event first, then you can notify members here." : over ? "This event is over." : undefined,
        sms: meetingSms(e, await siteUrl()),
      };
    }
    case "minutes": {
      const e = await db.event.findUnique({ where: { id } });
      if (!e) return null;
      return { label: "Meeting minutes", title: e.title, lines: [`The minutes of the meeting on ${formatDateTime(e.startsAt)} are ready to read.`], path: `/members/events/${e.id}`, membersOnly: true, where: { AND: [await invitedMembersWhere(e), ACTIVE] }, who: "active members this meeting was for", notYet: !e.minutesPublishedAt || !e.published ? "Publish the minutes first, then you can notify members here." : off("members.events") };
    }
    case "election": {
      const e = await db.election.findUnique({ where: { id }, include: { affiliate: { select: { name: true } } } });
      if (!e) return null;
      const closed = e.closesAt < now;
      const line = closed ? "Voting has closed. The results are out." : e.opensAt > now ? `Voting opens on ${formatDateTime(e.opensAt)} and closes on ${formatDateTime(e.closesAt)}.` : `Voting is open until ${formatDateTime(e.closesAt)}.`;
      return { label: "Election", title: e.title, lines: [line], path: `/members/elections/${e.id}`, membersOnly: true, where: { ...ACTIVE, ...(e.affiliateId ? { affiliateId: e.affiliateId } : {}) }, who: e.affiliate ? `active members of ${e.affiliate.name}` : "active members", notYet: closed && !e.resultsPublished ? "Voting has closed. Publish the results first, then you can notify members here." : off("members.elections") };
    }
    case "ballot": {
      const b = await db.ballot.findUnique({ where: { id } });
      if (!b) return null;
      const line = b.closesAt < now ? "Voting has closed. You can see the result now." : b.opensAt > now ? `Voting opens on ${formatDateTime(b.opensAt)} and closes on ${formatDateTime(b.closesAt)}.` : `Voting is open until ${formatDateTime(b.closesAt)}.`;
      return { label: "Ballot", title: b.title, lines: [line], path: "/members/ballots", membersOnly: true, where: ACTIVE, who: "active members", notYet: off("members.ballots") };
    }
  }
}

type Person = { id: string; fullName: string; email: string; phone: string };
const PERSON = { id: true, fullName: true, email: true, phone: true } as const;

/** One email per address and one SMS per number, even when members share them. */
function reach(people: Person[]) {
  const emails = new Map<string, Person>(), phones = new Map<string, Person>();
  for (const p of people) {
    const e = realEmail(p.email) ? p.email.trim().toLowerCase() : "";
    if (e && !emails.has(e)) emails.set(e, p);
    const t = normaliseMvMobile(p.phone);
    if (t && !phones.has(t)) phones.set(t, p);
  }
  return { emails, phones };
}

/** How many members a send would reach. */
export async function notifyCounts(item: NotifyItem) {
  const people = await db.member.findMany({ where: item.where, select: PERSON });
  const { emails, phones } = reach(people);
  return { members: people.length, emails: emails.size, noEmail: people.filter((p) => !realEmail(p.email)).length, phones: phones.size };
}

/** Emails sent today from "Notify members" and event invitations (towards Brevo's daily limit). */
export async function emailsToday(now = new Date()) {
  const midnight = new Date(Math.floor((now.getTime() + 5 * 36e5) / 864e5) * 864e5 - 5 * 36e5); // Maldives
  const r = await db.notification.aggregate({ where: { createdAt: { gte: midnight } }, _sum: { emailSent: true } });
  return r._sum.emailSent ?? 0;
}

export type Channels = { email: boolean; sms: boolean };
export type Delivery = { emailSent: number; smsSent: number; smsFailed: number; emailError?: string };

const plain = (s: string) => s.replace(/\{\{|\}\}/g, ""); // Brevo would read {{…}} as a placeholder

/** Email and/or SMS a set of members. SMS is ignored until it's set up. */
export async function deliver(opts: { where: Prisma.MemberWhereInput; channels: Channels; subject: string; paragraphs: string[]; sms: string; tag: string; sentById: string; sendEmail?: () => Promise<{ ok: boolean; sent: number; error?: string }> }): Promise<Delivery> {
  const people = await db.member.findMany({ where: opts.where, select: PERSON });
  const { emails, phones } = reach(people);
  const out: Delivery = { emailSent: 0, smsSent: 0, smsFailed: 0 };
  if (opts.channels.email && emails.size) {
    const r = opts.sendEmail ? await opts.sendEmail() : await sendBulkEmail({
      recipients: [...emails].map(([email, p]) => ({ email, name: p.fullName, params: { name: p.fullName.split(" ")[0] || p.fullName } })),
      subject: plain(opts.subject), paragraphs: ["Dear {{params.name}},", ...opts.paragraphs.map(plain), "Maldives Health Professionals Union (MHPU)"], tag: opts.tag,
    });
    out.emailSent = r.sent;
    if (!r.ok || r.error) out.emailError = r.error ?? "unknown error";
  }
  if (opts.channels.sms && phones.size && (await smsReady())) {
    const r = await sendBulk([...phones].map(([to, p]) => ({ to, body: opts.sms, memberId: p.id })), { kind: "NOTICE", sentById: opts.sentById, batchId: `${opts.tag}-${Date.now()}` });
    out.smsSent = r.sent; out.smsFailed = r.failed;
  }
  return out;
}

/** Send the announcement for a live item and record it. */
export async function sendNotification(kind: NotifyKind, id: string, item: NotifyItem, channels: Channels, by: { id: string; name: string }) {
  const url = (await siteUrl()) + item.path;
  const title = item.title.length > 90 ? item.title.slice(0, 89).trimEnd() + "…" : item.title;
  const r = await deliver({
    where: item.where, channels, tag: `notify-${kind}`, sentById: by.id,
    subject: `${item.label}: ${item.title}`,
    paragraphs: [`New from MHPU. ${item.label}: **${item.title}**`, ...item.lines, `${item.membersOnly ? "Sign in with your MHPU login to open it" : "Open it here"}: ${url}`],
    sms: item.sms ?? `${item.label}: ${title}. ${url}`,
    // Events keep their full invitation (agenda, join link).
    sendEmail: kind === "event" ? () => emailEventInvitation(id) : undefined,
  });
  if (r.emailSent || r.smsSent) await db.notification.create({ data: { kind, itemId: id, title: item.title, emailSent: r.emailSent, smsSent: r.smsSent, smsFailed: r.smsFailed, sentById: by.id, sentByName: by.name } });
  return r;
}
