import "server-only";
import { cookies } from "next/headers";
import { db } from "./db";

export const REACTION_KINDS = ["LIKE", "DISLIKE", "HEART"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];
export type ReactionCounts = Record<ReactionKind, number>;

/** A random id for this browser, so it gets one reaction per article. Not linked to a person. */
export const VISITOR_COOKIE = "mhpu_vid";

/** Reactions are offered on featured articles and column articles. */
export const takesReactions = (post: { category: string; columnId: string | null }) => post.category === "FEATURE" || !!post.columnId;

export async function visitorId() {
  return (await cookies()).get(VISITOR_COOKIE)?.value ?? null;
}

/** Public counts for an article, plus this browser's own reaction (if any). */
export async function reactionsFor(postId: string, visitor?: string | null) {
  visitor ??= await visitorId();
  const [groups, mine] = await Promise.all([
    db.reaction.groupBy({ by: ["kind"], where: { postId }, _count: true }),
    visitor ? db.reaction.findUnique({ where: { postId_visitor: { postId, visitor } }, select: { kind: true } }) : null,
  ]);
  const counts: ReactionCounts = { LIKE: 0, DISLIKE: 0, HEART: 0 };
  for (const g of groups) if (g.kind in counts) counts[g.kind as ReactionKind] = g._count;
  return { counts, mine: (mine?.kind as ReactionKind | undefined) ?? null };
}
