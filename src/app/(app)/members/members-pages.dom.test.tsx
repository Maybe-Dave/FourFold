// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MembersPage from "./page";
import MemberDetailPage from "./[id]/page";

const mocks = vi.hoisted(() => ({
  requireActiveLogin: vi.fn(),
  rpc: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireActiveLogin: mocks.requireActiveLogin,
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ replace: mocks.replace }),
}));

const USER_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13390";
const MEMBER_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13391";
const UNIT_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13392";
const DEPT_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13393";
const LIST_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13394";
const SERVICE_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13395";

const MEMBER = {
  id: MEMBER_ID,
  full_name: "Made-up Member",
  phone: "+2348031234567",
  phone_owner: "self",
  gender: "female",
  birthday: "1990-03-12",
  address: "12 Example Street",
  email: null,
  unit_id: UNIT_ID,
  status: "member",
  inactive_reason: null,
  first_visit_on: "2026-09-06",
  became_member_on: "2026-09-27",
};

// Every call chains freely and ends in { data, error: null }.
function query(data: unknown) {
  const answer = Promise.resolve({ data, error: null });
  const chain: unknown = new Proxy(
    {},
    {
      get(_target, key) {
        if (key === "then") return answer.then.bind(answer);
        if (key === "maybeSingle") {
          return () =>
            Promise.resolve({
              data: Array.isArray(data) ? (data[0] ?? null) : data,
              error: null,
            });
        }
        return () => chain;
      },
    }
  );
  return chain;
}

function configureLogin(roles: Array<{ role: string }>, extra: Record<string, unknown> = {}) {
  const tables: Record<string, unknown> = {
    login_roles: roles,
    units: [{ id: UNIT_ID, name: "Women (FWI)" }],
    departments: [{ id: DEPT_ID, name: "Choir" }],
    titles: [],
    special_dates: [],
    member_departments: [{ department_id: DEPT_ID }],
    members: [MEMBER],
    services: [{ id: SERVICE_ID, service_date: "2026-12-20" }],
    attendance_lists: [
      { id: LIST_ID, service_id: SERVICE_ID, status: "approved" },
    ],
    attendance_marks: [{ list_id: LIST_ID, present: true }],
    ...extra,
  };
  mocks.requireActiveLogin.mockResolvedValue({
    user: { id: USER_ID },
    login: { full_name: "Made Up Person" },
    supabase: {
      rpc: mocks.rpc,
      from: (table: string) => query(tables[table] ?? []),
    },
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the people list", () => {
  it("says how many were found and offers a call link for each one", async () => {
    configureLogin([{ role: "viewer" }]);
    mocks.rpc.mockResolvedValue({ data: [MEMBER], error: null });

    render(await MembersPage({ searchParams: Promise.resolve({ q: "made" }) }));

    expect(screen.getByText("1 person")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /^Made-up Member/ }).getAttribute("href")
    ).toBe(`/members/${MEMBER_ID}`);
    const row = screen.getByRole("link", { name: /^Made-up Member/ });
    expect(row.textContent).toContain("Women (FWI)");
    expect(row.textContent).toContain("Member");
    const call = screen.getByRole("link", {
      name: "Call Made-up Member on 0803 123 4567",
    });
    expect(call.getAttribute("href")).toBe("tel:+2348031234567");
    expect(screen.queryByRole("link", { name: "Add a person" })).toBeNull();
  });

  it("tells an empty search what to try, and lets an editor add a person", async () => {
    configureLogin([{ role: "editor" }]);
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    render(await MembersPage({ searchParams: Promise.resolve({}) }));

    expect(
      screen.getByText("No one found. Check the spelling, or clear the filters.")
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Add a person" }).getAttribute("href")
    ).toBe("/members/new");
  });

  it("searches as the letters are typed, without a button", async () => {
    vi.useFakeTimers();
    configureLogin([{ role: "viewer" }]);
    mocks.rpc.mockResolvedValue({ data: [MEMBER], error: null });

    render(await MembersPage({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByRole("button", { name: "Search" })).toBeNull();
    const box = screen.getByLabelText("Search by name or phone");
    act(() => {
      fireEvent.change(box, { target: { value: "bis" } });
    });
    expect(mocks.replace).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(mocks.replace).toHaveBeenCalledWith("/members?q=bis");
    vi.useRealTimers();
  });

  it("applies a filter the moment it is chosen", async () => {
    configureLogin([{ role: "viewer" }]);
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    render(await MembersPage({ searchParams: Promise.resolve({ q: "bis" }) }));

    act(() => {
      fireEvent.change(screen.getByLabelText("Status"), {
        target: { value: "member" },
      });
    });
    await act(async () => {
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(mocks.replace).toHaveBeenCalledWith("/members?q=bis&status=member");
  });

  it("keeps the filters behind one button until it is pressed", async () => {
    configureLogin([{ role: "viewer" }]);
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    render(await MembersPage({ searchParams: Promise.resolve({}) }));

    const button = screen.getByRole("button", { name: "Filters" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByLabelText("Unit").closest("div")?.className).toContain(
      "hidden"
    );

    await act(async () => {
      fireEvent.click(button);
    });

    expect(
      screen.getByRole("button", { name: "Hide filters" }).getAttribute("aria-expanded")
    ).toBe("true");
    expect(screen.getByLabelText("Unit").closest("div")?.className).toContain(
      "grid"
    );
  });

  it("counts the filters in use on the button", async () => {
    configureLogin([{ role: "viewer" }]);
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    render(
      await MembersPage({
        searchParams: Promise.resolve({ unit: UNIT_ID, status: "member" }),
      })
    );

    expect(screen.getByRole("button", { name: "Filters (2)" })).toBeTruthy();
  });
});

describe("one person's page", () => {
  it("leads with the call button, the unit and the Sundays", async () => {
    configureLogin([{ role: "viewer" }]);

    render(await MemberDetailPage({ params: Promise.resolve({ id: MEMBER_ID }) }));

    expect(
      screen
        .getByRole("link", { name: "Call 0803 123 4567" })
        .getAttribute("href")
    ).toBe("tel:+2348031234567");
    expect(screen.getByText("Women (FWI) · Choir")).toBeTruthy();
    expect(screen.getByText("Came 1 of the last 1 Sunday")).toBeTruthy();
    expect(
      screen.getByRole("img", { name: "Came on all of the last 1 Sundays." })
    ).toBeTruthy();
    expect(screen.getByText("12 March 1990")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
  });

  it("names the Sundays that were missed", async () => {
    configureLogin([{ role: "viewer" }], {
      attendance_marks: [{ list_id: LIST_ID, present: false }],
    });

    render(await MemberDetailPage({ params: Promise.resolve({ id: MEMBER_ID }) }));

    expect(screen.getByText("Came 0 of the last 1 Sunday")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Missed Sun 20 Dec." })).toBeTruthy();
  });

  it("sends an editor to a page of its own to change anything", async () => {
    configureLogin([{ role: "editor" }]);

    render(await MemberDetailPage({ params: Promise.resolve({ id: MEMBER_ID }) }));

    expect(
      screen.getByRole("link", { name: "Edit" }).getAttribute("href")
    ).toBe(`/members/${MEMBER_ID}/edit`);
    expect(screen.queryByLabelText("Full name")).toBeNull();
  });
});
