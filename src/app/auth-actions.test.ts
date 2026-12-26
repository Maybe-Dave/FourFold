import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateUser } = vi.hoisted(() => ({ updateUser: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireActiveLogin: vi.fn(async () => ({
    supabase: { auth: { updateUser } },
  })),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

import { updatePasswordAction } from "./auth-actions";

function save(password: string, confirmation = password) {
  const formData = new FormData();
  formData.set("password", password);
  formData.set("confirmation", confirmation);
  return updatePasswordAction({ message: "" }, formData);
}

describe("choosing a password", () => {
  beforeEach(() => {
    updateUser.mockReset();
  });

  it("refuses short and mismatched passwords before Supabase is asked", async () => {
    expect((await save("short")).message).toMatch(/10 characters/);
    expect((await save("made-up-text-1", "made-up-text-2")).message).toMatch(
      /do not match/
    );
    expect(updateUser).not.toHaveBeenCalled();
  });

  it.each([
    ["same_password", /already your password/],
    ["weak_password", /too easy to guess/],
    ["unexpected_failure", /could not be updated/],
  ])("explains %s", async (code, message) => {
    updateUser.mockResolvedValue({ error: { code } });
    expect((await save("made-up-text-1")).message).toMatch(message);
  });

  it("opens Home once the password is saved", async () => {
    updateUser.mockResolvedValue({ error: null });
    await expect(save("made-up-text-1")).rejects.toThrow("REDIRECT:/dashboard");
  });
});
