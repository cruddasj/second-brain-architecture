import { storageScope } from "../offline/paths.mjs";

export const palettes = ["Purple", "Blue", "Black", "Silver"];
export const fonts = ["System", "Roboto", "Open Sans", "Lato", "DM Sans"];
const options = { palette: palettes, background: ["Dark", "Light"], font: fonts };
type Setting = keyof typeof options;
const defaults = { palette: "Silver", background: "Dark", font: "Open Sans" };
const keys = {
  palette: `second-brain-palette:${storageScope}`,
  background: `second-brain-background:${storageScope}`,
  font: `second-brain-font:${storageScope}`,
};

// Apply only known values before first paint, even when storage is unavailable.
export const paletteScript = `(() => {
  const defaults = ${JSON.stringify(defaults)};
  const keys = ${JSON.stringify(keys)};
  for (const [setting, choices] of Object.entries(${JSON.stringify(options)})) {
    let saved;
    try { saved = localStorage.getItem(keys[setting]); } catch {}
    document.documentElement.dataset[setting] = choices.includes(saved) ? saved : defaults[setting];
  }
})();`;

export function savedAppearance(setting: Setting) {
  return document.documentElement.dataset[setting] || defaults[setting];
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
