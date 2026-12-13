import { storageScope } from "../offline/paths.mjs";

export const palettes = ["Purple", "Blue", "Amber", "Green", "Rose", "Black", "Silver"];
const key = `second-brain-palette:${storageScope}`;

// Run synchronously in the static document head, before the first paint.
// Only build-time constants enter the script. The stored value stays data.
export const paletteScript = `(() => {
  const palettes = ${JSON.stringify(palettes)};
  let palette = palettes[0];
  try {
    const saved = localStorage.getItem(${JSON.stringify(key)});
    if (palettes.includes(saved)) palette = saved;
  } catch {}
  document.documentElement.dataset.palette = palette;
})();`;

export function savedPalette() {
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
