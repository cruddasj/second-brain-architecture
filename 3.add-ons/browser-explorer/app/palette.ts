import { storageScope } from "../offline/paths.mjs";

export const palettes = ["Purple", "Blue", "Amber", "Black", "Silver"];
export const fonts = ["Roboto", "System", "Arial", "Segoe UI", "Verdana", "Trebuchet MS"];
const options = { palette: palettes, background: ["Dark", "Light"], font: fonts };
type Setting = keyof typeof options;
const keys = {
  palette: `second-brain-palette:${storageScope}`,
  background: `second-brain-background:${storageScope}`,
  font: `second-brain-font:${storageScope}`,
};

// Apply only known values before first paint, even when storage is unavailable.
export const paletteScript = `(() => {
  const keys = ${JSON.stringify(keys)};
  for (const [setting, choices] of Object.entries(${JSON.stringify(options)})) {
    let saved;
    try { saved = localStorage.getItem(keys[setting]); } catch {}
    document.documentElement.dataset[setting] = choices.includes(saved) ? saved : choices[0];
  }
})();`;

export function savedAppearance(setting: Setting) {
  return document.documentElement.dataset[setting] || options[setting][0];
}

export function chooseAppearance(setting: Setting, value: string) {
  if (!options[setting].includes(value)) return;
  document.documentElement.dataset[setting] = value;
  try {
    localStorage.setItem(keys[setting], value);
  } catch {
    // Keep the selection for this page even without persistent storage.
  }
}
