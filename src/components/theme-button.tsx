"use client";

import { useSyncExternalStore } from "react";
import { Icon, type IconName } from "./icons";
import {
  announceTheme,
  applyTheme,
  readTheme,
  subscribeTheme,
  type Theme,
} from "./theme";

const NEXT: Record<Theme, Theme> = {
  device: "light",
  light: "dark",
  dark: "device",
};

const ICONS: Record<Theme, IconName> = {
  device: "device",
  light: "sun",
  dark: "moon",
};

const LABELS: Record<Theme, string> = {
  device: "Device",
  light: "Light",
  dark: "Dark",
};

/** One tap moves between the device setting, light and dark. */
export function ThemeButton({
  className = "",
  showLabel = false,
}: {
  className?: string;
  showLabel?: boolean;
}) {
  const theme = useSyncExternalStore<Theme>(
    subscribeTheme,
    readTheme,
    () => "device"
  );
  const next = NEXT[theme];

  return (
    <button
      type="button"
      onClick={() => {
        applyTheme(next);
        announceTheme();
      }}
      className={`flex min-h-12 items-center justify-center gap-3 border-0 bg-transparent p-0 text-ink shadow-none! ${className}`}
    >
      <Icon name={ICONS[theme]} />
      {showLabel ? (
        <span aria-hidden="true" className="hidden font-medium computer:block">
          {LABELS[theme]}
        </span>
      ) : null}
      <span className="sr-only">
        Appearance: {LABELS[theme].toLowerCase()}. Change to{" "}
        {LABELS[next].toLowerCase()}.
      </span>
    </button>
  );
}
