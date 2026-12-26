// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RosterPage from "./page";

const mocks = vi.hoisted(() => ({
  requireActiveLogin: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireActiveLogin: mocks.requireActiveLogin,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw new Error(`REDIRECT:${href}`);
  },
}));

vi.mock("./roster-forms", () => ({
  AddRosterEntryForm: () => <div>add-duty-form</div>,
  EditRosterEntryForm: () => <div>edit-duty-form</div>,
  RemoveRosterEntryForm: () => <div>remove-duty-form</div>,
  CopyRosterForm: () => <div>copy-roster-form</div>,
}));

const USER_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13390";
const SERVICE_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13391";
const ENTRY_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13392";
const ACTIVITY_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13393";
const PERSON_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13394";

function rosterRow() {
  return {
    service_id: SERVICE_ID,
    service_date: "2026-12-06",
    service_kind: "sunday",
    service_name: "Sunday Service",
    start_time: null,
    entry_id: ENTRY_ID,
    activity_id: ACTIVITY_ID,
    activity_name: "Opening prayer",
    login_id: PERSON_ID,
    login_name: "Made-up Duty Person",
    note: null,
  };
}

function configureLogin(roles: Array<{ role: string }>) {
  mocks.rpc.mockImplementation((name: string) => {
    if (name === "roster_for_month") {
      return Promise.resolve({ data: [rosterRow()], error: null });
    }
    if (name === "admin_list_activities") {
      return Promise.resolve({
        data: [{ id: ACTIVITY_ID, name: "Opening prayer", active: true, sort_order: 1 }],
        error: null,
      });
    }
    return Promise.resolve({ data: [], error: null });
  });
  mocks.from.mockImplementation((table: string) => {
    const data =
      table === "login_roles"
        ? roles
        : table === "logins"
          ? [{ id: PERSON_ID, full_name: "Made-up Duty Person" }]
          : [];
    const builder: Record<string, unknown> = {};
    const result = { data, error: null };
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.order = () => Promise.resolve(result);
    builder.then = (resolve: (value: typeof result) => unknown) => resolve(result);
    return builder;
  });
  mocks.requireActiveLogin.mockResolvedValue({
    user: { id: USER_ID },
    supabase: { rpc: mocks.rpc, from: mocks.from },
  });
}

describe("roster page", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows a service and its duty to a viewer without edit controls", async () => {
    configureLogin([{ role: "viewer" }]);
    render(await RosterPage({ searchParams: Promise.resolve({ year: "2026", month: "12" }) }));

    expect(await screen.findByText("Opening prayer")).toBeTruthy();
    expect(screen.getByText(/Made-up Duty Person/)).toBeTruthy();
    expect(screen.queryByText("add-duty-form")).toBeNull();
    expect(screen.queryByText("remove-duty-form")).toBeNull();
    expect(screen.queryByText("copy-roster-form")).toBeNull();
  });

  it("marks the signed-in person's own duty, and names the month either way", async () => {
    mocks.rpc.mockImplementation((name: string) => {
      if (name === "roster_for_month") {
        return Promise.resolve({
          data: [{ ...rosterRow(), login_id: USER_ID, login_name: "Made Up Person" }],
          error: null,
        });
      }
      return Promise.resolve({ data: [], error: null });
    });
    mocks.from.mockImplementation(() => ({
      select: () => ({
        eq: () => Promise.resolve({ data: [{ role: "viewer" }], error: null }),
      }),
    }));
    mocks.requireActiveLogin.mockResolvedValue({
      user: { id: USER_ID },
      supabase: { rpc: mocks.rpc, from: mocks.from },
    });

    render(await RosterPage({ searchParams: Promise.resolve({ year: "2026", month: "12" }) }));

    expect(await screen.findByText("December 2026")).toBeTruthy();
    expect(screen.getByText("You")).toBeTruthy();
    expect(screen.getByRole("link", { name: "November 2026" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "January 2027" })).toBeTruthy();
  });

  it("shows add, edit, remove and copy controls to an editor", async () => {
    configureLogin([{ role: "editor" }]);
    render(await RosterPage({ searchParams: Promise.resolve({ year: "2026", month: "12" }) }));

    expect(await screen.findByText("add-duty-form")).toBeTruthy();
    expect(screen.getByText("edit-duty-form")).toBeTruthy();
    expect(screen.getByText("remove-duty-form")).toBeTruthy();
    expect(screen.getByText("copy-roster-form")).toBeTruthy();
  });
});
