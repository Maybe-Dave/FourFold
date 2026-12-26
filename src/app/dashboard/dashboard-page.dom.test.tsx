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

const THIS_WEEK = {
  birthdays: [{ name: "Made-up Member", date: "2026-12-28" }],
  anniversaries: [],
  duties: [],
};

function configureLogin(roles: Array<{ role: string }> = [{ role: "viewer" }]) {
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

    expect(screen.getByText("Members: 285")).toBeTruthy();
    expect(screen.getByText(/First-timers: 10 \(9 this month\)/)).toBeTruthy();
    expect(screen.getByText("Youth")).toBeTruthy();
    expect(screen.getByText("Choir")).toBeTruthy();
    expect(screen.getByText("Made-up Member — Mon, 28 Dec")).toBeTruthy();
    const link = screen.getByText("Download as Excel") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/api/dashboard/export");
    // A viewer does not see pending approvals or the welfare follow-up link.
    expect(screen.queryByText(/Lists awaiting approval/)).toBeNull();
    expect(screen.queryByText(/People to reach out to/)).toBeNull();
  });

  it("shows pending approvals to an editor and the welfare link to welfare", async () => {
    configureLogin([{ role: "editor" }, { role: "welfare" }]);
    render(await DashboardPage());

    expect(screen.getByText("Lists awaiting approval: 2")).toBeTruthy();
    expect(screen.getByText(/People to reach out to/)).toBeTruthy();
  });
});
