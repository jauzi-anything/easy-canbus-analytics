// Theme application helper (FR-69, FR-61).
import type { Settings } from "../core/model";

let currentPref: Settings["theme"] = "light";

export function resolvedTheme(pref: Settings["theme"] = currentPref): "light" | "dark" {
  if (pref === "dark") return "dark";
  if (pref === "light") return "light";
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) return "dark";
  return "light";
}

export function applyTheme(pref: Settings["theme"]): void {
  currentPref = pref;
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = resolvedTheme(pref);
}

if (typeof window !== "undefined" && window.matchMedia) {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (currentPref === "system") applyTheme("system");
  });
}
