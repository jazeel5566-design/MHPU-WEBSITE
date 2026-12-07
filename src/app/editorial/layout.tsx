import { LayoutDashboard, FileText, Columns3, Megaphone, CalendarDays, FolderOpen, Images, PenSquare, ClipboardCheck, KeyRound, Camera, NotebookPen } from "lucide-react";
import { requirePortal } from "@/lib/auth";
import { can } from "@/lib/access";
import { db } from "@/lib/db";
import { PortalShell, portalSwitcher } from "@/components/portal-shell";

export default async function EditorialLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePortal("editorial", "/editorial");
  // Staff without writing access (e.g. the Treasurer) come here only for Photo stories and/or Meeting minutes.
  if (!can(user, "write")) {
    return (
      <PortalShell portal="editorial" user={user} switcher={portalSwitcher(user, "/editorial", !!user.member)}
        groups={[{ items: [
          ...(can(user, "photoStories") ? [{ href: "/editorial/photo-stories", label: "Photo stories", icon: Camera }] : []),
          ...(can(user, "minutes") ? [{ href: "/editorial/minutes", label: "Meeting minutes", icon: NotebookPen }] : []),
        ] }]}>
        {children}
      </PortalShell>
    );
  }
  const pub = can(user, "publish");
  const inReview = pub ? await db.post.count({ where: { status: "IN_REVIEW" } }) : 0;
  return (
    <PortalShell
      portal="editorial"
      user={user}
      switcher={portalSwitcher(user, "/editorial", !!user.member)}
      groups={[
        { items: [
          { href: "/editorial", label: "Overview", icon: LayoutDashboard, exact: true },
          { href: "/editorial/posts/new", label: "Write new article", icon: PenSquare, exact: true },
        ] },
        { title: "Content", items: [
          { href: "/editorial/posts", label: "Articles", icon: FileText, exact: true },
          ...(pub ? [
            { href: "/editorial/posts?status=IN_REVIEW", label: "Review queue", icon: ClipboardCheck, badge: inReview, exact: true },
            { href: "/editorial/columns", label: "Columns", icon: Columns3 },
            { href: "/editorial/campaigns", label: "Campaigns", icon: Megaphone },
            { href: "/editorial/events", label: "Events", icon: CalendarDays },
          ] : []),
          ...(can(user, "minutes") ? [{ href: "/editorial/minutes", label: "Meeting minutes", icon: NotebookPen }] : []),
          ...(can(user, "photoStories") ? [{ href: "/editorial/photo-stories", label: "Photo stories", icon: Camera }] : []),
          ...(pub ? [{ href: "/editorial/resources", label: "Documents", icon: FolderOpen }] : []),
          { href: "/editorial/media", label: "Media library", icon: Images },
        ] },
        { title: "Account", items: [{ href: "/editorial/account", label: "My account", icon: KeyRound }] },
      ]}
    >
      {children}
    </PortalShell>
  );
}
