import type { Enums } from "@/lib/supabase/database.types";

export type Role = Enums<"app_role">;

export type SectionId =
  | "home"
  | "attendance"
  | "people"
  | "follow-up"
  | "calendar"
  | "admin";

export type Section = {
  id: SectionId;
  label: string;
  href: string;
  // Every path that belongs to this section, so its menu item stays lit.
  paths: string[];
  pages: Array<{ label: string; href: string }>;
};

export type Navigation = {
  // Everything this login can use, in menu order.
  sections: Section[];
  // The sections with their own place in the phone's bottom bar.
  bar: Section[];
  // The rest, listed on the More page on phones.
  overflow: Section[];
};

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super admin",
  attendance_taker: "Attendance taker",
  editor: "Editor",
  welfare: "Welfare",
  viewer: "Viewer",
};

// This only decides what the menu shows. The database decides what a login
// may read or change.
export function getNavigation({
  roles,
  leadsUnit,
}: {
  roles: readonly Role[];
  leadsUnit: boolean;
}): Navigation {
  const isSuperAdmin = roles.includes("super_admin");
  const canEdit = isSuperAdmin || roles.includes("editor");
  const canFollowUp = isSuperAdmin || roles.includes("welfare") || leadsUnit;

  const home: Section = {
    id: "home",
    label: "Home",
    href: "/dashboard",
    paths: ["/dashboard"],
    pages: [],
  };
  const attendance: Section = {
    id: "attendance",
    label: "Attendance",
    href: "/attendance",
    paths: ["/attendance"],
    pages: [],
  };
  const people: Section = {
    id: "people",
    label: "People",
    href: "/members",
    paths: ["/members", "/admin/registrations", "/admin/qr"],
    pages: canEdit
      ? [
          { label: "Everyone", href: "/members" },
          { label: "Registrations", href: "/admin/registrations" },
          { label: "QR code", href: "/admin/qr" },
        ]
      : [],
  };
  const followUp: Section = {
    id: "follow-up",
    label: "Follow-up",
    href: "/welfare",
    paths: ["/welfare"],
    pages: [],
  };
  const calendar: Section = {
    id: "calendar",
    label: "Calendar",
    href: "/roster",
    paths: ["/roster", "/events"],
    pages: [
      { label: "Roster", href: "/roster" },
      { label: "Events", href: "/events" },
    ],
  };
  const admin: Section = {
    id: "admin",
    label: "Admin",
    href: "/admin/logins",
    paths: ["/admin/logins"],
    pages: [],
  };

  const bar = [home, attendance, people, canFollowUp ? followUp : calendar];
  const overflow = [
    ...(canFollowUp ? [calendar] : []),
    ...(isSuperAdmin ? [admin] : []),
  ];
  return { sections: [...bar, ...overflow], bar, overflow };
}

export function isWithin(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function findSection(
  sections: readonly Section[],
  pathname: string
): Section | undefined {
  return sections.find((section) =>
    section.paths.some((path) => isWithin(pathname, path))
  );
}
