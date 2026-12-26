// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SignOut } from "./sign-out";

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  drafts: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("@/app/auth-actions", () => ({ signOutAction: mocks.signOut }));
vi.mock("@/lib/attendance-device", () => ({
  draftsOnThisDevice: mocks.drafts,
  clearThisDevice: mocks.clear,
}));

const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

describe("sign out", () => {
  afterEach(cleanup);

  it("clears saved lists when nothing is waiting", async () => {
    mocks.drafts.mockResolvedValue([{ changed: false }]);
    render(<SignOut />);
    await press("Sign out");
    expect(mocks.clear).toHaveBeenCalledOnce();
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it("asks before deleting ticks that were not sent", async () => {
    mocks.drafts.mockResolvedValue([{ changed: true }]);
    render(<SignOut />);
    await press("Sign out");
    expect(mocks.clear).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
    await press("Delete ticks and sign out");
    expect(mocks.clear).toHaveBeenCalledOnce();
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });
});
