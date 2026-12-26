// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DashboardPage from "./page";

const mocks = vi.hoisted(() => ({
  requireActiveLogin: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireActiveLogin: mocks.requireActiveLogin,
}));

vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw new Error(`REDIRECT:${href}`);
  },
}));

const USER_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13390";
const UNIT_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13392";
const DEPT_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13393";

const OVERVIEW = {
  as_of: "2026-12-25",
  total_members: 285,
  total_first_timers: 10,
  first_timers_this_month: 9,
  became_members_this_month: 3,
  pending_approvals: 2,
  sundays: [
    { service_date: "2026-12-20", adults: 120, teens: 50, children: 63, total: 233 },
    { service_date: "2026-12-13", adults: 125, teens: 52, children: 63, total: 240 },
  ],
};

const LIST_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13394";
const MY_LIST = {
  list_id: LIST_ID,
  service_date: "2026-12-27",
  service_group: "adults",
  list_status: "open",
  taker_id: USER_ID,
  pending_registrations: 2,
};

const THIS_WEEK = {
  birthdays: [{ name: "Made-up Member", date: "2026-12-28" }],
  anniversaries: [],
  duties: [],
};

function configureLogin(
  roles: Array<{ role: string }> = [{ role: "viewer" }],
  lists: Array<Record<string, unknown>> = []
) {
  mocks.rpc.mockImplementation((name: string) => {
    switch (name) {
      case "dashboard_overview":
        return Promise.resolve({ data: OVERVIEW, error: null });
      case "dashboard_this_week":
        return Promise.resolve({ data: THIS_WEEK, error: null });
      case "dashboard_sunday_trend":
        return Promise.resolve({ data: OVERVIEW.sundays, error: null });
      case "dashboard_attendance_by_unit":
        return Promise.resolve({
          data: [
            { unit_id: UNIT_ID, unit_name: "Youth", present: 62, members: 78, percent: 79 },
          ],
          error: null,
        });
      case "dashboard_attendance_by_department":
        return Promise.resolve({
          data: [
            {
              department_id: DEPT_ID,
              department_name: "Choir",
              present: 25,
              members: 35,
              percent: 71,
            },
          ],
          error: null,
        });
      case "attendance_other_service_headcounts":
        return Promise.resolve({ data: [], error: null });
      case "attendance_dashboard_lists":
        return Promise.resolve({ data: lists, error: null });
      default:
        return Promise.resolve({ data: [], error: null });
    }
  });
  mocks.from.mockImplementation(() => ({
    select: () => ({
      eq: () => Promise.resolve({ data: roles, error: null }),
    }),
  }));
  mocks.requireActiveLogin.mockResolvedValue({
    user: { id: USER_ID },
    login: { full_name: "Made Up Person" },
    supabase: { rpc: mocks.rpc, from: mocks.from },
  });
}

describe("dashboard page", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the headline figures and the Excel download link to everyone", async () => {
    configureLogin();
    render(await DashboardPage());

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Hello, Made"
    );
    const present = screen.getByText("present on Sun 20 Dec");
    expect(present.previousElementSibling?.textContent).toBe("233");
    expect(screen.getByText("7 fewer than the Sunday before")).toBeTruthy();
    expect(screen.getByText("Members").nextElementSibling?.textContent).toBe("285");
    expect(screen.getByText(/First-timers/).textContent).toMatch(
      /First-timers9 this month/
    );
    expect(screen.getByText("Youth")).toBeTruthy();
    expect(screen.getByText("Choir")).toBeTruthy();
    expect(screen.getByText("Made-up Member — Mon 28 Dec")).toBeTruthy();
    const link = screen.getByText("Download as Excel") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/api/dashboard/export");
    // A viewer has nothing to do and sees no one else's work.
    expect(screen.getByText("Nothing needs you right now.")).toBeTruthy();
    expect(screen.queryByText(/waiting for your approval/)).toBeNull();
    expect(screen.queryByText(/People to reach out to/)).toBeNull();
  });

  it("shows an editor what is waiting, and welfare their follow-ups", async () => {
    configureLogin([{ role: "editor" }, { role: "welfare" }], [MY_LIST]);
    render(await DashboardPage());

    expect(
      screen.getByRole("link", { name: /2 lists are waiting for your approval/ })
        .getAttribute("href")
    ).toBe("/attendance");
    expect(
      screen.getByRole("link", { name: /2 new registrations to check/ })
        .getAttribute("href")
    ).toBe("/admin/registrations");
    expect(screen.getByText(/People to reach out to/)).toBeTruthy();
    // An editor who does not take lists is not asked to take one.
    expect(screen.queryByText(/Take the/)).toBeNull();
    expect(screen.queryByText("Nothing needs you right now.")).toBeNull();
  });

  it("puts the taker's own list first and hides other people's work", async () => {
    configureLogin([{ role: "attendance_taker" }], [
      MY_LIST,
      { ...MY_LIST, list_id: "other", taker_id: "someone-else" },
    ]);
    render(await DashboardPage());

    const first = screen.getAllByRole("link")[0];
    expect(first.textContent).toBe("Take the Adults listSun 27 Dec");
    expect(first.getAttribute("href")).toBe(`/attendance/lists/${LIST_ID}`);
    expect(screen.getAllByText(/Take the/)).toHaveLength(1);
    expect(screen.queryByText(/registrations to check/)).toBeNull();
  });

  it("draws the trend and keeps the numbers readable", async () => {
    configureLogin();
    render(await DashboardPage());

    expect(
      screen.getByRole("img", { name: /last 2 Sundays/ }).getAttribute("aria-label")
    ).toMatch(/lowest 233, highest 240, latest 233/);
    expect(screen.getByText("Show the numbers")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });
});
