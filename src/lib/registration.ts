import type { Enums } from "@/lib/supabase/database.types";
import { lagosToday } from "@/lib/dates";

export const REGISTRATION_THANK_YOU =
  "Thank you. Your registration has been received.";
export const REGISTRATION_RETRY_MESSAGE = "Please try again shortly.";

export type RegistrationGroup = Extract<
  Enums<"service_group">,
  "adults" | "teens" | "children"
>;

export type RegistrationValues = {
  submissionId: string;
  serviceGroup: RegistrationGroup;
  fullName: string;
  phone: string;
  gender: Enums<"gender_type">;
  birthday: string | null;
  address: string | null;
  email: string | null;
  phoneOwner: Enums<"phone_owner_type">;
};

export type RegistrationField =
  | "full_name"
  | "phone"
  | "gender"
  | "birthday"
  | "address"
  | "email"
  | "consent";

export type RegistrationFormResult =
  | { kind: "bot" }
  // The field to fix, when the problem belongs to one.
  | { kind: "invalid"; message: string; field?: RegistrationField }
  | { kind: "valid"; values: RegistrationValues };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function value(formData: FormData, key: string): string {
  const field = formData.get(key);
  return typeof field === "string" ? field.trim() : "";
}

export function normalizePhoneNumber(input: string): string | null {
  const compact = input.replace(/[\s-]/g, "");
  if (!/^\+?\d+$/.test(compact)) {
    return null;
  }

  let normalized = compact;
  if (compact.startsWith("+")) {
    normalized = compact;
  } else if (compact.startsWith("0")) {
    if (compact.length !== 11) return null;
    normalized = `+234${compact.slice(1)}`;
  } else if (compact.startsWith("234")) {
    normalized = `+${compact}`;
  } else if (compact.length === 10 && /^[789]/.test(compact)) {
    normalized = `+234${compact}`;
  } else {
    return null;
  }

  return /^\+[1-9]\d{6,14}$/.test(normalized) ? normalized : null;
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function validateRegistrationForm(
  formData: FormData,
  serviceGroup: RegistrationGroup
): RegistrationFormResult {
  if (value(formData, "website")) {
    return { kind: "bot" };
  }

  const submissionId = value(formData, "submission_id");
  const fullName = value(formData, "full_name").replace(/\s+/g, " ");
  const rawPhone = value(formData, "phone");
  const gender = value(formData, "gender");
  const birthday = value(formData, "birthday");
  const address = value(formData, "address");
  const email = value(formData, "email");
  const phone = normalizePhoneNumber(rawPhone);

  if (!UUID_PATTERN.test(submissionId)) {
    return { kind: "invalid", message: "This form has expired. Reload it and try again." };
  }
  if (!fullName) {
    return { kind: "invalid", field: "full_name", message: "Enter a name." };
  }
  if (fullName.length > 160) {
    return {
      kind: "invalid",
      field: "full_name",
      message: "Name must be 160 characters or fewer.",
    };
  }
  if (!phone || rawPhone.length > 30) {
    return {
      kind: "invalid",
      field: "phone",
      message: "Enter a full phone number, such as 0803 123 4567.",
    };
  }
  if (gender !== "male" && gender !== "female") {
    return {
      kind: "invalid",
      field: "gender",
      message: "Choose female or male.",
    };
  }
  if (birthday && (!isCalendarDate(birthday) || birthday < "1900-01-01")) {
    return {
      kind: "invalid",
      field: "birthday",
      message: "Enter the whole birthday, such as 12 3 1990, or leave it empty.",
    };
  }
  if (birthday && birthday > lagosToday()) {
    return {
      kind: "invalid",
      field: "birthday",
      message: "Birthday cannot be in the future.",
    };
  }
  if (address.length > 500) {
    return {
      kind: "invalid",
      field: "address",
      message: "Address must be 500 characters or fewer.",
    };
  }
  if (
    email.length > 254 ||
    (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  ) {
    return {
      kind: "invalid",
      field: "email",
      message: "Enter a full email address, or leave it empty.",
    };
  }
  if (value(formData, "consent") !== "yes") {
    return {
      kind: "invalid",
      field: "consent",
      message: "Tick this box to register.",
    };
  }

  return {
    kind: "valid",
    values: {
      submissionId,
      serviceGroup,
      fullName,
      phone,
      gender,
      birthday: birthday || null,
      address: address || null,
      email: email || null,
      phoneOwner: serviceGroup === "adults" ? "self" : "parent",
    },
  };
}

export function registrationUrls(siteUrl: string): Record<RegistrationGroup, string> {
  const base = new URL(siteUrl);
  if (
    (base.protocol !== "https:" && base.protocol !== "http:") ||
    base.username ||
    base.password
  ) {
    throw new Error("NEXT_PUBLIC_SITE_URL must be an HTTP(S) site URL.");
  }

  return {
    adults: new URL("/register/adults", base).toString(),
    teens: new URL("/register/teens", base).toString(),
    children: new URL("/register/children", base).toString(),
  };
}
