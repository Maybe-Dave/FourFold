"use client";

import { useSyncExternalStore } from "react";
import { applyTheme, readTheme, THEMES, type Theme } from "./theme";

const LABELS: Record<Theme, string> = {
  device: "Same as device",
  light: "Light",
  dark: "Dark",
};

const CHANGED = "fourfold-theme-changed";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

export function ThemeSwitch() {
  const theme = useSyncExternalStore<Theme>(
    subscribe,
    readTheme,
    () => "device"
  );

  return (
    <fieldset className="mt-7">
      <legend className="mb-1 text-lg font-bold">Appearance</legend>
      {THEMES.map((option) => (
        <label key={option}>
          <input
            type="radio"
            name="theme"
            value={option}
            checked={theme === option}
            onChange={() => {
              applyTheme(option);
              window.dispatchEvent(new Event(CHANGED));
            }}
          />
          {LABELS[option]}
        </label>
      ))}
    </fieldset>
  );
}
