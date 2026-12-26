// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminQrPage from "./page";

const request = vi.hoisted(() => ({ host: "" }));

vi.mock("@/lib/auth", () => ({ requireEditorOrSuperAdmin: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: request.host }),
}));

async function open(host: string, siteUrl: string) {
  request.host = host;
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", siteUrl);
  render(await AdminQrPage());
}

describe("QR codes page", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it("uses the site address and offers printing", async () => {
    await open("fourfold.example.com", "https://fourfold.example.com");
    expect(screen.getByText("fourfold.example.com/register/adults")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print QR codes" })).toBeTruthy();
  });

  it("works on a local copy without the setting, but not for printing", async () => {
    await open("localhost:3000", "");
    expect(
      screen.getByRole("link", { name: /Open form.*for Teens/ }).getAttribute("href")
    ).toBe("http://localhost:3000/register/teens");
    expect(screen.queryByRole("button", { name: "Print QR codes" })).toBeNull();
  });

  it("refuses to guess the address anywhere else", async () => {
    await expect(open("other.example.com", "")).rejects.toThrow(
      "Missing NEXT_PUBLIC_SITE_URL."
    );
  });
});
