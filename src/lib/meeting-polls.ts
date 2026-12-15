import { readMinutes, type Minutes } from "@/lib/minutes";

/*
 * Votes taken during a meeting (MeetingPoll). Only members who joined the meeting through the website
 * can vote, once each. The poll keeps a count per choice; who chose what is never stored.
 * Closed votes show in the minutes under the agenda item with the same title.
 */

export const DEFAULT_CHOICES = ["For", "Against", "Abstain"];
export const MAX_CHOICES = 8;

export type PollResult = { id: string; question: string; itemTitle: string | null; options: string[]; counts: number[]; outcome: string | null; closedAt: Date | null };

export const OUTCOME_LABEL: Record<string, string> = { PASSED: "Passed", NOT_PASSED: "Not passed" };

export const total = (p: { counts: number[] }) => p.counts.reduce((a, b) => a + b, 0);

const key = (t: string) => t.trim().toLowerCase();

/** Closed polls matched to the minutes' agenda items by title; the rest are listed separately. */
export function pollsByItem(m: Minutes, polls: PollResult[]) {
  const byItem = new Map<number, PollResult[]>();
  const other: PollResult[] = [];
  for (const p of polls) {
    const i = p.itemTitle ? m.items.findIndex((it) => key(it.title) === key(p.itemTitle!)) : -1;
    if (i >= 0) byItem.set(i, [...(byItem.get(i) ?? []), p]);
    else other.push(p);
  }
  return { byItem, other };
}

/** "For 12 · Against 3 · Abstain 1 (16 votes) · Passed" */
export function pollSummary(p: PollResult) {
  const n = total(p);
  return `${p.options.map((o, i) => `${o} ${p.counts[i] ?? 0}`).join(" · ")} (${n} vote${n === 1 ? "" : "s"})${p.outcome ? ` · ${OUTCOME_LABEL[p.outcome] ?? p.outcome}` : ""}`;
}

/** Choices typed one per line (blank → For / Against / Abstain). */
export function parseChoices(raw: string): string[] | null {
  const list = [...new Set(raw.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim().slice(0, 100)).filter(Boolean))];
  if (!list.length) return DEFAULT_CHOICES;
  if (list.length < 2 || list.length > MAX_CHOICES) return null;
  return list;
}

/** Members marked present in the saved minutes (people who came in person are added there by staff). */
export function presentMemberIds(minutesData: unknown): string[] {
  const m = readMinutes(minutesData);
  return m ? m.present.map((p) => p.memberId).filter((x): x is string => !!x) : [];
}
