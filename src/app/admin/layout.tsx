import { LayoutDashboard, UserPlus, ReceiptText, Users, LifeBuoy, Vote, Building2, ShieldCheck, Inbox, Settings, History, KeyRound, Images, Landmark, ToggleRight, MessageSquareText, CreditCard, BarChart3 } from "lucide-react";
import { requirePortal, getCurrentUser } from "@/lib/auth";
import { can, canUseAdmin, canUseEditorial, isAdmin as isAdminUser } from "@/lib/access";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { PortalShell, portalSwitcher, type NavItem } from "@/components/portal-shell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const who = await getCurrentUser();
  if (who && who.role !== "MEMBER" && !canUseAdmin(who) && canUseEditorial(who)) redirect("/editorial");
  const user = await requirePortal("admin", "/admin");
  const isAdmin = isAdminUser(user);
  const canApprove = can(user, "applications");
  const canApproveDues = can(user, "dues");
  const canCases = can(user, "cases");
  const [apps, openCases, msgs, duesWaiting] = await Promise.all([
    db.application.count({ where: { status: "PENDING" } }),
    db.case.count({ where: { status: "OPEN" } }),
    db.contactMessage.count({ where: { handled: false } }),
    canApproveDues ? db.duesSubmission.count({ where: { status: "PENDING" } }) : 0,
  ]);
  const finance: NavItem[] = can(user, "finance") ? [
    { href: "/admin/finance", label: "Financial reports", icon: BarChart3 },
    { href: "/admin/payments", label: "Online payments", icon: CreditCard },
  ] : [];
  const membership: NavItem[] = [
    ...(canApprove ? [{ href: "/admin/applications", label: "Applications", icon: UserPlus, badge: apps }] : []),
    ...(canApproveDues ? [{ href: "/admin/dues", label: "Dues approvals", icon: ReceiptText, badge: duesWaiting }] : []),
    ...(can(user, "members") ? [{ href: "/admin/members", label: "Members", icon: Users }] : []),
    ...(canCases ? [{ href: "/admin/cases", label: "Casework", icon: LifeBuoy, badge: openCases }] : []),
  ];
  const union: NavItem[] = [
    ...(can(user, "elections") ? [{ href: "/admin/elections", label: "Elections", icon: Landmark }, { href: "/admin/ballots", label: "Ballots", icon: Vote }] : []),
    ...(can(user, "unions") ? [{ href: "/admin/affiliates", label: "Workplace unions", icon: Building2 }] : []),
  ];
  const system: NavItem[] = [
    ...(canCases ? [{ href: "/admin/messages", label: "Inbox", icon: Inbox, badge: msgs }] : []),
    ...(can(user, "sms") ? [{ href: "/admin/sms", label: "SMS", icon: MessageSquareText }] : []),
    ...(isAdmin ? [
      { href: "/admin/users", label: "Staff & roles", icon: ShieldCheck },
      { href: "/admin/settings", label: "Site settings", icon: Settings },
    ] : []),
    ...(can(user, "features") ? [{ href: "/admin/features", label: "Pages & features", icon: ToggleRight }] : []),
    ...(can(user, "audit") ? [{ href: "/admin/audit", label: "Audit log", icon: History }] : []),
    ...(can(user, "sitePhotos") ? [{ href: "/admin/photos", label: "Site photos", icon: Images }] : []),
    { href: "/admin/account", label: "My account", icon: KeyRound },
  ];
  const switcher = portalSwitcher(user, "/admin", !!user.member);
  return (
    <PortalShell portal="admin" user={user} switcher={switcher}
      groups={[
        { items: [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true }] },
        { title: "Membership", items: membership },
        ...(finance.length ? [{ title: "Finance", items: finance }] : []),
        ...(union.length ? [{ title: "Union", items: union }] : []),
        { title: "System", items: system },
      ]}>
      {children}
    </PortalShell>
  );
}
