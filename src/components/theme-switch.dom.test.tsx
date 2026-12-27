// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { THEME_KEY, THEME_SCRIPT } from "./theme";
import { ThemeSwitch } from "./theme-switch";

const root = document.documentElement;

function radio(name: string) {
  return screen.getByRole("radio", { name });
}

function chosen(name: string) {
  return radio(name).getAttribute("aria-checked") === "true";
}

describe("theme switch", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    delete root.dataset.theme;
  });

  it("follows the device until a look is chosen, then remembers it", () => {
    render(<ThemeSwitch />);
    expect(chosen("Device")).toBe(true);

    fireEvent.click(radio("Dark"));
    expect(chosen("Dark")).toBe(true);
    expect(root.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");

    fireEvent.click(radio("Device"));
    expect(root.dataset.theme).toBeUndefined();
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("applies the remembered look before the page is drawn", () => {
    localStorage.setItem(THEME_KEY, "light");
    new Function(THEME_SCRIPT)();
    expect(root.dataset.theme).toBe("light");
  });

  it("ignores a stored value it does not know", () => {
    localStorage.setItem(THEME_KEY, "purple");
    new Function(THEME_SCRIPT)();
    expect(root.dataset.theme).toBeUndefined();
  });
});
