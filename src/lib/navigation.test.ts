import { describe, expect, it } from "vitest";
import { findSection, getNavigation, type Role } from "./navigation";

function labels(roles: Role[], leadsUnit = false) {
  const { bar, overflow } = getNavigation({ roles, leadsUnit });
  return {
    bar: bar.map(({ label }) => label),
    overflow: overflow.map(({ label }) => label),
  };
}

describe("navigation", () => {
  it.each(["viewer", "attendance_taker", "editor"] as const)(
    "gives %s Calendar in the bottom bar and no Follow-up or Admin",
    (role) => {
      expect(labels([role])).toEqual({
        bar: ["Home", "Attendance", "People", "Calendar"],
        overflow: [],
      });
    }
  );

  it("gives welfare and unit leaders Follow-up, with Calendar under More", () => {
    const expected = {
      bar: ["Home", "Attendance", "People", "Follow-up"],
      overflow: ["Calendar"],
    };
    expect(labels(["welfare"])).toEqual(expected);
    expect(labels(["viewer"], true)).toEqual(expected);
  });

  it("gives super admins every section", () => {
    expect(labels(["super_admin"])).toEqual({
      bar: ["Home", "Attendance", "People", "Follow-up"],
      overflow: ["Calendar", "Admin"],
    });
  });

  it("shows registrations and QR codes only to people who can edit", () => {
    const pages = (role: Role) =>
      getNavigation({ roles: [role], leadsUnit: false })
        .sections.find(({ id }) => id === "people")!
        .pages.map(({ href }) => href);
    expect(pages("editor")).toEqual([
      "/members",
      "/admin/registrations",
      "/admin/qr",
    ]);
    expect(pages("viewer")).toEqual([]);
  });

  it("finds the section a page belongs to", () => {
    const { sections } = getNavigation({
      roles: ["super_admin"],
      leadsUnit: false,
    });
    expect(findSection(sections, "/members/new")?.id).toBe("people");
    expect(findSection(sections, "/admin/qr")?.id).toBe("people");
    expect(findSection(sections, "/admin/logins")?.id).toBe("admin");
    expect(findSection(sections, "/events")?.id).toBe("calendar");
    expect(findSection(sections, "/membership")).toBeUndefined();
    expect(findSection(sections, "/account")).toBeUndefined();
  });
});
