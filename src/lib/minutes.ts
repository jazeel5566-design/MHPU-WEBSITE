import { z } from "zod";

/*
 * Meeting minutes in sections. Saved as JSON on Event.minutesData, with a plain-text copy in Event.minutes
 * (older minutes are only plain text; they are shown as they were written).
 */

const line = (max: number) => z.string().trim().max(max);

export const MinutesSchema = z.object({
  present: z.array(z.object({
    memberId: z.string().max(40).optional(),
    name: line(200).min(1),
    no: line(40).optional(),
    online: z.boolean().optional(), // joined through the website's Join button
  })).max(2000),
  othersPresent: line(5000), // guests, staff who aren't members
  apologies: line(5000),
  items: z.array(z.object({
    title: line(300),
    notes: line(20000),
    added: z.boolean(), // not on the agenda set before the meeting
  })).max(100),
  decisions: z.array(z.object({
    text: line(3000),
    item: z.number().int().min(0).max(99).nullable(), // which agenda item, by position
  })).max(200),
  other: line(20000),
});

export type Minutes = z.infer<typeof MinutesSchema>;

export const EMPTY_MINUTES: Minutes = { present: [], othersPresent: "", apologies: "", items: [], decisions: [], other: "" };

/** Read saved minutes; null when there are none in sections (older plain-text minutes). */
export function readMinutes(data: unknown): Minutes | null {
  if (!data) return null;
  const r = MinutesSchema.safeParse(data);
  return r.success ? r.data : null;
}

/** Drop empty rows; keep decisions pointing at the right item after empty items are removed. */
export function cleanMinutes(m: Minutes): Minutes {
  const keep = m.items.map((i) => !!(i.title || i.notes));
  const newIndex = keep.reduce<number[]>((acc, k, i) => { acc[i] = keep.slice(0, i).filter(Boolean).length; return acc; }, []);
  const seen = new Set<string>();
  return {
    present: m.present.filter((p) => { const k = p.memberId ?? `name:${p.name.toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true; }),
    othersPresent: m.othersPresent,
    apologies: m.apologies,
    items: m.items.filter((_, i) => keep[i]).map((i) => ({ ...i, title: i.title || "Untitled item" })),
    decisions: m.decisions.filter((d) => d.text).map((d) => ({ ...d, item: d.item !== null && keep[d.item] ? newIndex[d.item] : null })),
    other: m.other,
  };
}

export const hasContent = (m: Minutes) =>
  m.items.some((i) => i.notes) || m.decisions.length > 0 || m.other.length > 0;

export const itemLabel = (m: Minutes, i: number) => `${i + 1}. ${m.items[i]?.title ?? ""}`;

/** Plain-text version (kept in Event.minutes). */
export function minutesText(m: Minutes): string {
  const out: string[] = [];
  out.push("ATTENDANCE");
  out.push(`Present (${m.present.length}): ${m.present.length ? m.present.map((p) => p.name + (p.no ? ` (${p.no})` : "")).join(", ") : "none recorded"}`);
  if (m.othersPresent) out.push(`Also present: ${m.othersPresent}`);
  if (m.apologies) out.push(`Apologies: ${m.apologies}`);
  out.push("", "AGENDA");
  m.items.forEach((it, i) => {
    out.push(`${i + 1}. ${it.title}${it.added ? " (added at the meeting)" : ""}`);
    if (it.notes) out.push(it.notes);
    out.push("");
  });
  if (!m.items.length) out.push("No agenda items.", "");
  out.push("DECISIONS");
  if (m.decisions.length) m.decisions.forEach((d, i) => out.push(`${i + 1}. ${d.text}${d.item !== null && m.items[d.item] ? ` [item ${d.item + 1}]` : ""}`));
  else out.push("No decisions recorded.");
  if (m.other) out.push("", "OTHER NOTES", m.other);
  return out.join("\n").trim();
}

/** Agenda typed one item per line in the event form. */
export function parseAgenda(raw: string): string[] {
  return raw.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim().slice(0, 300)).filter(Boolean).slice(0, 50);
}
