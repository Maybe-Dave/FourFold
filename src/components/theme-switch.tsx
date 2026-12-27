"use client";

import { useSyncExternalStore } from "react";
import { Segmented } from "./switch";
import {
  announceTheme,
  applyTheme,
  readTheme,
  subscribeTheme,
  THEMES,
  type Theme,
} from "./theme";

const LABELS: Record<Theme, string> = {
  device: "Device",
  light: "Light",
  dark: "Dark",
};

export function ThemeSwitch() {
  const theme = useSyncExternalStore<Theme>(
    subscribeTheme,
    readTheme,
    () => "device"
  );

  return (
    <section className="mt-8">
      <h2 className="mt-0! mb-2! text-base!">Appearance</h2>
      <Segmented
        name="Appearance"
        value={theme}
        options={THEMES.map((option) => ({
          value: option,
          label: LABELS[option],
        }))}
        onChange={(next) => {
          applyTheme(next);
          announceTheme();
        }}
      />
    </section>
  );
}
