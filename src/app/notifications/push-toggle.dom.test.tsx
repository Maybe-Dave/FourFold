// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// The toggle imports the "use server" actions, which pull in server-only; mock
// them so the client component can be rendered in jsdom.
vi.mock("./push-actions", () => ({
  savePushSubscription: vi.fn(),
  removePushSubscription: vi.fn(),
}));

import { PushToggle } from "./push-toggle";

describe("push toggle", () => {
  afterEach(() => {
    cleanup();
  });

  it("tells the user when push is not configured", () => {
    render(<PushToggle vapidPublicKey={null} />);
    expect(screen.getByText(/not set up yet/i)).toBeTruthy();
  });

  it("reports when the browser cannot receive push", async () => {
    // jsdom has no serviceWorker / PushManager, so a configured key still ends
    // up unsupported.
    render(<PushToggle vapidPublicKey="BExampleVapidPublicKey" />);
    expect(
      await screen.findByText(/cannot receive push notifications/i)
    ).toBeTruthy();
  });
});
