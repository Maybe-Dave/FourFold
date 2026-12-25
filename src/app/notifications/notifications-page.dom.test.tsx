// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import NotificationsPage from "./page";

const mocks = vi.hoisted(() => ({
  requireActiveLogin: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireActiveLogin: mocks.requireActiveLogin,
}));

vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw new Error(`REDIRECT:${href}`);
  },
}));

vi.mock("./notifications-forms", () => ({
  MarkReadForm: () => <div>mark-read-form</div>,
  MarkAllReadForm: () => <div>mark-all-read-form</div>,
}));

vi.mock("./push-toggle", () => ({
  PushToggle: () => <div>push-toggle</div>,
}));

vi.mock("@/lib/env", () => ({
  getVapidPublicKey: () => null,
}));

const ID_ONE = "9a7f3805-a54b-4730-9da2-bd90e8a13390";
const ID_TWO = "9a7f3805-a54b-4730-9da2-bd90e8a13391";

function configure(rows: Array<Record<string, unknown>>) {
  mocks.rpc.mockImplementation((name: string) => {
    if (name === "notifications_for_me") {
      return Promise.resolve({ data: rows, error: null });
    }
    return Promise.resolve({ data: null, error: null });
  });
  mocks.requireActiveLogin.mockResolvedValue({
    user: { id: ID_ONE },
    supabase: { rpc: mocks.rpc },
  });
}

describe("notifications page", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists notifications and offers to clear the unread ones", async () => {
    configure([
      {
        id: ID_ONE,
        kind: "absentees",
        title: "Absentees — adults",
        body: "12 people were absent.",
        link: "/welfare",
        send_at: "2026-12-21T11:30:00Z",
        read_at: null,
      },
      {
        id: ID_TWO,
        kind: "event",
        title: "New event: Carol service",
        body: "Carol service on Monday.",
        link: "/events",
        send_at: "2026-12-20T09:00:00Z",
        read_at: "2026-12-20T10:00:00Z",
      },
    ]);

    render(await NotificationsPage());

    expect(await screen.findByText("Absentees — adults")).toBeTruthy();
    expect(screen.getByText("New event: Carol service")).toBeTruthy();
    expect(screen.getByText(/1 unread notification/)).toBeTruthy();
    // The all-clear control and a per-item mark-read (for the one unread) appear.
    expect(screen.getByText("mark-all-read-form")).toBeTruthy();
    expect(screen.getAllByText("mark-read-form").length).toBe(1);
  });

  it("shows an all-caught-up message when nothing is unread", async () => {
    configure([]);
    render(await NotificationsPage());

    expect(await screen.findByText("You are all caught up.")).toBeTruthy();
    expect(screen.getByText("Nothing here yet.")).toBeTruthy();
    expect(screen.queryByText("mark-all-read-form")).toBeNull();
  });
});
