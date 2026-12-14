import { readdir, readFile, writeFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { appPath, storageScope } from "../offline/paths.mjs";

// Generated local/demo data must never be shipped in the static application.
for (const file of ["brain-data.json", "demo-brain-data.json"]) await rm(path.join("out", file), { force: true });
const fonts = ["@fontsource-variable/roboto", "@fontsource-variable/open-sans", "@fontsource/lato", "@fontsource-variable/dm-sans"];
const licenses = await Promise.all(fonts.map(name => readFile(`node_modules/${name}/LICENSE`, "utf8")));
await writeFile("out/font-licenses.txt", licenses.join("\n\n"));
const icon = await readFile("public/favicon.svg");
// The Apple touch icon keeps its opaque background; standard launcher icons do not.
await sharp(icon).resize(192, 192).flatten({ background: "#ffffff" }).png().toFile("out/icon-192.png");
for (const size of [192, 512]) {
  await sharp(icon).resize(size, size).png().toFile(`out/icon-${size}-transparent.png`);
  // Inset the artwork so launcher masks cannot crop the logo's safe area.
  const artworkSize = Math.round(size * .8);
  const padding = Math.floor((size - artworkSize) / 2);
  await sharp(icon).resize(artworkSize, artworkSize)
    .extend({ top: padding, left: padding, bottom: size - artworkSize - padding, right: size - artworkSize - padding, background: "#ffffff" })
    .flatten({ background: "#ffffff" }).png().toFile(`out/icon-${size}-maskable.png`);
}
await writeFile("out/manifest.webmanifest", JSON.stringify({ id: appPath("/"), name: "Second Brain Explorer", short_name: "Second Brain", start_url: appPath("/"), scope: appPath("/"), display: "standalone", background_color: "#111719", theme_color: "#111719", icons: [192, 512].flatMap(size => [
  { src: appPath(`/icon-${size}-transparent.png`), sizes: `${size}x${size}`, type: "image/png", purpose: "any" },
  { src: appPath(`/icon-${size}-maskable.png`), sizes: `${size}x${size}`, type: "image/png", purpose: "maskable" },
]) }));
async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => entry.isDirectory() ? files(path.join(directory, entry.name)) : path.join(directory, entry.name)))).flat();
}
const assets = (await files("out")).filter(file => !file.endsWith(".map") && !file.endsWith("sw.js"));
const digest = createHash("sha256");
const assetUrl = file => appPath("/" + path.relative("out", file).split(path.sep).join("/"));
const styles = {};
for (const file of assets.sort()) {
  const bytes = await readFile(file);
  digest.update(bytes);
  if (file.endsWith(".css")) {
    styles[assetUrl(file)] = "sha256-" + createHash("sha256").update(bytes).digest("base64");
  }
}
const version = digest.digest("hex").slice(0, 16);
const urls = assets.map(assetUrl);
await writeFile("out/sw.js", `
const PREFIX = ${JSON.stringify("second-brain-shell:" + storageScope + ":")};
const CACHE = PREFIX + "${version}";
const BASE = ${JSON.stringify(appPath("/"))};
const ASSETS = ${JSON.stringify(urls)};
// Refuse empty or corrupt stylesheets before replacing a working offline shell.
const STYLES = ${JSON.stringify(styles)};
const removeOldShells = () => caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key))));
const downloadShell = () => caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(url => new Request(url, { cache: "no-store", integrity: STYLES[url] }))));
self.addEventListener("install", event => event.waitUntil(downloadShell()));
self.addEventListener("activate", event => event.waitUntil(Promise.all([removeOldShells(), self.clients.claim()])));
let refreshInProgress;
self.addEventListener("message", event => {
  if (event.data?.type === "ACTIVATE_APP_UPDATE") {
    event.waitUntil(self.skipWaiting());
  } else if (event.data?.type === "REFRESH_APP_SHELL" && event.ports[0]) {
    // addAll replaces this batch only after every response succeeds.
    if (!refreshInProgress) refreshInProgress = downloadShell().then(removeOldShells).finally(() => { refreshInProgress = undefined; });
    event.waitUntil(refreshInProgress.then(
      () => event.ports[0].postMessage({ ok: true }),
      () => event.ports[0].postMessage({ ok: false })
    ));
  }
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE) || event.request.headers?.has("authorization")) return;
  // The static router probes the destination before requesting its route data.
  // The file parameter selects a local record. It never changes the exported shell.
  const record = url.pathname.startsWith(BASE + "record/") && url.searchParams.has("file");
  const probe = event.request.method === "HEAD" && (!url.search || (record && url.searchParams.size === 1));
  if (!probe && event.request.method !== "GET") return;
  if (probe || event.request.mode === "navigate") {
    const route = url.pathname.replace(/\\/$/, "");
    const key = route + "/index.html";
    if (!ASSETS.includes(key)) return;
    event.respondWith(caches.open(CACHE).then(async cache => {
      const page = await cache.match(key);
      if (!page) return fetch(event.request);
      return probe ? new Response(null, { status: page.status, headers: page.headers }) : page;
    }));
    return;
  }
  // Next adds a routing token to static route data. Only reuse exported files.
  const routeData = url.pathname.endsWith(".txt") && url.searchParams.size === (record ? 2 : 1) && url.searchParams.has("_rsc");
  if (ASSETS.includes(url.pathname) && (!url.search || routeData)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.pathname)) || fetch(event.request)));
  }
});
`);
console.log("Static installable app ready in out/. No local repository data included.");
