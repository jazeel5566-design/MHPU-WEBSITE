"use server";
import { featureOffError } from "@/lib/features-server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { str } from "@/lib/utils";
import { formLimit } from "@/lib/security";
import { getSettings } from "@/lib/settings";
import { joiningFee } from "@/lib/dues";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { livePosts } from "@/lib/content";
import { audience } from "@/lib/audience-server";
import { REACTION_KINDS, VISITOR_COOKIE, takesReactions, reactionsFor, visitorId, type ReactionCounts } from "@/lib/reactions";

/** Hidden field real people never see; bots that fill it get a fake success. */
const isBot = (fd: FormData) => str(fd, "company_website") !== "";
import { saveIdDocument, saveDuesSlip, saveSignature } from "@/lib/storage";
import { matchWorkplaceUnion } from "@/lib/workplace";

export type FormState = { ok?: boolean; error?: string; message?: string };

const email = z.string().trim().toLowerCase().email("Enter a valid email address");

export async function subscribe(_: FormState, fd: FormData): Promise<FormState> {
  { const off = await featureOffError("site.newsletter"); if (off) return { error: off }; }
  if (isBot(fd)) return { ok: true, message: "You're subscribed. Thank you!" };
  const limited = await formLimit("subscribe", 10);
  if (limited) return { error: limited };
  const parsed = email.safeParse(str(fd, "email"));
  if (!parsed.success) return { error: "Enter a valid email address." };
  await db.subscriber.upsert({ where: { email: parsed.data }, update: {}, create: { email: parsed.data } });
  return { ok: true, message: "You're subscribed. Thank you!" };
}

const contactSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name"),
  email,
  phone: z.string().trim().optional(),
  topic: z.string().trim().min(1),
  message: z.string().trim().min(10, "Please tell us a little more (10+ characters)"),
});

export async function sendContact(_: FormState, fd: FormData): Promise<FormState> {
  { const off = await featureOffError("page.contact"); if (off) return { error: off }; }
  if (isBot(fd)) return { ok: true, message: "Message sent. Our team usually replies within two working days." };
  const limited = await formLimit("contact", 5);
  if (limited) return { error: limited };
  const r = contactSchema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: r.error.issues[0].message };
  await db.contactMessage.create({ data: r.data });
  return { ok: true, message: "Message sent. Our team usually replies within two working days." };
}

// Mirrors MHPU's official membership application form (fields, declaration, fees).
const joinSchema = z.object({
  fullName: z.string().trim().min(3, "Enter your full name"),
  address: z.string().trim().min(5, "Enter your present address"),
  country: z.string().trim().min(2, "Enter your country"),
  idNumber: z.string().trim().min(4, "Enter your National ID or passport number"),
  email,
  phone: z.string().trim().min(7, "Enter a phone number we can reach you on"),
  jobTitle: z.string().trim().min(2, "Enter your job / job title"),
  employer: z.string().trim().min(2, "Enter your hospital or company"),
  profession: z.string().optional(),
  professionOther: z.string().trim().max(80, "Keep your profession under 80 characters").optional(),
  atoll: z.string().optional(),
  island: z.string().trim().optional(),
  category: z.string().optional(),
  affiliateId: z.string().optional(),
  referredBy: z.string().trim().optional(),
  declarationDate: z.string().min(1, "Enter the date"),
  consent: z.literal("on", { message: "Please confirm the declaration to continue" }),
});

export async function applyToJoin(_: FormState, fd: FormData): Promise<FormState> {
  { const off = await featureOffError("page.join"); if (off) return { error: off }; }
  if (isBot(fd)) return { ok: true, message: "Thank you|APP-PENDING" };
  const limited = await formLimit("join", 5);
  if (limited) return { error: limited };
  const fields = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));
  const r = joinSchema.safeParse(fields);
  if (!r.success) return { error: r.error.issues[0].message };
  const idFile = fd.get("idFile");
  if (!(idFile instanceof File) || idFile.size === 0) return { error: "Please upload a copy of your National ID or passport." };
  const signature = str(fd, "signature");
  if (!signature) return { error: "Please sign in the signature box before submitting." };
  // Joining payment: the registration fee (plus the first month once dues collection has started), by bank transfer.
  const settings = await getSettings();
  const fee = joiningFee(settings);
  const payByTransfer = !!settings.bankAccountNumber.trim() && fee.total > 0;
  const slip = fd.get("paymentSlip");
  if (payByTransfer && (!(slip instanceof File) || slip.size === 0)) return { error: `Please upload the slip for your MVR ${fee.total} transfer.` };

  const { consent, declarationDate, professionOther, ...data } = r.data;
  // "Other" asks the applicant to say what their profession is; it's stored as "Other: <their words>".
  if (data.profession === "Other") {
    if (!professionOther) return { error: "Please tell us your profession in the box under \"Other\"." };
    data.profession = `Other: ${professionOther}`;
  }
  // Every member comes through a workplace union: required whenever unions are listed on the form.
  const unionCount = await db.affiliate.count({ where: { active: true } });
  // The workplace union is picked automatically from the hospital/company entered.
  // If that workplace has no union, the applicant joins MHPU directly.
  const unions = unionCount ? await db.affiliate.findMany({ where: { active: true }, select: { id: true, name: true, workplace: true, matchNames: true } }) : [];
  data.affiliateId = matchWorkplaceUnion(data.employer, unions)?.id;
  const existing = await db.application.findFirst({ where: { OR: [{ email: data.email }, { idNumber: data.idNumber }], status: "PENDING" } });
  if (existing) return { error: `We already have a pending application for these details (reference ${existing.reference}). We'll be in touch soon.` };
  const member = await db.member.findFirst({ where: { OR: [{ email: data.email }, { idNumber: data.idNumber }] } });
  if (member) return { error: "You appear to be a member already. Try logging in to the member portal." };

  let idDocFile: string, signatureFile: string, paymentSlipFile: string | null = null;
  try {
    idDocFile = await saveIdDocument(idFile);
    signatureFile = await saveSignature(signature);
    if (payByTransfer) paymentSlipFile = await saveDuesSlip(slip as File);
  } catch (e) {
    return { error: (e as Error).message };
  }

  const year = new Date().getFullYear();
  const count = await db.application.count({ where: { reference: { startsWith: `APP-${year}-` } } });
  const reference = `APP-${year}-${String(count + 1).padStart(4, "0")}`;
  await db.application.create({
    data: {
      ...data, reference, idDocFile, signatureFile, consent: consent === "on",
      declarationDate: new Date(declarationDate),
      profession: data.profession || null, atoll: data.atoll || null, island: data.island || null,
      category: data.category || null, referredBy: data.referredBy || null, affiliateId: data.affiliateId || null,
      ...(paymentSlipFile ? {
        paymentSlipFile, paymentReference: str(fd, "paymentReference").slice(0, 60) || null,
        paymentRegistration: fee.registration, paymentDues: fee.dues, paymentMonths: fee.months,
      } : {}),
    },
  });
  revalidatePath("/admin", "layout");
  return { ok: true, message: `${data.fullName.split(" ")[0]}|${reference}` };
}

const signSchema = z.object({
  campaignId: z.string().min(1),
  name: z.string().trim().min(2, "Enter your name"),
  email,
  atoll: z.string().optional(),
  isHealthWorker: z.string().optional(),
});

export async function signPetition(_: FormState, fd: FormData): Promise<FormState> {
  { const off = await featureOffError("page.campaigns"); if (off) return { error: off }; }
  if (isBot(fd)) return { ok: true, message: "Thank you for signing! Share this campaign with your colleagues." };
  const limited = await formLimit("petition", 20);
  if (limited) return { error: limited };
  const r = signSchema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: r.error.issues[0].message };
  const c = await db.campaign.findUnique({ where: { id: r.data.campaignId } });
  if (!c || c.status !== "ACTIVE" || !c.hasPetition) return { error: "This petition is closed." };
  try {
    await db.petitionSignature.create({
      data: { campaignId: c.id, name: r.data.name, email: r.data.email, atoll: r.data.atoll || null, isHealthWorker: r.data.isHealthWorker === "on" },
    });
  } catch {
    return { ok: true, message: "You've already signed — thank you! Now share it with a colleague." };
  }
  revalidatePath(`/campaigns/${c.slug}`);
  return { ok: true, message: "Thank you for signing! Share this campaign with your colleagues." };
}

// ─── Reactions ──────────────────────────────────────────────────────

export type ReactState = { counts?: ReactionCounts; mine?: string | null; error?: string };

/** 👍 / 👎 / ❤️ on a featured or column article. One per browser: a different one replaces it, the same one again removes it. */
export async function reactToPost(postId: string, kind: string): Promise<ReactState> {
  { const off = await featureOffError("site.reactions"); if (off) return { error: off }; }
  if (!(REACTION_KINDS as readonly string[]).includes(kind)) return { error: "Unknown reaction." };
  const post = await db.post.findFirst({ where: { id: postId, ...livePosts(["PUBLIC", "MEMBERS"]) }, select: { id: true, category: true, columnId: true, visibility: true } });
  if (!post || !takesReactions(post)) return { error: "Reactions aren't available on this article." };
  // Members-only articles: only people who can read them may react.
  const a = await audience();
  const membersPost = post.visibility === "MEMBERS" || a.membersNews.includes(post.category) || a.membersOnly.has("page.news");
  if (membersPost && !a.isMember) return { error: "Log in to react to this article." };
  const limited = await formLimit("react", 60);
  if (limited) return { error: "Too many reactions from your connection. Please try again later." };

  let visitor = await visitorId();
  if (!visitor || !/^[a-f0-9]{32}$/.test(visitor)) {
    visitor = randomBytes(16).toString("hex");
    (await cookies()).set(VISITOR_COOKIE, visitor, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 730 });
  }
  const key = { postId_visitor: { postId: post.id, visitor } };
  const current = await db.reaction.findUnique({ where: key, select: { kind: true } });
  if (current?.kind === kind) await db.reaction.delete({ where: key });
  else await db.reaction.upsert({ where: key, update: { kind }, create: { postId: post.id, visitor, kind } });
  return reactionsFor(post.id, visitor);
}
