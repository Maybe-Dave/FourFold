// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeButton } from "./theme-button";
import { THEME_KEY } from "./theme";

const root = document.documentElement;

describe("theme button", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    delete root.dataset.theme;
  });

  it("moves from the device setting to light, then dark, then back", () => {
    render(<ThemeButton />);
    const press = () =>
      fireEvent.click(screen.getByRole("button", { name: /Appearance/ }));

    expect(
      screen.getByRole("button", { name: /Appearance: device/ })
    ).toBeTruthy();

    press();
    expect(root.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");

    press();
    expect(root.dataset.theme).toBe("dark");

    press();
    expect(root.dataset.theme).toBeUndefined();
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("keeps two buttons on the page in step", () => {
    render(
      <>
        <ThemeButton />
        <ThemeButton />
      </>
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: /Appearance/ })[0]!
    );
    expect(
      screen.getAllByRole("button", { name: /Appearance: light/ })
    ).toHaveLength(2);
  });
});
