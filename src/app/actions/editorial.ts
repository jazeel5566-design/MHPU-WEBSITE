"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { slugify, str, optStr } from "@/lib/utils";
import { saveImage, saveDocument, removeDocument } from "@/lib/storage";
import { cleanLink, isLinkResource } from "@/lib/resource-link";
import { getPhotoStories, savePhotoStories } from "@/lib/photo-stories";
import { importLegacyPosts } from "@/lib/legacy-news";
import { COLUMN_CATEGORY, COLUMN_PREFIX, EDITORIAL_BYLINE, POST_CATEGORIES, RESOURCE_CATEGORIES } from "@/lib/constants";
import { can } from "@/lib/access";
import { emailEventInvitation, isGroupToken } from "@/lib/event-invites";
import { staffIdsWithAccess } from "@/lib/staff-access";
import { fromLocalInput } from "@/lib/dates";
import { parseAgenda } from "@/lib/minutes";

export type EState = { ok?: boolean; error?: string; message?: string; notifyHref?: string };

const canPublish = (user: Parameters<typeof can>[0]) => can(user, "publish");

async function uniqueSlug(base: string, model: "post" | "campaign" | "column", excludeId?: string) {
  const root = slugify(base) || "untitled";
  let slug = root;
  for (let i = 2; ; i++) {
    const hit = model === "post"
      ? await db.post.findUnique({ where: { slug }, select: { id: true } })
      : model === "campaign"
        ? await db.campaign.findUnique({ where: { slug }, select: { id: true } })
        : await db.column.findUnique({ where: { slug }, select: { id: true } });
    if (!hit || hit.id === excludeId) return slug;
    slug = `${root}-${i}`;
  }
}

function revalidateContent() {
  revalidatePath("/", "layout");
}

// ─── Posts ──────────────────────────────────────────────────────────

const postSchema = z.object({
  title: z.string().trim(),
  body: z.string().trim(),
  category: z.string().min(1),
  visibility: z.enum(["PUBLIC", "MEMBERS"]),
});

/** An article needs an English or a Dhivehi version (or both); each version needs a headline and text. */
function checkLanguages(title: string, body: string, titleDv: string, bodyDv: string): string | null {
  const en = !!(title || body), dv = !!(titleDv || bodyDv);
  if (!en && !dv) return "Add a headline and the article text, in English or Dhivehi.";
  if (en && title.length < 3) return "Add an English headline (3+ characters), or clear the English text to publish in Dhivehi only.";
  if (en && !body) return "The English article text is empty.";
  if (dv && titleDv.length < 3) return "Add a Dhivehi headline (3+ characters), or clear the Dhivehi text to publish in English only.";
  if (dv && !bodyDv) return "The Dhivehi article text is empty.";
  return null;
}

/** The editor's Section value: a news section, or a Newsroom column ("column:<id>").
 *  Only a column's writers can file articles in it; editors and officers can file anywhere. */
async function resolveSection(
  value: string,
  existing: { category: string; columnId: string | null } | null,
  user: { id: string; role: string },
): Promise<{ category: string; columnId: string | null } | { error: string }> {
  if (!value.startsWith(COLUMN_PREFIX)) {
    if (!POST_CATEGORIES.some((c) => c.id === value) && value !== existing?.category) return { error: "Choose a section." };
    return { category: value, columnId: null };
  }
  const columnId = value.slice(COLUMN_PREFIX.length);
  if (columnId === existing?.columnId) return { category: COLUMN_CATEGORY, columnId }; // already there, even if the column has closed since
  const column = await db.column.findUnique({ where: { id: columnId }, select: { active: true, writers: { where: { id: user.id }, select: { id: true } } } });
  if (!column) return { error: "Choose a section." };
  if (!column.active) return { error: "That column is closed. Choose another section." };
  if (!canPublish(user) && column.writers.length === 0) return { error: "Only this column's writers can file articles in it." };
  return { category: COLUMN_CATEGORY, columnId };
}

export async function savePost(_: EState, fd: FormData): Promise<EState> {
  const user = await requireAccess("write", "/editorial");
  // NB: never name a form field "id" in forms with named submit buttons — it
  // clobbers form.id in the DOM and React then drops the submitter's value.
  const id = optStr(fd, "postId");
  const intent = str(fd, "intent") || "draft";
  const r = postSchema.safeParse({ title: str(fd, "title"), body: str(fd, "body"), category: str(fd, "category"), visibility: str(fd, "visibility") });
  if (!r.success) return { error: r.error.issues[0].message };
  const langError = checkLanguages(r.data.title, r.data.body, str(fd, "titleDv"), str(fd, "bodyDv"));
  if (langError) return { error: langError };

  const existing = id ? await db.post.findUnique({ where: { id } }) : null;
  if (id && !existing) return { error: "Post not found." };
  if (existing && !canPublish(user) && existing.authorId !== user.id) return { error: "You can only edit your own articles." };
  if (existing && !canPublish(user) && ["PUBLISHED", "SCHEDULED"].includes(existing.status)) return { error: "This article is live. Ask an editor to make changes." };
  if (["publish", "schedule", "unpublish", "archive", "return"].includes(intent) && !canPublish(user)) return { error: "Only editors can publish." };
  const section = await resolveSection(r.data.category, existing, user);
  if ("error" in section) return section;

  // Byline: editors can credit another staff account, or "Editorial" to keep the name off the site
  // (the real author stays on record). Authors can't change it.
  const byline = canPublish(user) ? optStr(fd, "byline") : null;
  let credit: { authorId?: string; hideAuthor?: boolean } = {};
  if (byline === EDITORIAL_BYLINE) credit = { hideAuthor: true };
  else if (byline) {
    const staff = byline === existing?.authorId || await db.user.findFirst({ where: { id: byline, role: { not: "MEMBER" } }, select: { id: true } });
    if (!staff) return { error: "Choose an author from the list." };
    credit = { authorId: byline, hideAuthor: false };
  }

  const publishAtRaw = str(fd, "publishAt");
  const publishAt = fromLocalInput(publishAtRaw);
  if (intent === "schedule" && (!publishAt || publishAt <= new Date())) return { error: "Choose a future date and time to schedule." };

  let status = existing?.status ?? "DRAFT";
  let publishedAt = existing?.publishedAt ?? null;
  let reviewerId = existing?.reviewerId ?? null;
  const reviewNote = optStr(fd, "reviewNote") ?? existing?.reviewNote ?? null;
  switch (intent) {
    case "draft": break; // keep current status (a live post stays live with the edits)
    case "submit": status = "IN_REVIEW"; break;
    case "publish": status = "PUBLISHED"; publishedAt = publishedAt ?? new Date(); reviewerId = user.id; break;
    case "schedule": status = "SCHEDULED"; publishedAt = publishAt; reviewerId = user.id; break;
    case "unpublish": status = "DRAFT"; break;
    case "archive": status = "ARCHIVED"; break;
    case "return": status = "DRAFT"; reviewerId = user.id; break;
  }

  const slugInput = str(fd, "slug");
  const slug = await uniqueSlug(slugInput || r.data.title || "article", "post", existing?.id);

  const data = {
    ...r.data,
    ...section,
    slug,
    titleDv: optStr(fd, "titleDv"),
    excerpt: optStr(fd, "excerpt"),
    excerptDv: optStr(fd, "excerptDv"),
    bodyDv: optStr(fd, "bodyDv"),
    coverImage: optStr(fd, "coverImage"),
    tags: optStr(fd, "tags"),
    featured: fd.get("featured") === "on" && canPublish(user),
    publishAt,
    status,
    publishedAt,
    reviewerId,
    reviewNote: intent === "return" ? reviewNote : intent === "publish" ? null : reviewNote,
  };

  const post = existing
    ? await db.post.update({ where: { id: existing.id }, data: { ...data, ...credit } })
    : await db.post.create({ data: { ...data, authorId: user.id, ...credit } });

  await audit(user.id, `post_${intent}`, "Post", post.id, post.title || post.titleDv || post.slug);
  revalidateContent();
  const messages: Record<string, string> = {
    draft: "Draft saved.", submit: "Sent to editors for review.", publish: "Published! It's now live on the website.",
    schedule: `Scheduled for ${publishAt?.toLocaleString("en-GB")}.`, unpublish: "Unpublished — moved back to drafts.",
    archive: "Archived.", return: "Returned to the author with your notes.",
  };
  if (!existing) redirect(`/editorial/posts/${post.id}?saved=${intent}`);
  return { ok: true, message: messages[intent] ?? "Saved." };
}

export async function deletePost(fd: FormData) {
  const user = await requireAccess("write", "/editorial");
  const id = str(fd, "id");
  const p = await db.post.findUnique({ where: { id } });
  if (!p) redirect("/editorial/posts");
  if (!canPublish(user) && (p.authorId !== user.id || p.status !== "DRAFT")) redirect(`/editorial/posts/${id}`);
  await db.post.delete({ where: { id } });
  await audit(user.id, "post_delete", "Post", id, p.title);
  revalidateContent();
  redirect("/editorial/posts?deleted=1");
}

// ─── Newsroom columns ───────────────────────────────────────────────

export async function saveColumn(_: EState, fd: FormData): Promise<EState> {
  const user = await requireAccess("publish", "/editorial");
  const id = optStr(fd, "columnId");
  const name = str(fd, "name");
  if (name.length < 3) return { error: "Add a column name (3+ characters)." };
  if (id && !(await db.column.findUnique({ where: { id }, select: { id: true } }))) return { error: "Column not found." };
  // Writers must be staff who can use the editorial portal.
  const writerIds = [...new Set(fd.getAll("writers").map(String))];
  const canWrite = new Set(await staffIdsWithAccess("write"));
  const writers = writerIds.filter((w) => canWrite.has(w)).map((id) => ({ id }));
  const data = {
    name,
    nameDv: optStr(fd, "nameDv"),
    description: optStr(fd, "description"),
    descriptionDv: optStr(fd, "descriptionDv"),
    slug: await uniqueSlug(str(fd, "slug") || name, "column", id ?? undefined),
    active: fd.get("active") === "on",
  };
  const c = id
    ? await db.column.update({ where: { id }, data: { ...data, writers: { set: writers } } })
    : await db.column.create({ data: { ...data, writers: { connect: writers } } });
  await audit(user.id, id ? "column_update" : "column_create", "Column", c.id, c.name);
  revalidateContent();
  if (!id) redirect(`/editorial/columns/${c.id}?saved=1`);
  return { ok: true, message: "Column saved." };
}

/** Only an empty column can be deleted; one with articles is closed instead, so its articles keep their home. */
export async function deleteColumn(fd: FormData) {
  const user = await requireAccess("publish", "/editorial");
  const id = str(fd, "id");
  const c = await db.column.findUnique({ where: { id }, include: { _count: { select: { posts: true } } } });
  if (!c) redirect("/editorial/columns");
  if (c._count.posts > 0) redirect(`/editorial/columns/${id}?inuse=1`);
  await db.column.delete({ where: { id } });
  await audit(user.id, "column_delete", "Column", id, c.name);
  revalidateContent();
  redirect("/editorial/columns");
}

// ─── Campaigns ──────────────────────────────────────────────────────

export async function saveCampaign(_: EState, fd: FormData): Promise<EState> {
  const user = await requireAccess("publish", "/editorial");
  const id = optStr(fd, "id");
  const title = str(fd, "title");
  const summary = str(fd, "summary");
  if (title.length < 3) return { error: "Add a campaign title." };
  if (summary.length < 10) return { error: "Add a one-line summary (10+ characters)." };
  const slug = await uniqueSlug(str(fd, "slug") || title, "campaign", id ?? undefined);
  const featured = fd.get("featured") === "on";
  const data = {
    title, summary, slug,
    titleDv: optStr(fd, "titleDv"), summaryDv: optStr(fd, "summaryDv"),
    body: str(fd, "body"), coverImage: optStr(fd, "coverImage"),
    status: str(fd, "status") || "DRAFT",
    goal: Math.max(1, Number(str(fd, "goal")) || 1000),
    hasPetition: fd.get("hasPetition") === "on",
    petitionAsk: optStr(fd, "petitionAsk"),
    featured,
  };
  if (featured) await db.campaign.updateMany({ where: { featured: true, NOT: id ? { id } : undefined }, data: { featured: false } });
  const c = id ? await db.campaign.update({ where: { id }, data }) : await db.campaign.create({ data });
  await audit(user.id, id ? "campaign_update" : "campaign_create", "Campaign", c.id, c.title);
  revalidateContent();
  if (!id) redirect(`/editorial/campaigns/${c.id}?saved=1`);
  return { ok: true, message: "Campaign saved." };
}

export async function deleteCampaign(fd: FormData) {
  const user = await requireAccess("publish", "/editorial");
  const id = str(fd, "id");
  await db.campaign.delete({ where: { id } });
  await audit(user.id, "campaign_delete", "Campaign", id);
  revalidateContent();
  redirect("/editorial/campaigns");
}

// ─── Events ─────────────────────────────────────────────────────────

export async function saveEvent(_: EState, fd: FormData): Promise<EState> {
  const user = await requireAccess("publish", "/editorial");
  const id = optStr(fd, "id");
  const title = str(fd, "title");
  const startsAt = str(fd, "startsAt");
  if (title.length < 3) return { error: "Add an event title." };
  if (!fromLocalInput(startsAt)) return { error: "Choose a start date and time." };
  const endsAt = str(fd, "endsAt");
  const data = {
    title, titleDv: optStr(fd, "titleDv"),
    description: str(fd, "description"),
    agenda: parseAgenda(String(fd.get("agenda") ?? "")),
    startsAt: fromLocalInput(startsAt) ?? new Date(NaN), endsAt: fromLocalInput(endsAt),
    location: str(fd, "location") || "TBC",
    isOnline: fd.get("isOnline") === "on",
    type: str(fd, "type") || "MEETING",
    visibility: ["MEMBERS", "SELECTED"].includes(str(fd, "visibility")) ? str(fd, "visibility") : "PUBLIC",
    inviteGroups: [...new Set(fd.getAll("inviteGroups").map(String))].filter(isGroupToken),
    inviteMemberIds: [...new Set(fd.getAll("inviteMemberIds").map(String).filter(Boolean))],
    includeInactive: fd.get("includeInactive") === "on",
    capacity: str(fd, "capacity") ? Number(str(fd, "capacity")) : null,
    cpdHours: str(fd, "cpdHours") ? Number(str(fd, "cpdHours")) : null,
    published: fd.get("published") === "on",
    meetingUrl: null as string | null,
  };
  const rawMeet = str(fd, "meetingUrl");
  if (rawMeet) {
    const { cleanMeetingUrl } = await import("@/lib/meetings");
    data.meetingUrl = cleanMeetingUrl(rawMeet);
    if (!data.meetingUrl) return { error: "The meeting link must be a full https:// link, e.g. https://meet.google.com/abc-defg-hij" };
    data.isOnline = true;
  }
  if (data.visibility === "SELECTED" && !data.inviteGroups.length && !data.inviteMemberIds.length) return { error: "Choose who the event is for: tick at least one group or add members." };
  if (data.visibility !== "SELECTED") { data.inviteGroups = []; data.inviteMemberIds = []; }
  const e = id ? await db.event.update({ where: { id }, data }) : await db.event.create({ data });
  await audit(user.id, id ? "event_update" : "event_create", "Event", e.id, e.title);
  // Invitation email: only for a published event, when "Email the invited members" is ticked.
  let mail = "";
  if (fd.get("notify") === "on") {
    if (!e.published) mail = "No email sent: the event isn't published yet.";
    else {
      const r = await emailEventInvitation(e.id);
      await audit(user.id, "event_email", "Event", e.id, r.ok ? `${r.sent} sent, ${r.noEmail} without email` : `failed: ${r.error}`);
      if (r.sent) await db.notification.create({ data: { kind: "event", itemId: e.id, title: e.title, emailSent: r.sent, sentById: user.id, sentByName: user.name } });
      mail = r.skipped ? "No email sent: email isn't set up on this site." : !r.ok ? `The email couldn't be sent (${r.error}).` + (r.sent ? ` ${r.sent} went out before the error.` : "")
        : r.sent ? `Invitation emailed to ${r.sent} member${r.sent === 1 ? "" : "s"}.` + (r.noEmail ? ` ${r.noEmail} have no email address.` : "") : "Nobody to email: none of the invited members has an email address.";
    }
  }
  if (fd.get("notifySms") === "on") {
    const { deliver, notifyItem } = await import("@/lib/notify");
    const item = e.published ? await notifyItem("event", e.id) : null;
    if (!item || item.notYet) mail = [mail, "No SMS sent: the event isn't published yet."].filter(Boolean).join(" ");
    else {
      const r = await deliver({ where: item.where, channels: { email: false, sms: true }, subject: "", paragraphs: [], sms: item.sms!, tag: "event-sms", sentById: user.id });
      await audit(user.id, "event_sms", "Event", e.id, `${r.smsSent} sent, ${r.smsFailed} failed`);
      if (r.smsSent || r.smsFailed) await db.notification.create({ data: { kind: "event", itemId: e.id, title: e.title, smsSent: r.smsSent, smsFailed: r.smsFailed, sentById: user.id, sentByName: user.name } });
      mail = [mail, r.smsSent ? `SMS sent to ${r.smsSent} member${r.smsSent === 1 ? "" : "s"}.${r.smsFailed ? ` ${r.smsFailed} failed (see the SMS log).` : ""}` : r.smsFailed ? `The SMS couldn't be sent (${r.smsFailed} failed, see the SMS log).` : "No SMS sent: none of the invited members has a mobile number (or SMS is switched off)."].filter(Boolean).join(" ");
    }
  }
  revalidateContent();
  if (!id) redirect(`/editorial/events/${e.id}?saved=1${mail ? "&mail=" + encodeURIComponent(mail) : ""}`);
  return { ok: true, message: ["Event saved.", mail].filter(Boolean).join(" ") };
}

export async function deleteEvent(fd: FormData) {
  const user = await requireAccess("publish", "/editorial");
  const id = str(fd, "id");
  await db.event.delete({ where: { id } });
  await audit(user.id, "event_delete", "Event", id);
  revalidateContent();
  redirect("/editorial/events");
}

// ─── Media & resources ──────────────────────────────────────────────

export async function uploadMedia(_: EState, fd: FormData): Promise<EState> {
  const user = await requireAccess("write", "/editorial");
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose at least one image." };
  try {
    for (const f of files) {
      const saved = await saveImage(f);
      await db.media.create({ data: { ...saved, alt: optStr(fd, "alt"), uploadedById: user.id } });
    }
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/editorial/media");
  return { ok: true, message: `${files.length} image${files.length > 1 ? "s" : ""} uploaded.` };
}

export async function deleteMedia(fd: FormData) {
  await requireAccess("publish", "/editorial");
  await db.media.delete({ where: { id: str(fd, "id") } });
  revalidatePath("/editorial/media");
}

/** Add or edit (with an id) a resource: an uploaded document, or a link to another website. */
export async function saveResource(_: EState, fd: FormData): Promise<EState> {
  const user = await requireAccess("publish", "/editorial");
  const id = optStr(fd, "id");
  const old = id ? await db.resource.findUnique({ where: { id } }) : null;
  if (id && !old) return { error: "That item no longer exists." };
  const title = str(fd, "title");
  if (title.length < 3) return { error: "Add a title." };
  const category = str(fd, "category") || "GUIDE";
  if (!RESOURCE_CATEGORIES.some((c) => c.id === category)) return { error: "Choose a category." };
  const isLink = str(fd, "kind") === "link";

  let source: { fileUrl: string; fileSize: number | null } | null = null; // null = keep what's there
  if (isLink) {
    const url = cleanLink(str(fd, "url"));
    if (!url) return { error: "That web address doesn't look right. Copy it from the browser's address bar, e.g. https://example.com/page" };
    if (url !== old?.fileUrl) source = { fileUrl: url, fileSize: null };
  } else {
    const file = fd.get("file");
    if (file instanceof File && file.size > 0) {
      try { const saved = await saveDocument(file); source = { fileUrl: saved.fileUrl, fileSize: saved.size }; } catch (e) { return { error: (e as Error).message }; }
    } else if (!old || isLinkResource(old.fileUrl)) return { error: "Choose a file to upload." };
  }

  const data = { title, description: optStr(fd, "description") ?? null, category, visibility: str(fd, "visibility") === "MEMBERS" ? "MEMBERS" : "PUBLIC" };
  if (old) {
    // A new file or link is a new version: the date shown on the page moves to today.
    await db.resource.update({ where: { id: old.id }, data: { ...data, ...(source ? { ...source, createdAt: new Date() } : {}) } });
    await audit(user.id, "resource_update", "Resource", old.id, title);
    if (source && !isLinkResource(old.fileUrl)) await removeDocument(old.fileUrl).catch((e) => console.error("Old document not deleted:", e));
  }
  const added = old ? null : await db.resource.create({ data: { ...data, ...source! } });
  if (added) await audit(user.id, "resource_create", "Resource", added.id, title);
  revalidatePath("/editorial/resources");
  revalidatePath("/resources");
  if (old) redirect("/editorial/resources?saved=1");
  return { ok: true, message: isLink ? "Link added." : "Document uploaded.", notifyHref: `/editorial/resources/${added!.id}#notify` };
}

export async function updateResourceVisibility(fd: FormData) {
  await requireAccess("publish", "/editorial");
  await db.resource.update({ where: { id: str(fd, "id") }, data: { visibility: str(fd, "visibility") } });
  revalidatePath("/editorial/resources");
}

export async function deleteResource(fd: FormData) {
  const user = await requireAccess("publish", "/editorial");
  const id = str(fd, "id");
  await db.resource.delete({ where: { id } });
  await audit(user.id, "resource_delete", "Resource", id);
  revalidatePath("/editorial/resources");
}

// ─── Photo stories ──────────────────────────────────────────────────

/** Upload one photo for a story (the browser sends them one at a time, already shrunk). */
export async function uploadStoryPhoto(fd: FormData): Promise<{ url?: string; error?: string }> {
  const user = await requireAccess("photoStories", "/editorial");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo." };
  try {
    const saved = await saveImage(file);
    await db.media.create({ data: { ...saved, alt: optStr(fd, "alt"), uploadedById: user.id } });
    return { url: saved.url };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function savePhotoStory(_: EState, fd: FormData): Promise<EState> {
  const user = await requireAccess("photoStories", "/editorial");
  const id = optStr(fd, "id");
  const title = str(fd, "title");
  const date = str(fd, "date");
  const images = [...new Set(fd.getAll("photo").map(String).filter((u) => u.startsWith("/") || u.startsWith("https://")))];
  if (title.length < 3) return { error: "Add a title (3+ characters)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Choose the date of the event." };
  if (!images.length) return { error: "Add at least one photo." };
  const list = await getPhotoStories();
  const root = slugify(str(fd, "slug") || title) || "story";
  let slug = root;
  for (let i = 2; list.some((s) => s.slug === slug && s.id !== id); i++) slug = `${root}-${i}`;
  const cover = images.includes(str(fd, "cover")) ? str(fd, "cover") : images[0];
  const story = {
    id: id ?? `${slug}-${Date.now().toString(36)}`, slug, title, titleDv: optStr(fd, "titleDv") ?? undefined,
    tag: optStr(fd, "tag") ?? undefined, date, summary: optStr(fd, "summary") ?? undefined,
    cover, images: images.filter((u) => u !== cover), published: fd.get("published") === "on",
  };
  await savePhotoStories(id ? list.map((s) => (s.id === id ? story : s)) : [story, ...list]);
  await audit(user.id, id ? "photo_story_update" : "photo_story_create", "PhotoStory", story.id, title);
  revalidateContent();
  if (!id) redirect(`/editorial/photo-stories/${story.id}?saved=1`);
  return { ok: true, message: "Photo story saved." };
}

export async function deletePhotoStory(fd: FormData) {
  const user = await requireAccess("photoStories", "/editorial");
  const id = str(fd, "id");
  await savePhotoStories((await getPhotoStories()).filter((s) => s.id !== id));
  await audit(user.id, "photo_story_delete", "PhotoStory", id);
  revalidateContent();
  redirect("/editorial/photo-stories");
}

// ─── Old website ────────────────────────────────────────────────────

/** Bring the old website's articles and statements into News (one click; skips ones already here). */
export async function importOldWebsiteArticles() {
  const user = await requireAccess("publish", "/editorial");
  const n = await importLegacyPosts(user.id);
  await audit(user.id, "legacy_news_import", "Post", undefined, `${n} article(s)`);
  revalidateContent();
  redirect(`/editorial/posts?imported=${n}`);
}
