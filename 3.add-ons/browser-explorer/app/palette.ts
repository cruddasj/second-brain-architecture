import { storageScope } from "../offline/paths.mjs";

export const palettes = ["Purple", "Blue", "Amber", "Green", "Rose"];
const key = `second-brain-palette:${storageScope}`;

export function savedPalette() {
  try {
    const saved = localStorage.getItem(key);
    if (saved && palettes.includes(saved)) return saved;
  } catch {
    // Storage can be unavailable in restricted browsers.
  }
  return document.documentElement.dataset.palette || palettes[0];
}

export function choosePalette(value: string) {
  document.documentElement.dataset.palette = value;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Keep the selection for this page even without persistent storage.
  }
}
