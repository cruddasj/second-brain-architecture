import type { NextConfig } from "next";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

// Some static hosts return a successful but empty response for separate font
// requests. Embed the icon faces and Latin text faces before CSS hashing.
// Keep other Unicode subsets on demand for a smaller initial download.
const fontSheets = [
  "@fortawesome/fontawesome-free/css/solid.min.css",
  "@fortawesome/fontawesome-free/css/regular.min.css",
  "@fontsource-variable/roboto/index.css",
  "@fontsource-variable/open-sans/index.css",
  "@fontsource/lato/400.css",
  "@fontsource/lato/700.css",
  "@fontsource-variable/dm-sans/index.css",
];
const fontCss = fontSheets.map(sheet => {
  const file = path.join("node_modules", sheet);
  return fs.readFileSync(file, "utf8").replace(/url\(([^)]+)\)/g, (_, url: string) => {
    const font = path.join(path.dirname(file), url);
    if (!/(?:fa-(?:solid|regular)-\d+|-latin-(?:wght|400|700)-normal)\.woff2$/.test(font)) {
      return `url(../${font.split(path.sep).join("/")})`;
    }
    const data = fs.readFileSync(font);
    if (data.toString("ascii", 0, 4) !== "wOF2") throw new Error(`Invalid font: ${font}`);
    return `url(data:font/woff2;base64,${data.toString("base64")})`;
  });
}).join("\n");
fs.mkdirSync(".cache", { recursive: true });
if (!fs.existsSync(".cache/fonts.css") || fs.readFileSync(".cache/fonts.css", "utf8") !== fontCss) {
  fs.writeFileSync(".cache/fonts.css", fontCss);
}

const pluginRoot = path.resolve(process.cwd(), "../../1.plugins");
const registry = JSON.parse(fs.readFileSync(path.join(pluginRoot, "plugin-registry.json"), "utf8"));
const plugin = registry.plugins.find((item: { id: string }) => item.id === "befe7498-69c4-4f09-913d-9b36830a9882");
const candidate = plugin && path.join(pluginRoot, plugin.path, "browser-explorer/adapter.mjs");
const adapter = candidate && fs.existsSync(candidate) ? candidate : path.resolve("offline/adapter.mjs");

// Stamp the application at build time, independently of the connected notes.
function git(...args: string[]) {
  return spawnSync("git", args, { encoding: "utf8" }).stdout?.trim() || "";
}
const revision = git("log", "-1", "--format=%H", "--", ".");
const source = plugin && path.join(pluginRoot, plugin.path, "browser-explorer/source.cjs");
const sourceUrl = revision && source && fs.existsSync(source)
  ? createRequire(path.resolve("next.config.ts"))(source)(git("remote", "get-url", "origin"), revision)
  : "";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
if (basePath && !/^\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(basePath)) throw new Error("Invalid application base path");

const nextConfig: NextConfig = {
  devIndicators: false,
  env: {
    NEXT_PUBLIC_EXPLORER_VERSION: revision.slice(0, 5),
    NEXT_PUBLIC_EXPLORER_SOURCE: sourceUrl,
  },
  output: "export",
  basePath,
  trailingSlash: true,
  turbopack: { root: path.resolve("../.."), resolveAlias: { "repository-adapter": "./" + path.relative(process.cwd(), adapter).split(path.sep).join("/") } },
  webpack(config) { config.resolve.alias["repository-adapter"] = adapter; return config; },
};

export default nextConfig;
