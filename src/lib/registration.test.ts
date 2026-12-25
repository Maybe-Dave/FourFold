import { describe, expect, it } from "vitest";
import {
  normalizePhoneNumber,
  registrationUrls,
  validateRegistrationForm,
} from "./registration";
import { lagosToday } from "./dates";

function validForm(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set("submission_id", "9a7f3805-a54b-4730-9da2-bd90e8a1339d");
  formData.set("full_name", "  Ada   Example  ");
  formData.set("phone", "0803 123-4567");
  formData.set("gender", "female");
  formData.set("birthday", "");
  formData.set("address", "");
  formData.set("email", "");
  formData.set("consent", "yes");
  for (const [key, value] of Object.entries(overrides)) {
    formData.set(key, value);
  }
  return formData;
}

describe("registration input helpers", () => {
  it.each([
    ["0803 123-4567", "+2348031234567"],
    ["803-123-4567", "+2348031234567"],
    ["234803 123 4567", "+2348031234567"],
    ["+234 803-123-4567", "+2348031234567"],
    ["+1 202-555-0100", "+12025550100"],
    ["+2340000099002", "+2340000099002"],
  ])("normalizes %s to E.164", (input, expected) => {
    expect(normalizePhoneNumber(input)).toBe(expected);
  });

  it("rejects malformed or incomplete phone numbers", () => {
    expect(normalizePhoneNumber("0803-123")).toBeNull();
    expect(normalizePhoneNumber("202-555-0100")).toBeNull();
    expect(normalizePhoneNumber("+0123456789")).toBeNull();
  });

  it("requires the form fields, consent, and a valid calendar date", () => {
    expect(validateRegistrationForm(validForm(), "adults").kind).toBe("valid");
    expect(
      validateRegistrationForm(validForm({ full_name: "" }), "adults")
    ).toMatchObject({ kind: "invalid" });
    expect(
      validateRegistrationForm(validForm({ consent: "" }), "adults")
    ).toMatchObject({ kind: "invalid" });
    expect(
      validateRegistrationForm(validForm({ birthday: "2025-02-30" }), "adults")
    ).toMatchObject({ kind: "invalid" });
  });

  it("rejects birthdays later than today in Lagos", () => {
    const [year, month, day] = lagosToday().split("-").map(Number);
    const tomorrow = new Date(Date.UTC(year, month - 1, day + 1))
      .toISOString()
      .slice(0, 10);

    expect(
      validateRegistrationForm(validForm({ birthday: tomorrow }), "adults")
    ).toMatchObject({
      kind: "invalid",
      message: "Birthday cannot be in the future.",
    });
  });

  it("assigns the guardian phone owner for teens and children", () => {
    expect(
      validateRegistrationForm(validForm(), "teens")
    ).toMatchObject({ kind: "valid", values: { phoneOwner: "parent" } });
    expect(
      validateRegistrationForm(validForm(), "children")
    ).toMatchObject({ kind: "valid", values: { phoneOwner: "parent" } });
    expect(
      validateRegistrationForm(validForm(), "adults")
    ).toMatchObject({ kind: "valid", values: { phoneOwner: "self" } });
  });

  it("builds QR addresses from the configured site origin", () => {
    expect(registrationUrls("https://fourfold.example.com")).toEqual({
      adults: "https://fourfold.example.com/register/adults",
      teens: "https://fourfold.example.com/register/teens",
      children: "https://fourfold.example.com/register/children",
    });
    expect(registrationUrls("http://localhost:3000/base").adults).toBe(
      "http://localhost:3000/register/adults"
    );
    expect(() => registrationUrls("javascript:alert(1)")).toThrow();
  });
});
