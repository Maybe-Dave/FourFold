// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RegistrationForm } from "./registration-form";

const action = vi.fn();
const text = (name: string) =>
  screen.getByRole("textbox", { name }) as HTMLInputElement;
const type = (name: string, value: string) =>
  fireEvent.change(text(name), { target: { value } });
const send = () =>
  fireEvent.click(screen.getByRole("button", { name: "Send registration" }));

function open() {
  render(
    <RegistrationForm
      action={action}
      serviceGroup="adults"
      submissionId="9a7f3805-a54b-4730-9da2-bd90e8a1339d"
      nameLabel="Full name"
      phoneLabel="Phone"
      anotherHref="/register/adults"
    />
  );
}

function fillRequired() {
  type("Full name", "Made Up Person");
  type("Phone", "+2340000099002");
  fireEvent.click(screen.getByRole("radio", { name: "Male" }));
  fireEvent.click(screen.getByRole("checkbox"));
}

describe("registration form submission", () => {
  beforeEach(() => {
    action.mockReset();
    window.scrollTo = vi.fn();
  });
  afterEach(cleanup);

  it("keeps the selected gender and consent checked after an error", async () => {
    action.mockResolvedValue({ status: "error", message: "Please try again." });
    open();
    fillRequired();
    send();

    await screen.findByRole("alert");

    expect(
      (screen.getByRole("radio", { name: "Male" }) as HTMLInputElement).checked
    ).toBe(true);
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    expect(text("Full name").value).toBe("Made Up Person");
    expect(action).toHaveBeenCalledOnce();
  });

  it("points at the box to fix without sending anything", async () => {
    open();
    type("Full name", "Made Up Person");
    type("Phone", "0803");
    send();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/full phone number/);
    await waitFor(() =>
      expect(document.activeElement).toBe(text("Phone"))
    );
    expect(text("Phone").getAttribute("aria-describedby")).toBe(alert.id);
    expect(action).not.toHaveBeenCalled();
    type("Phone", "0803 123 4567");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sends the three birthday boxes as one date", async () => {
    action.mockResolvedValue({ status: "success", message: "Thank you." });
    open();
    fillRequired();
    type("Day", "3");
    type("Month", "12");
    type("Year", "1990");
    send();
    expect((await screen.findByRole("status")).textContent).toBe("Thank you.");
    expect((action.mock.calls[0][1] as FormData).get("birthday")).toBe(
      "1990-12-03"
    );
  });

  it.each([
    ["3", "", ""],
    ["31", "2", "1990"],
    ["3", "12", "90"],
  ])("refuses the birthday %s/%s/%s", async (day, month, year) => {
    open();
    fillRequired();
    type("Day", day);
    type("Month", month);
    type("Year", year);
    send();
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /whole birthday/
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(text("Day"))
    );
    expect(action).not.toHaveBeenCalled();
  });

  it("keeps every answer when there is no internet", async () => {
    action.mockRejectedValue(new TypeError("Failed to fetch"));
    open();
    fillRequired();
    send();
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /Your answers are still here/
    );
    expect(text("Full name").value).toBe("Made Up Person");
  });
});
