import type { Prisma } from "@prisma/client";

const ci = "insensitive" as const;

/**
 * Admin member search. A membership number can be typed any way ("28", "0028", "mhpu 28",
 * "MHPU-0028") and finds that member exactly. Otherwise every word must match somewhere
 * (name, number, union number, email, phone, ID card, workplace), so "Ahmed Ziyad" also
 * finds "Ahmed Mohamed Ziyad".
 */
export function memberSearchWhere(raw: string | undefined): Prisma.MemberWhereInput {
  const q = (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  if (!q) return {};

  const num = q.match(/^(?:mhpu)?[\s-]*0*(\d{1,4})$/i);
  if (num) return { membershipNo: { equals: `MHPU-${num[1].padStart(4, "0")}`, mode: ci } };

  const words = q.split(" ").slice(0, 8);
  return {
    AND: words.map((w) => ({
      OR: [
        { fullName: { contains: w, mode: ci } },
        { membershipNo: { contains: w, mode: ci } },
        { unionMemberNo: { contains: w, mode: ci } },
        { email: { contains: w, mode: ci } },
        { phone: { contains: w, mode: ci } },
        { idNumber: { contains: w, mode: ci } },
        { employer: { contains: w, mode: ci } },
      ],
    })),
  };
}
