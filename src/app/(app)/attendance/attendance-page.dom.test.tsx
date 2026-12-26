// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AttendancePage from "./page";
import OtherServicePage from "./services/[id]/page";
import AttendanceServicesRedirect from "./services/page";

const mocks = vi.hoisted(() => ({
  requireActiveLogin: vi.fn(),
  serviceOrders: [] as Array<[string, { ascending: boolean }]>,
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

vi.mock("./actions", () => ({
  approveAttendanceListAction: vi.fn(),
  assignAttendanceTakerAction: vi.fn(),
  confirmAttendanceListAction: vi.fn(),
  createServiceAction: vi.fn(),
  reviewAttendanceListAction: vi.fn(),
  reopenAttendanceListAction: vi.fn(),
  saveHeadcountsAction: vi.fn(),
}));

const USER_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13390";
const SERVICE_IDS = {
  friday: "9a7f3805-a54b-4730-9da2-bd90e8a13391",
  sunday: "9a7f3805-a54b-4730-9da2-bd90e8a13392",
  midweek: "9a7f3805-a54b-4730-9da2-bd90e8a13393",
  other: "9a7f3805-a54b-4730-9da2-bd90e8a13394",
};
const LIST_IDS = {
  adults: "9a7f3805-a54b-4730-9da2-bd90e8a13401",
  teens: "9a7f3805-a54b-4730-9da2-bd90e8a13402",
  children: "9a7f3805-a54b-4730-9da2-bd90e8a13403",
};

type TestData = {
  services: Array<Record<string, unknown>>;
  roles: Array<{ role: string }>;
  lists: Array<Record<string, unknown>>;
  dashboardLists: Array<Record<string, unknown>>;
  otherServices: Array<Record<string, unknown>>;
  totals: Array<Record<string, unknown>>;
};

function baseData(): TestData {
  return {
    services: [
      {
        id: SERVICE_IDS.friday,
        service_date: "2026-12-25",
        kind: "friday",
        name: "Friday gathering",
        start_time: "18:30:00",
      },
      {
        id: SERVICE_IDS.sunday,
        service_date: "2026-12-20",
        kind: "sunday",
        name: "Sunday worship",
        start_time: null,
      },
      {
        id: SERVICE_IDS.midweek,
        service_date: "2026-12-18",
        kind: "midweek",
        name: "Midweek service",
        start_time: null,
      },
      {
        id: SERVICE_IDS.other,
        service_date: "2026-12-10",
        kind: "other",
        name: "Community gathering",
        start_time: null,
      },
    ],
    roles: [{ role: "viewer" }],
    lists: [
      {
        id: LIST_IDS.adults,
        service_id: SERVICE_IDS.sunday,
        service_group: "adults",
        status: "submitted",
        taker_id: null,
      },
      {
        id: LIST_IDS.teens,
        service_id: SERVICE_IDS.sunday,
        service_group: "teens",
        status: "approved",
        taker_id: null,
      },
      {
        id: LIST_IDS.children,
        service_id: SERVICE_IDS.sunday,
        service_group: "children",
        status: "open",
        taker_id: null,
      },
    ],
    dashboardLists: [],
    otherServices: [
      {
        service_id: SERVICE_IDS.friday,
        adults: 10,
        teens: null,
        children: 6,
      },
      {
        service_id: SERVICE_IDS.midweek,
        adults: 8,
        teens: 4,
        children: null,
      },
      {
        service_id: SERVICE_IDS.other,
        adults: null,
        teens: null,
        children: null,
      },
    ],
    totals: [
      {
        service_date: "2026-12-20",
        service_group: "teens",
        unit_id: null,
        unit_name: null,
        present_count: 5,
      },
    ],
  };
}

type QueryResult = { data: unknown; error: null };
type QueryBuilder = {
  select(...args: string[]): QueryBuilder;
  eq(column: string, value: string): QueryBuilder | Promise<QueryResult>;
  in(column: string, values: string[]): Promise<QueryResult>;
  maybeSingle(): Promise<QueryResult>;
  range(from: number, to: number): Promise<QueryResult>;
  order(column: string, options: { ascending: boolean }): QueryBuilder;
};

function makeBuilder(data: unknown, table: string): QueryBuilder {
  const result = { data, error: null };
  const builder = {} as QueryBuilder;
  builder.select = () => builder;
  builder.eq = () =>
    table === "login_roles" ? Promise.resolve(result) : builder;
  builder.in = () => Promise.resolve(result);
  builder.maybeSingle = () =>
    Promise.resolve({
      data: Array.isArray(data) ? (data[0] ?? null) : data,
      error: null,
    });
  builder.range = () => Promise.resolve(result);
  builder.order = (column, options) => {
    if (table === "services") mocks.serviceOrders.push([column, options]);
    return builder;
  };
  return builder;
}

function configureLogin(data: TestData) {
  mocks.requireActiveLogin.mockResolvedValue({
    user: { id: USER_ID },
    supabase: {
      from(table: string) {
        const tableData =
          table === "services"
            ? data.services
            : table === "login_roles"
              ? data.roles
              : data.lists;
        return makeBuilder(tableData, table);
      },
      rpc(name: string) {
        const rpcData =
          name === "attendance_dashboard_lists"
            ? data.dashboardLists
            : name === "attendance_other_service_headcounts"
              ? data.otherServices
              : name === "attendance_approved_sunday_totals"
                ? data.totals
                : [];
        return Promise.resolve({ data: rpcData, error: null });
      },
    },
  });
}

describe("attendance service pages", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-26T09:00:00Z"), toFake: ["Date"] });
    mocks.serviceOrders.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("shows all service types together in newest-first order", async () => {
    const data = baseData();
    configureLogin(data);
    render(await AttendancePage({ searchParams: Promise.resolve({}) }));

    const serviceHeadings = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(serviceHeadings).toEqual([
      "Friday gathering",
      "Sunday worship",
      "Midweek service",
      "Community gathering",
    ]);
    expect(
      screen.getByText("Fri 25 Dec, 18:30 · Friday")
    ).toBeTruthy();
    expect(mocks.serviceOrders).toEqual([
      ["service_date", { ascending: false }],
      ["id", { ascending: false }],
    ]);
  });

  it("shows viewer numbers without add or headcount forms or unapproved links", async () => {
    configureLogin(baseData());
    render(await AttendancePage({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByText("Add a service")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add service" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(
      screen.getByText("Adults 10 · Teens not entered · Children 6")
    ).toBeTruthy();
    const sunday = screen.getByRole("heading", { name: "Sunday worship" })
      .parentElement!;
    const [adults, teens, children] = within(sunday)
      .getAllByRole("listitem")
      .filter((item) => item !== sunday);
    expect(
      within(teens).getByRole("link", { name: /Teens.*Approved.*5 present/ })
        .getAttribute("href")
    ).toBe(`/attendance/lists/${LIST_IDS.teens}`);
    expect(adults.textContent).toBe("AdultsNot approved yet");
    expect(within(adults).queryByRole("link")).toBeNull();
    expect(children.textContent).toBe("ChildrenNot approved yet");
    expect(within(children).queryByRole("link")).toBeNull();
  });

  it("shows a taker's open and confirmed assigned lists at the top", async () => {
    const data = baseData();
    data.roles = [{ role: "attendance_taker" }];
    data.lists[0] = {
      ...data.lists[0],
      status: "open",
      taker_id: USER_ID,
    };
    data.dashboardLists = [
      {
        list_id: LIST_IDS.adults,
        service_date: "2026-12-20",
        service_group: "adults",
        list_status: "open",
        taker_id: USER_ID,
      },
      {
        list_id: LIST_IDS.children,
        service_date: "2026-12-20",
        service_group: "children",
        list_status: "confirmed",
        taker_id: USER_ID,
      },
    ];
    configureLogin(data);
    render(await AttendancePage({ searchParams: Promise.resolve({}) }));

    const section = screen.getByRole("heading", { name: "My lists to take" })
      .parentElement!;
    expect(within(section).getByText(/Adults/)).toBeTruthy();
    expect(within(section).getByText(/Children/)).toBeTruthy();
    expect(within(section).getByRole("link", { name: /Adults/ })).toBeTruthy();
  });

  it("lets a viewer open an other-service page without a headcount form", async () => {
    const data = baseData();
    data.roles = [{ role: "viewer" }];
    data.services[0] = {
      ...data.services[0],
      service_date: "2000-01-02",
    };
    configureLogin(data);
    render(
      await OtherServicePage({
        params: Promise.resolve({ id: SERVICE_IDS.friday }),
      })
    );

    expect(screen.getByRole("heading", { name: "Friday gathering" })).toBeTruthy();
    expect(
      screen.getByText("Sunday 2 January 2000, 18:30 · Friday")
    ).toBeTruthy();
    expect(
      screen.getAllByRole("listitem").map(({ textContent }) => textContent)
    ).toEqual(["Adults: 10", "Teens: Not entered", "Children: 6"]);
    expect(screen.getByText("16")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByLabelText(/^Adults/)).toBeNull();
  });

  it("shows at most 20 services and offers an older page", async () => {
    const data = baseData();
    data.services = Array.from({ length: 21 }, (_, index) => ({
      id: `9a7f3805-a54b-4730-9da2-bd90e8a13${String(index).padStart(3, "0")}`,
      service_date: `2026-12-${String(25 - index).padStart(2, "0")}`,
      kind: "other",
      name: `Service ${index + 1}`,
      start_time: null,
    }));
    data.otherServices = [];
    configureLogin(data);
    render(await AttendancePage({ searchParams: Promise.resolve({}) }));

    expect(document.querySelectorAll("main > ul > li")).toHaveLength(20);
    expect(screen.getByRole("link", { name: "Show older" }).getAttribute("href"))
      .toBe("/attendance?offset=20");
  });

  it("redirects the former services page to Attendance", () => {
    expect(() => AttendanceServicesRedirect()).toThrow("REDIRECT:/attendance");
  });
});
