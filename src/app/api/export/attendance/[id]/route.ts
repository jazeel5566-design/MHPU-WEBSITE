import { NextResponse } from "next/server";
import { getPortalUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { can } from "@/lib/access";
import { attendanceList } from "@/lib/event-invites";

/** Attendance list for one event (who joined online, and invited members who didn't). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getPortalUser();
  if (!user || !can(user, "publish")) return new NextResponse("Forbidden", { status: 403 });
  const { id } = await params;
  const a = await attendanceList(id);
  if (!a) return new NextResponse("Not found", { status: 404 });
  const csv = toCsv([
    ["Name", "Membership no.", "Workplace", "Profession", "Joined online", "Joined at"],
    ...a.rows.map((r) => [r.fullName, r.membershipNo, r.employer, r.profession, r.joinedAt ? "Yes" : "No", r.joinedAt ? r.joinedAt.toLocaleString("en-GB") : ""]),
  ]);
  const name = a.event.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "event";
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-attendance.csv"` } });
}
