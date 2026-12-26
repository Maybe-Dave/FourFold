import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { verifyOtp, redirect } = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { verifyOtp },
  })),
}));

vi.mock("next/navigation", () => ({ redirect }));

import ConfirmPage from "./page";
import { confirmAction } from "./actions";

describe("/auth/confirm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyOtp.mockResolvedValue({ error: null });
  });

  it("shows a confirmation button without using the token on page open", async () => {
    const page = await ConfirmPage({
      searchParams: Promise.resolve({
        token_hash: "not-used-on-get",
        type: "invite",
      }),
    });
    const html = renderToStaticMarkup(page);

    expect(html).toContain("Continue");
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it.each([
    { error: "invalid" },
    { type: "recovery" },
    { token_hash: "made-up", type: "signup" },
  ])("offers a new link when the link cannot be used: %o", async (params) => {
    const html = renderToStaticMarkup(
      await ConfirmPage({ searchParams: Promise.resolve(params) })
    );

    expect(html).toContain("This link no longer works");
    expect(html).toContain('href="/forgot-password"');
    expect(html).not.toContain("<form");
  });

  it("ignores a submitted next value and redirects to set-password", async () => {
    const formData = new FormData();
    formData.set("token_hash", "confirmed-token");
    formData.set("type", "invite");
    formData.set("next", "/.//evil.com");
    await expect(confirmAction(formData)).rejects.toThrow(
      "REDIRECT:/set-password"
    );

    expect(verifyOtp).toHaveBeenCalledWith({
      token_hash: "confirmed-token",
      type: "invite",
    });
    expect(redirect).toHaveBeenCalledWith("/set-password");
  });

  it("does not accept token types other than invite and recovery", async () => {
    const formData = new FormData();
    formData.set("token_hash", "not-used");
    formData.set("type", "signup");
    formData.set("next", "/set-password");

    await expect(confirmAction(formData)).rejects.toThrow(
      "REDIRECT:/auth/confirm?error=invalid"
    );

    expect(redirect).toHaveBeenCalledWith("/auth/confirm?error=invalid");
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});
