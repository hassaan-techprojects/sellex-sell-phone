"use client";

import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
import { THEME_KEY } from "./theme-script";

export { THEME_KEY };

// The theme lives on <html data-theme>, set before first paint by the script in the root layout.
const listeners = new Set<() => void>();
const read = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private browsing can block storage; the theme still applies for this page.
  }
  listeners.forEach((l) => l());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => "light",
  );
}
