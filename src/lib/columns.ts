import "server-only";
import { db } from "./db";

/** Columns someone may choose in the article editor: open columns they write for (any open column for
 *  editors and officers), plus the article's current column even if it has closed since. */
export function columnChoices(user: { id: string; role: string }, currentId?: string | null) {
  const mine = user.role === "AUTHOR" ? { writers: { some: { id: user.id } } } : {};
  return db.column.findMany({
    where: { OR: [{ active: true, ...mine }, ...(currentId ? [{ id: currentId }] : [])] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, active: true },
  });
}
