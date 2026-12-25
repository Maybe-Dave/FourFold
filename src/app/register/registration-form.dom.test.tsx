// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RegistrationForm } from "./registration-form";

describe("registration form submission", () => {
  it("keeps the selected gender and consent checked after an error", async () => {
    const action = vi.fn(async () => ({
      status: "error" as const,
      message: "Please try again.",
    }));

    render(
      <RegistrationForm
        action={action}
        submissionId="9a7f3805-a54b-4730-9da2-bd90e8a1339d"
        phoneLabel="Phone"
        anotherHref="/register/adults"
      />
    );

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Made Up Person" },
    });
    fireEvent.change(screen.getByLabelText("Phone"), {
      target: { value: "+2340000099002" },
    });
    fireEvent.change(screen.getByLabelText("Gender"), {
      target: { value: "male" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.submit(screen.getByRole("button", { name: "Send registration" }).closest("form")!);

    await screen.findByRole("alert");

    expect((screen.getByLabelText("Gender") as HTMLSelectElement).value).toBe("male");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    expect(action).toHaveBeenCalledOnce();
  });
});
