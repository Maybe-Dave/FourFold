// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import WelfareMemberPage from "./people/[memberId]/page";
import WelfarePage from "./page";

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
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (href: string) => {
    throw new Error(`REDIRECT:${href}`);
  },
}));

vi.mock("./welfare-forms", () => ({
  FollowUpNoteForm: () => <p>Private note form</p>,
  FollowUpResultForm: () => <p>Result form</p>,
  ResultButtons: () => <p>Result buttons</p>,
  ReleaseFollowUpForm: () => <p>Release form</p>,
  TakeFollowUpForm: () => <button type="button">I will call</button>,
}));

const USER_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13390";
const MEMBER_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13391";
const UNIT_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13392";
const LIST_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13393";

function configureLogin(
  rpcHandler: (name: string, args?: Record<string, unknown>) => unknown,
  roles: Array<{ role: string }> = [{ role: "viewer" }]
) {
  mocks.rpc.mockImplementation((name: string, args?: Record<string, unknown>) =>
    Promise.resolve({ data: rpcHandler(name, args), error: null })
  );
  mocks.from.mockImplementation((table: string) => ({
    select: () => ({
      eq: () =>
        Promise.resolve({
          data: table === "login_roles" ? roles : [],
          error: null,
        }),
    }),
  }));
  mocks.requireActiveLogin.mockResolvedValue({
    user: { id: USER_ID },
    supabase: {
      rpc: mocks.rpc,
      from: mocks.from,
    },
  });
}

describe("welfare pages", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("passes the chosen unit filter through to the absentee query", async () => {
    configureLogin((name) => {
      if (name === "welfare_units") {
        return [
          {
            unit_id: UNIT_ID,
            unit_name: "Youth",
            service_group: "adults",
          },
        ];
      }
      if (name === "welfare_latest_list") {
        return [{ list_id: LIST_ID, service_date: "2026-12-20", reopened_date: null }];
      }
      if (name === "welfare_list_absentees") {
        return [
          {
            member_id: MEMBER_ID,
            full_name: "Made-up Youth Member",
            unit_name: "Youth",
            phone: "+2348031234567",
            phone_owner: "self",
            category: "urgent",
            suggestion_rank: 1,
            open_follow_up_id: null,
            open_taken_by_name: null,
          },
        ];
      }
      return [];
    });

    render(await WelfarePage({ searchParams: Promise.resolve({ unit: UNIT_ID }) }));

    // The same person can appear in several sections (Suggested and the full
    // absentee list), so assert at least one rendering rather than exactly one.
    expect((await screen.findAllByText("Made-up Youth Member")).length).toBeGreaterThan(0);
    const absenteeCall = mocks.rpc.mock.calls.find(
      ([name]) => name === "welfare_list_absentees"
    );
    expect(absenteeCall?.[1]).toEqual({
      p_list_id: LIST_ID,
      p_unit_id: UNIT_ID,
    });
  });

  it("puts the names this worker took at the top, with a way to call", async () => {
    configureLogin((name) => {
      if (name === "welfare_units") {
        return [{ unit_id: UNIT_ID, unit_name: "Youth", service_group: "adults" }];
      }
      if (name === "welfare_latest_list") {
        return [{ list_id: LIST_ID, service_date: "2026-12-20", reopened_date: null }];
      }
      if (name === "welfare_open_follow_ups") {
        return [
          {
            follow_up_id: "9a7f3805-a54b-4730-9da2-bd90e8a13394",
            member_id: MEMBER_ID,
            full_name: "Taken By Me",
            unit_id: UNIT_ID,
            unit_name: "Youth",
            phone: "+2348031234567",
            phone_owner: "self",
            source_list_id: LIST_ID,
            source_service_date: "2026-12-20",
            taken_by: USER_ID,
            taken_by_name: "Made Up Person",
            taken_at: "2026-12-21T09:00:00Z",
            revision: 2,
          },
        ];
      }
      return [];
    }, [{ role: "welfare" }]);

    render(await WelfarePage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText("Your calls (1)")).toBeTruthy();
    expect(screen.getByText("Taken By Me")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Call Taken By Me on 0803 123 4567" })
        .getAttribute("href")
    ).toBe("tel:+2348031234567");
    expect(screen.getByText("Result buttons")).toBeTruthy();
  });

  it("gives each suggested person a reason and a way to call", async () => {
    configureLogin((name) => {
      if (name === "welfare_units") {
        return [{ unit_id: UNIT_ID, unit_name: "Youth", service_group: "adults" }];
      }
      if (name === "welfare_latest_list") {
        return [{ list_id: LIST_ID, service_date: "2026-12-20", reopened_date: null }];
      }
      if (name === "welfare_list_absentees") {
        return [
          {
            member_id: MEMBER_ID,
            full_name: "Suggested Person",
            unit_name: "Youth",
            phone: "+2348031234567",
            phone_owner: "parent",
            category: "urgent",
            missed_in_a_row: 3,
            attended_before: 7,
            sundays_before: 8,
            suggestion_rank: 1,
            result: null,
            open_follow_up_id: null,
            open_taken_by_name: null,
          },
        ];
      }
      return [];
    }, [{ role: "welfare" }]);

    render(await WelfarePage({ searchParams: Promise.resolve({}) }));

    expect(screen.getAllByText("Urgent").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(
        "Youth · Missed 3 in a row. Came 7 of the 8 Sundays before that."
      ).length
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("link", {
        name: "Call Suggested Person on 0803 123 4567, a parent or guardian's phone",
      }).length
    ).toBeGreaterThan(0);
  });

  it("lets a welfare worker take an absentee who has no suggestion", async () => {
    configureLogin((name) => {
      if (name === "welfare_units") {
        return [
          {
            unit_id: UNIT_ID,
            unit_name: "Youth",
            service_group: "adults",
          },
        ];
      }
      if (name === "welfare_latest_list") {
        return [{ list_id: LIST_ID, service_date: "2026-12-20", reopened_date: null }];
      }
      if (name === "welfare_list_absentees") {
        return [
          {
            member_id: MEMBER_ID,
            full_name: "Unsuggested Absentee",
            unit_name: "Youth",
            phone: "+2348031234567",
            phone_owner: "self",
            category: "check_in",
            suggestion_rank: null,
            result: null,
            open_follow_up_id: null,
            open_taken_by_name: null,
          },
        ];
      }
      return [];
    }, [{ role: "welfare" }]);

    render(await WelfarePage({ searchParams: Promise.resolve({ unit: UNIT_ID }) }));

    // The person has no suggestion and is not long-absent, so the only section
    // that can offer a Take affordance is the full "Everyone absent" list.
    expect(await screen.findByText("Unsuggested Absentee")).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: "I will call" }).length
    ).toBe(1);
  });

  it("does not fetch or expose note data on a unit leader's detail page", async () => {
    configureLogin((name) => {
      if (name === "welfare_member_details") {
        return [
          {
            member_id: MEMBER_ID,
            full_name: "Made-up Youth Member",
            unit_id: UNIT_ID,
            unit_name: "Youth",
            service_group: "adults",
            member_status: "member",
            phone: "+2340000000000",
            phone_owner: "self",
          },
        ];
      }
      if (name === "welfare_member_follow_ups") {
        return [
          {
            follow_up_id: LIST_ID,
            source_service_date: "2026-12-20",
            taken_by: USER_ID,
            taken_by_name: "Made-up Leader",
            taken_at: "2026-12-20T13:00:00Z",
            released_at: null,
            result: null,
            contacted_at: null,
            revision: 0,
          },
        ];
      }
      return [];
    });

    render(await WelfareMemberPage({ params: Promise.resolve({ memberId: MEMBER_ID }) }));

    expect(await screen.findByText("Made-up Youth Member")).toBeTruthy();
    expect(mocks.rpc.mock.calls.some(([name]) => name === "welfare_member_notes")).toBe(
      false
    );
    expect(screen.queryByText("Private note form")).toBeNull();
    expect(screen.queryByText(/note/i)).toBeNull();
  });
});
