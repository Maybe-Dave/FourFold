// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RegistrationQueue } from "./registration-queue";

const actions = vi.hoisted(() => ({
  confirmRegistrationExistingAction: vi.fn(),
  confirmRegistrationNewAction: vi.fn(),
  rejectRegistrationAction: vi.fn(),
}));

vi.mock("./actions", () => actions);

const person = {
  id: "9a7f3805-a54b-4730-9da2-bd90e8a1339d",
  service_group: "adults" as const,
  full_name: "Made Up Person",
  phone: "+2340000099002",
  phone_owner: "self" as const,
  gender: "female" as const,
  birthday: null,
  address: null,
  email: null,
  unit_id: null,
  first_visit_on: null,
  created_at: "2026-12-24T23:30:00Z",
  likely_matches: [],
};
const second = {
  ...person,
  id: "9a7f3805-a54b-4730-9da2-bd90e8a13391",
  full_name: "Second Person",
};
const MEN = "9a7f3805-a54b-4730-9da2-bd90e8a1339f";
const units = [
  {
    id: "9a7f3805-a54b-4730-9da2-bd90e8a1339e",
    name: "Youth",
    service_group: "adults" as const,
    required_gender: null,
  },
  {
    id: MEN,
    name: "Men",
    service_group: "adults" as const,
    required_gender: "male" as const,
  },
  {
    id: "9a7f3805-a54b-4730-9da2-bd90e8a13390",
    name: "Women",
    service_group: "adults" as const,
    required_gender: "female" as const,
  },
];
const member = {
  id: "9a7f3805-a54b-4730-9da2-bd90e8a13392",
  full_name: "Made-Up Persón",
  phone: "+2340000099002",
  gender: "female" as const,
  status: "member" as const,
  unit_id: units[0].id,
};
const radio = (name: string) =>
  screen.getByRole("radio", { name, hidden: true }) as HTMLInputElement;
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("registration queue form submission", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn();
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
      <RegistrationQueue registrations={[person]} units={units} members={[]} />
    );

    expect(screen.queryByRole("radio", { name: "Men" })).toBeNull();
    fireEvent.click(radio("Male"));
    fireEvent.click(radio("Men"));
    press("Add as a new person");

    await screen.findByRole("alert");

    expect(radio("Male").checked).toBe(true);
    expect(radio("Men").checked).toBe(true);
    expect((screen.getByLabelText(/^First visit/) as HTMLInputElement).value).toBe(
      "2026-12-25"
    );
    expect(screen.getByText("25 Dec 2026, 12:30 am")).toBeTruthy();
    expect(
      screen.getByText("Change this if they first came on another day.")
    ).toBeTruthy();
    expect(actions.confirmRegistrationNewAction).toHaveBeenCalledOnce();
    const sent = actions.confirmRegistrationNewAction.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(sent)).toEqual({
      registration_id: person.id,
      unit_id: MEN,
      first_visit_on: "2026-12-25",
      full_name: "Made Up Person",
      phone: "+2340000099002",
      phone_owner: "self",
      gender: "male",
      birthday: "",
      address: "",
      email: "",
    });
  });

  it("drops a unit that no longer fits the corrected gender", () => {
    render(
      <RegistrationQueue registrations={[person]} units={units} members={[]} />
    );
    fireEvent.click(radio("Women"));
    fireEvent.click(radio("Male"));
    press("Add as a new person");
    expect(screen.getByRole("alert").textContent).toBe("Choose a unit first.");
    expect(actions.confirmRegistrationNewAction).not.toHaveBeenCalled();
  });

  it("moves to the next person after one is added", async () => {
    actions.confirmRegistrationNewAction.mockResolvedValue({
      status: "success",
      message: "added as a new person.",
    });
    render(
      <RegistrationQueue
        registrations={[person, second]}
        units={units}
        members={[]}
      />
    );
    expect(screen.getByText("1 of 2 people to check")).toBeTruthy();
    fireEvent.click(radio("Youth"));
    press("Add as a new person");

    expect(await screen.findByRole("heading", { name: "Second Person" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe(
      "Made Up Person: added as a new person."
    );
    expect(screen.queryByRole("heading", { name: "Made Up Person" })).toBeNull();
    expect(radio("Youth").checked).toBe(false);
  });

  it("asks once more before linking a similar member", async () => {
    render(
      <RegistrationQueue
        registrations={[{ ...person, likely_matches: [member] }]}
        units={units}
        members={[member]}
      />
    );
    expect(screen.getByText(/Same phone/)).toBeTruthy();
    press("Same person");
    expect(actions.confirmRegistrationExistingAction).not.toHaveBeenCalled();
    press("Yes, link them");
    await waitFor(() =>
      expect(actions.confirmRegistrationExistingAction).toHaveBeenCalledOnce()
    );
    const sent = actions.confirmRegistrationExistingAction.mock
      .calls[0][1] as FormData;
    expect(sent.get("member_id")).toBe(member.id);
    expect(sent.get("registration_id")).toBe(person.id);
  });

  it("finds any member by name without accents, or by phone", () => {
    render(
      <RegistrationQueue
        registrations={[person]}
        units={units}
        members={[member, { ...member, id: "other", full_name: "Zed", phone: "+2348031234567" }]}
      />
    );
    press("Find a member");
    const search = screen.getByRole("textbox", {
      name: "Find a member by name or phone",
    });
    fireEvent.change(search, { target: { value: "person" } });
    expect(screen.getByText("Made-Up Persón")).toBeTruthy();
    expect(screen.queryByText("Zed")).toBeNull();
    fireEvent.change(search, { target: { value: "0803 123" } });
    expect(screen.getByText("Zed")).toBeTruthy();
    expect(screen.queryByText("Made-Up Persón")).toBeNull();
  });

  it("asks once more before rejecting, and keeps the entry when offline", async () => {
    actions.rejectRegistrationAction.mockRejectedValue(new TypeError("offline"));
    render(
      <RegistrationQueue registrations={[person]} units={units} members={[]} />
    );
    press("Reject");
    expect(actions.rejectRegistrationAction).not.toHaveBeenCalled();
    press("Yes, reject");
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /Check your internet/
    );
    expect(screen.getByRole("heading", { name: "Made Up Person" })).toBeTruthy();
  });
});
