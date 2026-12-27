export const THEMES = ["device", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_KEY = "fourfold-theme";

// Runs before the page is drawn, so a dark screen never flashes white.
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

// Any part of the page can ask to be redrawn when the choice changes.
export const THEME_CHANGED = "fourfold-theme-changed";

export function subscribeTheme(onChange: () => void): () => void {
  window.addEventListener(THEME_CHANGED, onChange);
  return () => window.removeEventListener(THEME_CHANGED, onChange);
}

export function announceTheme(): void {
  window.dispatchEvent(new Event(THEME_CHANGED));
}

export function readTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  return value === "light" || value === "dark" ? value : "device";
}

export function applyTheme(theme: Theme): void {
  if (theme === "device") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === "device") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage can be blocked. The choice then lasts until the page reloads.
  }
}
