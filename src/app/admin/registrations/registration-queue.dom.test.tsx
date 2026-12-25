// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RegistrationQueue } from "./registration-queue";

const actions = vi.hoisted(() => ({
  confirmRegistrationExistingAction: vi.fn(),
  confirmRegistrationNewAction: vi.fn(),
  rejectRegistrationAction: vi.fn(),
}));

vi.mock("./actions", () => actions);

describe("registration queue form submission", () => {
  beforeEach(() => {
    actions.confirmRegistrationNewAction.mockResolvedValue({
      status: "error",
      message: "The selected unit does not fit this person's gender or age group.",
    });
    actions.confirmRegistrationExistingAction.mockResolvedValue({
      status: "error",
      message: "Could not save this entry.",
    });
    actions.rejectRegistrationAction.mockResolvedValue({
      status: "error",
      message: "Could not save this entry.",
    });
  });

  it("keeps the corrected gender and unit selected after an error", async () => {
    render(
      <RegistrationQueue
        registrations={[
          {
            id: "9a7f3805-a54b-4730-9da2-bd90e8a1339d",
            service_group: "adults",
            full_name: "Made Up Person",
            phone: "+2340000099002",
            phone_owner: "self",
            gender: "female",
            birthday: null,
            address: null,
            email: null,
            unit_id: null,
            first_visit_on: null,
            created_at: "2026-12-24T23:30:00Z",
            likely_matches: [],
          },
        ]}
        units={[
          {
            id: "9a7f3805-a54b-4730-9da2-bd90e8a1339e",
            name: "Youth",
            service_group: "adults",
            required_gender: null,
          },
          {
            id: "9a7f3805-a54b-4730-9da2-bd90e8a1339f",
            name: "Men",
            service_group: "adults",
            required_gender: "male",
          },
          {
            id: "9a7f3805-a54b-4730-9da2-bd90e8a13390",
            name: "Women",
            service_group: "adults",
            required_gender: "female",
          },
        ]}
        members={[]}
      />
    );

    fireEvent.change(screen.getByLabelText("Gender"), {
      target: { value: "male" },
    });
    fireEvent.change(screen.getByLabelText("Unit"), {
      target: { value: "9a7f3805-a54b-4730-9da2-bd90e8a1339f" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Confirm as new person" }).closest("form")!
    );

    await screen.findByRole("alert");

    expect((screen.getByLabelText("Gender") as HTMLSelectElement).value).toBe("male");
    expect((screen.getByLabelText("Unit") as HTMLSelectElement).value).toBe(
      "9a7f3805-a54b-4730-9da2-bd90e8a1339f"
    );
    expect((screen.getByLabelText("First visit") as HTMLInputElement).value).toBe(
      "2026-12-25"
    );
    expect(screen.getByText("Received: 25 Dec 2026, 12:30 am (Africa/Lagos)")).toBeTruthy();
    expect(
      screen.getByText("Change this if they first came on another day.")
    ).toBeTruthy();
    expect(actions.confirmRegistrationNewAction).toHaveBeenCalledOnce();
  });
});
