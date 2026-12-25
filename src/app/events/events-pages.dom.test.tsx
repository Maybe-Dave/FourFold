// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventsPage from "./page";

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

vi.mock("./events-forms", () => ({
  CreateEventForm: () => <div>create-event-form</div>,
  CancelEventForm: () => <div>cancel-event-form</div>,
}));

const USER_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13390";
const EVENT_ID = "9a7f3805-a54b-4730-9da2-bd90e8a13391";

function upcomingEvent() {
  return {
    id: EVENT_ID,
    title: "Harvest service",
    details: null,
    place: "Main hall",
    starts_at: "2027-02-01T09:00:00Z",
    ends_at: null,
    for_everyone: true,
    audiences: [] as Array<{ type: "unit" | "department"; name: string }>,
  };
}

function configureLogin(roles: Array<{ role: string }>) {
  mocks.rpc.mockImplementation((name: string) => {
    if (name === "events_for_me") {
      return Promise.resolve({ data: [upcomingEvent()], error: null });
    }
    if (name === "admin_events_list") {
      return Promise.resolve({ data: [], error: null });
    }
    return Promise.resolve({ data: [], error: null });
  });
  mocks.from.mockImplementation((table: string) => {
    const data = table === "login_roles" ? roles : [];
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

describe("events page", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists an upcoming event for any login but hides the create form", async () => {
    configureLogin([{ role: "viewer" }]);
    render(await EventsPage());

    expect(await screen.findByText("Harvest service")).toBeTruthy();
    expect(screen.getByText(/Everyone with a login/)).toBeTruthy();
    expect(screen.queryByText("create-event-form")).toBeNull();
  });

  it("shows the create form to an editor", async () => {
    configureLogin([{ role: "editor" }]);
    render(await EventsPage());

    expect(await screen.findByText("create-event-form")).toBeTruthy();
  });
});
