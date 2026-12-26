// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InviteForm } from "./invite-form";
import { LoginRow } from "./login-row";

const actions = vi.hoisted(() => ({
  inviteLoginAction: vi.fn(),
  resendInviteAction: vi.fn(),
  retryAuthSyncAction: vi.fn(),
  setLoginActiveAction: vi.fn(),
  updateLoginAction: vi.fn(),
}));

vi.mock("./actions", () => actions);

const units = [{ id: "unit-1", name: "Youth" }];
const members = [{ id: "member-1", full_name: "Made Up Member" }];

describe("login forms", () => {
  afterEach(cleanup);

  beforeEach(() => {
    actions.inviteLoginAction.mockResolvedValue({
      status: "error",
      message: "Invitation failed.",
    });
    actions.updateLoginAction.mockResolvedValue({
      status: "error",
      message: "Login could not be saved.",
    });
    actions.resendInviteAction.mockResolvedValue({ status: "", message: "" });
    actions.retryAuthSyncAction.mockResolvedValue({ status: "", message: "" });
    actions.setLoginActiveAction.mockResolvedValue({ status: "", message: "" });
  });

  it("keeps selected invite roles, units, and member after an error", async () => {
    render(<InviteForm units={units} members={members} />);

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Made Up Login" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "login@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Linked member"), {
      target: { value: "member-1" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "editor" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Youth" }));
    fireEvent.submit(
      screen.getByRole("button", { name: "Send invitation" }).closest("form")!
    );

    await screen.findByRole("alert");

    expect((screen.getByLabelText("Linked member") as HTMLSelectElement).value).toBe(
      "member-1"
    );
    expect((screen.getByRole("checkbox", { name: "editor" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: "Youth" }) as HTMLInputElement).checked).toBe(true);
  });

  it.each([
    ["error", "Login could not be saved."],
    ["success", "Login saved."],
  ] as const)(
    "keeps the chosen login roles, units, and member after a %s response",
    async (status, message) => {
      actions.updateLoginAction.mockResolvedValueOnce({ status, message });
      render(
        <LoginRow
          login={{
            login_id: "login-1",
            full_name: "Made Up Login",
            email: "login@example.com",
            member_id: null,
            active: true,
            roles: [],
            unit_ids: [],
          }}
          units={units}
          members={members}
        />
      );

      fireEvent.change(screen.getByLabelText("Linked member"), {
        target: { value: "member-1" },
      });
      fireEvent.click(screen.getByRole("checkbox", { name: "editor" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Youth" }));
      fireEvent.submit(screen.getByRole("button", { name: "Save login" }).closest("form")!);

      await screen.findByText(message);

      expect((screen.getByLabelText("Linked member") as HTMLSelectElement).value).toBe(
        "member-1"
      );
      expect(
        (screen.getByRole("checkbox", { name: "editor" }) as HTMLInputElement).checked
      ).toBe(true);
      expect(
        (screen.getByRole("checkbox", { name: "Youth" }) as HTMLInputElement).checked
      ).toBe(true);
    }
  );
});
