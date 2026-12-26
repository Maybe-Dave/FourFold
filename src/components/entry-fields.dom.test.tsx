// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PasswordField } from "./entry-fields";

it("shows and hides the password without changing what was typed", () => {
  render(<PasswordField label="Password" name="password" />);
  const input = screen.getByLabelText("Password", { selector: "input" });
  fireEvent.change(input, { target: { value: "typed-text" } });

  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(input).toMatchObject({ type: "text", value: "typed-text" });

  fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(input).toMatchObject({ type: "password", value: "typed-text" });
});
