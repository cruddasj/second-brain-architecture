import assert from "node:assert/strict";
import test from "node:test";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import { storageScope, basePath } from "../offline/paths.mjs";

const addon = fileURLToPath(new URL("../", import.meta.url));
const databaseName = `second-brain-offline-v1:${storageScope}`;
const file = (path, content) => ({ path, content, sha: createHash("sha256").update(content).digest("hex") });
const snapshot = (files, commit = "one") => ({ version: 1, repositoryId: 1, repository: "example/notes", branch: "main", commit, checkedAt: "2026-01-01T00:00:00Z", downloadedAt: "2026-01-01T00:00:00Z", files });

async function seed(page, value, token) {
  await page.evaluate(({ databaseName, value, token }) => new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("state", "readwrite");
      tx.objectStore("state").put({ snapshot: value, connection: { repository: value.repository, token } }, "current");
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
    request.onerror = () => reject(request.error);
  }), { databaseName, value, token });
}

async function waitForCache(page, count) {
  await page.waitForFunction(({ databaseName, count }) => new Promise((resolve) => {
    const request = indexedDB.open(databaseName, 1);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("state", "readonly");
      const cache = tx.objectStore("state").get("search");
      tx.oncomplete = () => { db.close(); resolve(cache.result?.index.files.length === count); };
    };
  }), { databaseName, count });
}

async function preview(t) {
  const port = 4198;
  const server = spawn(process.execPath, ["scripts/preview.mjs"], { cwd: addon, env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
  t.after(() => server.kill());
  const origin = `http://127.0.0.1:${port}${basePath}`;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(origin + "/")).ok) break; } catch { /* Wait for preview. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  return { browser, origin };
}

test("Blue is applied before the application bundles load", async (t) => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.goto(origin + "/connection/");
  await page.waitForURL(origin + "/settings/");
  await expect(page.locator("html")).toHaveAttribute("data-background", "Dark");
  await expect(page.locator("html")).toHaveAttribute("data-palette", "Silver");
  await page.getByLabel("Colour palette").selectOption("Blue");
  await expect(page.locator("html")).toHaveAttribute("data-palette", "Blue");
  await page.route("**/*.js*", route => route.abort());
  for (const path of ["/markdown/", "/", "/settings/"]) {
    await page.goto(origin + path);
    assert.equal(await page.locator("html").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(7, 19, 36)");
  }
});

test("light background persists independently across palettes and routes", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  await page.goto(origin + "/settings/");
  const picker = page.getByLabel("Colour palette");
  await page.evaluate(scope => localStorage.setItem(`second-brain-palette:${scope}`, "Amber"), storageScope);
  await page.reload();
  await expect(picker).toHaveValue("Silver");
  await expect(picker.locator("option")).toHaveText(["Purple", "Blue", "Black", "Silver"]);
  await page.getByRole("radio", { name: "Light" }).check();
  const accents = new Set();
  for (const name of ["Purple", "Blue", "Black", "Silver"]) {
    await picker.selectOption(name);
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(244, 245, 248)");
    accents.add(await page.locator(".navigation-icon").first().evaluate(el => getComputedStyle(el).color));
  }
  assert.equal(accents.size, 4);
  await page.goto(origin + "/markdown/");
  await expect(page.locator("html")).toHaveAttribute("data-background", "Light");
  await page.goto(origin + "/settings/");
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  await page.getByRole("radio", { name: "Dark" }).check();
  await expect(picker).toHaveValue("Silver");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");
});

test("mobile and desktop render icons and Latin text even when font downloads are empty", async t => {
  const { browser, origin } = await preview(t);
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 820 }, serviceWorkers: "block" });
    const warnings = [];
    page.on("console", msg => {
      if (/Failed to decode downloaded font|OTS parsing error/i.test(msg.text())) warnings.push(msg.text());
    });
    await page.route(/\.woff2?$/, route => route.fulfill({ status: 200, body: "" }));
    await page.goto(origin + "/settings/");
    await expect(page.locator(".brain-shell")).toHaveCSS("overflow", "hidden");
    const icon = page.locator(".application-menu i").first();
    const faces = await icon.evaluate(async el => {
      const style = getComputedStyle(el, "::before");
      const loaded = await document.fonts.load(`${style.fontWeight} 16px ${style.fontFamily}`, style.content);
      return loaded.map(face => face.status);
    });
    assert.ok(faces.includes("loaded"));
    for (const font of ["Open Sans", "Roboto", "Lato", "DM Sans"]) {
      await page.getByLabel("Font", { exact: true }).selectOption(font);
      await page.evaluate(async () => {
        const family = getComputedStyle(document.body).fontFamily;
        await Promise.all([400, 700].map(weight => document.fonts.load(`${weight} 16px ${family}`, "Settings")));
      });
    }
    assert.deepEqual(warnings, []);
    await page.close();
  }
});

test("font choices apply immediately and persist independently of colour", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 320, height: 760 } });
  await page.goto(origin + "/settings/");
  const picker = page.getByLabel("Font", { exact: true });
  const fonts = ["System", "Roboto", "Open Sans", "Lato", "DM Sans"];
  await expect(picker.locator("option")).toHaveText(fonts);
  await expect(picker).toHaveValue("Open Sans");
  await page.evaluate(scope => localStorage.setItem(`second-brain-font:${scope}`, "Arial"), storageScope);
  await page.reload();
  await expect(picker).toHaveValue("Open Sans");
  for (const name of fonts) {
    await picker.selectOption(name);
    const family = await picker.evaluate(el => getComputedStyle(el).fontFamily);
    const primary = family.split(",")[0].replaceAll('"', "").replace(/ Variable$/, "");
    assert.equal(primary, name === "System" ? "system-ui" : name);
    if (name !== "System") {
      const loaded = await page.evaluate(async stack => (await document.fonts.load(`400 16px ${stack}`, "Explorer")).length, family);
      assert.ok(loaded > 0, `${name} loads a bundled font face`);
    }
    assert.ok(await page.locator(".palette-setting").evaluate(el => el.scrollWidth <= el.clientWidth));
  }
  await page.getByRole("radio", { name: "Light" }).check();
  await page.goto(origin + "/markdown/");
  await expect(page.locator("body")).toHaveCSS("font-family", /DM Sans/);
  await page.goto(origin + "/settings/");
  await expect(picker).toHaveValue("DM Sans");
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
});

test("desktop navigation shows the explorer revision while mobile keeps only the active fill", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 1200, height: 650 } });
  await page.goto(origin + "/settings/");
  const toggle = page.locator(".navigation-toggle");
  const footer = page.locator(".navigation-version");
  const revision = spawnSync("git", ["log", "-1", "--format=%H", "--", "."], { cwd: addon, encoding: "utf8" }).stdout?.trim();
  await expect(footer).toBeHidden();
  const start = await toggle.boundingBox();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(footer).toBeVisible();
  assert.deepEqual(await toggle.boundingBox(), start);
  assert.ok(await toggle.locator("img").evaluate(img => img.naturalWidth > 0));
  if (revision) {
    await expect(footer).toHaveText(`Version: ${revision.slice(0, 5)}`);
    const link = footer.locator("a");
    if (await link.count()) assert.ok((await link.getAttribute("href")).includes(revision));
  } else await expect(footer).toHaveText("Local");
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  const updates = page.getByRole("region", { name: "Update Second Brain Explorer" });
  await expect(updates).toBeVisible();
  const mobileVersion = updates.locator(".update-version");
  await expect(mobileVersion).toBeHidden();
  // Resize from the fully expanded desktop sidebar to exercise the breakpoint.
  await expect(page.locator(".workspace-pane")).toHaveCSS("padding-left", "316px");
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(mobileVersion).toBeVisible();
  await expect(mobileVersion).toHaveText(revision ? `Version: ${revision.slice(0, 5)}` : "Local build");
  assert.ok(await updates.evaluate(card => card.scrollWidth <= card.clientWidth));
  await page.setViewportSize({ width: 390, height: 740 });
  await expect(toggle).toBeHidden();
  await expect(footer).toBeHidden();
  const active = page.locator('.application-menu a[aria-current="page"]');
  await expect(active).toHaveCSS("background-image", "none");
  await expect(active).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("dark palettes persist across views and the saved repository has a status dot", async (t) => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  await page.goto(origin + "/settings/");
  const picker = page.getByLabel("Colour palette");
  await expect(page.locator("html")).toHaveAttribute("data-palette", "Silver");
  await expect(page.locator(".connected-repository")).toHaveCount(0);
  const colours = new Set();
  for (const name of ["Purple", "Blue", "Silver", "Black"]) {
    await picker.selectOption(name);
    await expect(page.locator("html")).toHaveAttribute("data-palette", name);
    const background = await page.locator(".brain-shell").evaluate(el => getComputedStyle(el).background);
    colours.add(background);
    if (name === "Silver") assert.match(background, /radial-gradient/);
    if (name === "Black") await expect(page.locator(".brain-shell")).toHaveCSS("background-image", "none");
  }
  assert.equal(colours.size, 4);
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await expect(page.locator(".navigation-icon").first()).toHaveCSS("color", "rgb(209, 211, 214)");
  await seed(page, snapshot([file("README.md", "# Example")]), "synthetic");
  await page.reload();
  await expect(picker).toHaveValue("Black");
  const status = page.locator(".connected-repository");
  await expect(status).toContainText("example/notes");
  for (const width of [320, 390, 680]) {
    await page.setViewportSize({ width, height: 800 });
    const card = await page.locator(".palette-setting").boundingBox();
    const select = await picker.boundingBox();
    const disconnect = await page.locator(".disconnect-action").boundingBox();
    const padding = await page.locator(".palette-setting").evaluate(el => parseFloat(getComputedStyle(el).paddingLeft));
    assert.equal(select.x, card.x + padding);
    assert.equal(select.width, card.width - 2 * padding);
    assert.equal(disconnect.x, card.x);
    assert.equal(disconnect.width, card.width);
    const reminder = await page.getByLabel("Expiry reminder (optional)").boundingBox();
    const change = await page.getByRole("button", { name: "Change token" }).boundingBox();
    assert.equal(reminder.x, change.x);
    assert.equal(reminder.width, change.width);
  }
  assert.equal(await status.evaluate(el => getComputedStyle(el, "::before").backgroundColor), "rgb(112, 223, 184)");
  await page.goto(origin + "/");
  await expect(page.locator("html")).toHaveAttribute("data-palette", "Black");
  await expect(page.locator(".graph-workspace")).not.toHaveCSS("box-shadow", "none");
  await expect(page.locator(".graph-controls")).toHaveCSS("box-shadow", "none");
  await expect(page.locator(".graph-controls")).toHaveCSS("background-image", /linear-gradient/);
});

test("existing graph and reader controls search saved bodies, refresh the cache and work offline", async (t) => {
  const { browser, origin } = await preview(t);
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const workers = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("worker", (worker) => workers.push(worker.url()));
  await page.goto(origin + "/settings/");
  const initial = snapshot([
    file("2.core/knowledge/examples/test.md", `# Sample record\n\n${"An ordinary sentence. ".repeat(30)}\nA golden dog visits cafés.\n\n~~~js\nconst unique_code = '<retained>';\n~~~`),
    file("2.core/knowledge/other/second.md", "# Another record\n\nZebras live here."),
    file("README.md", "# Library guide\n\nA dog is mentioned outside the curated graph."),
    ...Array.from({ length: 105 }, (_, i) => file(`manuals/note-${i}.md`, `# Entry ${i}\n\nSharedword in body.`)),
  ]);
  await seed(page, initial);
  await page.reload();
  await waitForCache(page, initial.files.length);
  await expect.poll(() => workers.length, { message: "The bundled search worker starts in the production shell" }).toBeGreaterThan(0);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));

  await page.goto(origin + "/markdown/");
  const readerSearch = page.getByRole("searchbox", { name: "Search Markdown files" });
  for (const query of ["DOG", "dgo", "dag", "dgog", "gold cafe", "gold cfaes", "glden cafee", "unique cdoe", "retained"]) {
    await readerSearch.fill(query);
    await expect(page.getByRole("link", { name: /Sample record/ })).toBeVisible();
    await expect(page.getByText(/Searching file content|Indexing file content/)).toHaveCount(0);
  }
  await readerSearch.fill("sharedwrod");
  await expect(page.locator(".markdown-file-link")).toHaveCount(105);
  await readerSearch.fill("test.md");
  await expect(page.getByRole("link", { name: /Sample record/ })).toBeVisible();
  await page.getByRole("link", { name: /Sample record/ }).click();
  await expect(page.locator(".markdown-content")).toContainText("golden dog");

  await page.goto(origin + "/");
  const graphSearch = page.getByLabel("Search all records");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await graphSearch.fill("dgo");
    await expect(page.locator(".graph-keyboard-nodes button")).toHaveText(["Sample record"]);
    await expect(page.getByText("No matching records")).toHaveCount(0);
    await page.getByLabel("Filter by collection", { exact: true }).selectOption("other");
    await expect(page.locator(".graph-keyboard-nodes button")).toHaveCount(0);
    await page.getByLabel("Filter by collection", { exact: true }).selectOption("all");
    await expect(page.locator(".graph-keyboard-nodes button")).toHaveText(["Sample record"]);
    await page.getByRole("button", { name: "Clear search", exact: true }).click();
    await expect(page.locator(".graph-keyboard-nodes button")).toHaveCount(4);
  }
  await graphSearch.fill("dog");
  await graphSearch.fill("zebra");
  await expect(page.locator(".graph-keyboard-nodes button")).toHaveText(["Another record"]);

  // Keep the old export so only changed/added/deleted entries need indexing.
  const changed = snapshot([
    file("2.core/knowledge/examples/test.md", "# Sample record\n\nReplacementword now appears."),
    file("README.md", "# Library guide\n\nThe guide is updated."),
  ], "two");
  await seed(page, changed);
  await page.reload();
  await waitForCache(page, changed.files.length);
  await graphSearch.fill("dog");
  await expect(page.getByText("No matching records")).toBeVisible();
  await graphSearch.fill("replacementwrod");
  await expect(page.locator(".graph-keyboard-nodes button")).toHaveText(["Sample record"]);

  await context.setOffline(true);
  await page.reload();
  await graphSearch.fill("replacementwrod");
  await expect(page.locator(".graph-keyboard-nodes button")).toHaveText(["Sample record"]);
  await graphSearch.clear();
  await page.getByRole("button", { name: "More graph tools" }).click();
  await page.getByRole("button", { name: "Arrange graph", exact: true }).click();
  await page.evaluate(() => { window.graphDocument = document; });
  await page.getByRole("link", { name: "Markdown reader", exact: true }).click();
  await expect(readerSearch).toBeVisible();
  assert.ok(await page.evaluate(() => window.graphDocument === document), "Opening Reader keeps the loaded app alive offline");
  await readerSearch.fill("replacementwrod");
  await expect(page.getByRole("link", { name: /Sample record/ })).toBeVisible();
  await context.setOffline(false);
  await page.goto(origin + "/settings/");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Disconnect and clear device copy", exact: true }).click();
  await expect(page.getByText("Connection and downloaded content removed from this browser.")).toBeVisible();
  const savedCache = await page.evaluate((databaseName) => new Promise((resolve) => {
    const request = indexedDB.open(databaseName, 1);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("state", "readonly");
      const cache = tx.objectStore("state").get("search");
      tx.oncomplete = () => { db.close(); resolve(cache.result ?? null); };
    };
  }), databaseName);
  assert.equal(savedCache, null);
  assert.deepEqual(errors, []);

  const delayedContext = await browser.newContext();
  t.after(() => delayedContext.close());
  await delayedContext.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      queries = new Map();
      postMessage(message) {
        if (message.type === "search") this.queries.set(message.id, message.query);
        super.postMessage(message);
      }
      set onmessage(handler) {
        super.onmessage = (event) => {
          if (this.queries.get(event.data.id) === "dog") {
            window.delayedDog = true;
            setTimeout(() => handler(event), 350);
          } else handler(event);
        };
      }
    };
  });
  const delayedPage = await delayedContext.newPage();
  await delayedPage.goto(origin + "/markdown/");
  await seed(delayedPage, initial);
  await delayedPage.reload();
  const delayedSearch = delayedPage.getByRole("searchbox", { name: "Search Markdown files" });
  await delayedSearch.fill("dog");
  await delayedPage.waitForFunction(() => window.delayedDog);
  await delayedSearch.fill("zebra");
  await expect(delayedPage.locator(".markdown-file-link")).toHaveText(["Another record2.core/knowledge/other/second.md"]);
  await delayedPage.waitForTimeout(400); // Deliver the obsolete dog response after the zebra response.
  await expect(delayedPage.locator(".markdown-file-link")).toHaveText(["Another record2.core/knowledge/other/second.md"]);

  // Browsers with disabled workers still search the saved Markdown.
  const fallbackContext = await browser.newContext();
  t.after(() => fallbackContext.close());
  await fallbackContext.addInitScript(() => { window.Worker = class { constructor() { throw new Error("Worker disabled in test"); } }; });
  const fallbackPage = await fallbackContext.newPage();
  await fallbackPage.goto(origin + "/markdown/");
  await seed(fallbackPage, changed);
  await fallbackPage.reload();
  await fallbackPage.getByRole("searchbox", { name: "Search Markdown files" }).fill("replacementwrod");
  await expect(fallbackPage.getByRole("link", { name: /Sample record/ })).toBeVisible();
  await fallbackPage.goto(origin + "/");
  await fallbackPage.getByLabel("Search all records").fill("replacementwrod");
  await expect(fallbackPage.locator(".graph-keyboard-nodes button")).toHaveText(["Sample record"]);
});

test("inline code follows the palette while code blocks keep the body colour", async (t) => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage();
  await page.goto(origin + "/settings/");
  await seed(page, snapshot([file("README.md", "# Example\n\nSee `example.md`.\n\n~~~\nexample\n~~~")]));
  for (const name of ["Purple", "Blue", "Silver", "Black"]) {
    await page.goto(origin + "/settings/");
    await expect(page.locator(".connected-repository")).toBeVisible();
    await page.getByLabel("Colour palette").selectOption(name);
    await page.goto(origin + "/record/?file=README.md");
    await expect(page.locator("html")).toHaveAttribute("data-palette", name);
    const accent = await page.locator(".navigation-icon").first().evaluate(el => getComputedStyle(el).color);
    const text = await page.locator("body").evaluate(el => getComputedStyle(el).color);
    await expect(page.locator(".markdown-content p code")).toHaveCSS("color", accent);
    await expect(page.locator(".markdown-content pre code")).toHaveCSS("color", text);
  }
});

test("two fingers rotate the mobile graph, preserve pinch zoom and save positions", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce",
  });
  await page.goto(origin + "/settings/");
  await seed(page, snapshot([
    file("2.core/knowledge/examples/one.md", "# First note"),
    file("2.core/knowledge/examples/two.md", "# Second note"),
  ]));
  await page.goto(origin + "/");
  const graph = page.locator(".cytoscape-graph");
  const positions = async () => {
    await expect(page.locator(".graph-keyboard-nodes button")).toHaveCount(3);
    return graph.evaluate(el => el._cyreg.cy.nodes().map(node => node.position()));
  };
  const before = await positions();
  const box = await graph.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  const touch = (type, dx, dy) => session.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchEnd" ? [] : [
      { id: 1, x: x - dx, y: y - dy }, { id: 2, x: x + dx, y: y + dy },
    ],
  });
  const zoom = () => graph.evaluate(el => el._cyreg.cy.zoom());
  const initialZoom = await zoom();
  await touch("touchStart", 135, 0);
  await touch("touchMove", 110, 0);
  await touch("touchEnd");
  assert.deepEqual(await positions(), before);
  assert.ok(await zoom() < initialZoom);

  await touch("touchStart", 120, 0);
  await touch("touchMove", 85, 85);
  await touch("touchMove", 0, 120);
  await touch("touchEnd");
  const after = await positions();
  const vector = points => ({ x: points[1].x - points[0].x, y: points[1].y - points[0].y });
  const a = vector(before), b = vector(after);
  assert.ok(Math.abs(a.x - b.y) < 0.01 && Math.abs(a.y + b.x) < 0.01);
  await page.reload();
  assert.deepEqual(await positions(), after);

  // Turn back while pinching inward. Model distances should stay constant.
  const restoredZoom = await zoom();
  await touch("touchStart", 0, 140);
  await touch("touchMove", 85, 85);
  await touch("touchMove", 105, 0);
  await touch("touchEnd");
  const reversed = vector(await positions());
  assert.ok(Math.abs(a.x - reversed.x) < 0.01 && Math.abs(a.y - reversed.y) < 0.01);
  assert.ok(await zoom() < restoredZoom);
});

test("stars ease between zoom speeds without jumping and respect reduced motion", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.goto(origin + "/settings/");
  await seed(page, snapshot([file("2.core/knowledge/one.md", "# Alpha")]));
  await page.goto(origin + "/");
  const graph = page.locator(".cytoscape-graph");
  await expect(page.getByRole("button", { name: /^Alpha\./ })).toBeAttached();
  const zoom = level => graph.evaluate((el, value) => { el._cyreg.cy.zoom(value); }, level);
  await zoom(1);
  const layers = page.locator(".graph-workspace .graph-stars");
  const transforms = () => layers.evaluateAll(items => items.map(item => getComputedStyle(item).transform));
  await expect(layers).toHaveCount(2);
  assert.deepEqual(await transforms(), ["none", "none"]);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(async () => (await transforms()).every(value => value !== "none")).toBe(true);
  const start = await transforms();
  await expect.poll(async () => (await transforms()).every((value, i) => value !== start[i])).toBe(true);

  // Sample a full cycle without waiting for the slow animation to finish.
  const speeds = await layers.evaluateAll(items => items.map(item => {
    const animation = item.getAnimations()[0];
    animation.pause();
    const { duration, delay } = animation.effect.getTiming();
    const stage = item.parentElement.getBoundingClientRect();
    const sample = time => {
      animation.currentTime = duration + delay + time;
      const box = item.getBoundingClientRect();
      if (box.left > stage.left || box.right < stage.right ||
          box.top > stage.top || box.bottom < stage.bottom) throw new Error("Exposed star layer edge");
      return box;
    };
    const first = sample(0), next = sample(1000);
    for (const fraction of [0.25, 0.5, 0.75, 1]) sample(duration * fraction);
    return Math.hypot(next.x - first.x, next.y - first.y);
  }));
  assert.ok(speeds[0] > 1.2 && speeds[0] < 1.3);
  assert.ok(speeds[1] > 3.1 && speeds[1] < 3.2);

  const rates = () => layers.evaluateAll(items => items.map(item => item.getAnimations()[0].playbackRate));
  const paused = await transforms();
  assert.deepEqual(await rates(), [1, 1]);
  await zoom(0.25);
  await expect.poll(rates).toEqual([1.48, 1.96]);
  await graph.evaluate(el => { el._cyreg.cy.panBy({ x: 1000, y: -250 }); });
  assert.deepEqual(await rates(), [1.48, 1.96]);
  await zoom(1.5);
  await expect.poll(async () => {
    const [far, near] = await rates();
    return near > 0 && near < far && far < 1;
  }).toBe(true);
  assert.deepEqual(await transforms(), paused);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(transforms).toEqual(["none", "none"]);
});

test("switching selections leaves unrelated nodes alone until visibility changes", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.goto(origin + "/settings/");
  await seed(page, snapshot(["Alpha", "Beta", "Gamma"].map(title =>
    file(`2.core/knowledge/${title}.md`, `# ${title}`))));
  await page.goto(origin + "/");
  const graph = page.locator(".cytoscape-graph");
  await page.getByRole("button", { name: /^Alpha\./ }).press("Enter");
  await expect(page.locator(".graph-light")).toBeAttached();
  await graph.evaluate(el => {
    const node = el._cyreg.cy.nodes('[title = "Gamma"]');
    el.dataset.writes = "0";
    node.on("style class", () => { el.dataset.writes = String(Number(el.dataset.writes) + 1); });
  });
  await page.getByRole("button", { name: /^Beta\./ }).press("Enter");
  await expect.poll(() => graph.evaluate(el =>
    el._cyreg.cy.nodes(".selected").first().data("title"))).toBe("Beta");
  await expect(graph).toHaveAttribute("data-writes", "0");

  const state = () => graph.evaluate(el => {
    const node = el._cyreg.cy.nodes('[title = "Gamma"]');
    return [node.hasClass("dimmed"), node.hasClass("focus-hidden"), node.style("display")];
  });
  await page.getByRole("button", { name: "Focus on neighbours" }).click();
  await expect.poll(state).toEqual([true, true, "element"]);
  await page.getByRole("button", { name: "Show full graph" }).click();
  await expect.poll(state).toEqual([true, false, "element"]);
  await page.getByLabel("Search all records").fill("Beta");
  await expect.poll(state).toEqual([true, true, "none"]);
  await page.getByLabel("Search all records").clear();
  await expect.poll(state).toEqual([true, false, "element"]);
});

test("graph lighting follows selection, filters and reduced motion without moving nodes", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(origin + "/settings/");
  await page.getByLabel("Colour palette").selectOption("Blue");
  await page.getByLabel("Font", { exact: true }).selectOption("DM Sans");
  await seed(page, snapshot([
    file("2.core/knowledge/one.md", "# Alpha"),
    file("2.core/knowledge/two.md", "# Beta"),
  ]));
  await page.evaluate(scope => localStorage.setItem(`second-brain-graph-positions-v1:${scope}`, JSON.stringify({
    "collection:knowledge": { x: 350, y: 300 },
    "2.core/knowledge/one": { x: 100, y: 100 },
    "2.core/knowledge/two": { x: 600, y: 500 },
  })), storageScope);
  await page.goto(origin + "/");
  const graph = page.locator(".cytoscape-graph");
  const light = page.locator(".graph-light");
  const alpha = page.getByRole("button", { name: /^Alpha\./ });
  await expect(alpha).toBeAttached();
  assert.match(await graph.evaluate(el => el._cyreg.cy.nodes().first().style("font-family")), /DM Sans/);
  const positions = () => graph.evaluate(el => el._cyreg.cy.nodes().map(n => n.position()));
  const before = await positions();
  const bounds = await graph.evaluate(el => el._cyreg.cy.nodes().renderedBoundingBox());
  const tools = await page.locator(".graph-actions").boundingBox();
  const legend = await page.locator(".graph-legend").boundingBox();
  const stage = await graph.boundingBox();
  assert.ok(bounds.w > stage.width * 0.8);
  assert.ok(bounds.y1 + stage.y >= tools.y + tools.height);
  assert.ok(bounds.y2 + stage.y <= legend.y);

  await alpha.press("Enter");
  await expect(light).toHaveCSS("pointer-events", "none");
  await expect(page.locator(".mobile-selection span")).toHaveText("Alpha");
  assert.deepEqual(await graph.evaluate(el => {
    const cy = el._cyreg.cy;
    return [cy.nodes(".dimmed").map(n => n.data("title")), cy.edges(".connected").style("line-color")];
  }), [["Beta"], "rgb(160,210,255)"]);

  const pixels = () => light.evaluate(el => el.toDataURL());
  const initial = await pixels();
  await expect.poll(async () => (await pixels()) !== initial).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await alpha.press("Enter");
  const still = await pixels();
  await page.waitForTimeout(150);
  assert.ok(await pixels() === still);
  assert.deepEqual(await positions(), before);

  const lit = () => light.evaluate(el =>
    el.getContext("2d").getImageData(0, 0, el.width, el.height).data.some(value => value !== 0));
  assert.ok(await lit());
  await page.getByLabel("Search all records").fill("Beta");
  await expect.poll(lit).toBe(false);
  await page.getByLabel("Search all records").clear();
  await expect.poll(lit).toBe(true);

  // Place an edge straight down through the default label position.
  await graph.evaluate(el => {
    const cy = el._cyreg.cy;
    const node = cy.nodes(".selected").first();
    const { x, y } = node.position();
    node.neighborhood("node").first().position({ x, y: y + 400 });
    cy.zoom(0.25);
    cy.center(node);
  });
  await expect.poll(() => graph.evaluate(el => {
    const cy = el._cyreg.cy;
    const node = cy.nodes(".selected").first();
    const label = node.renderedBoundingBox({ includeNodes: false, includeOverlays: false, includeUnderlays: false });
    const { y } = node.renderedPosition();
    const clearance = node.renderedWidth() / 2 + 5;
    return node.numericStyle("font-size") * cy.zoom() >= 10 &&
      label.y1 > y + clearance &&
      cy.nodes(".dimmed").first().numericStyle("text-margin-y") === 14;
  })).toBe(true);
  assert.ok(await graph.evaluate(el =>
    el._cyreg.cy.nodes().every(node => node.numericStyle("text-background-opacity") === 0)));

  // Fine zoom steps can share one edge style, but the final ring gap stays exact.
  const gap = () => graph.evaluate(el => {
    const cy = el._cyreg.cy;
    const node = cy.nodes(".selected").first();
    const edge = node.connectedEdges().first();
    const side = edge.source().id() === node.id() ? "source" : "target";
    return (edge.numericStyle(side + "-distance-from-node") +
      (node.outerWidth() - node.width()) / 2) * cy.zoom();
  });
  await expect.poll(gap).toBeCloseTo(5);
  assert.equal(await graph.evaluate(async el => {
    const cy = el._cyreg.cy;
    const edge = cy.nodes(".selected").first().connectedEdges().first();
    let writes = 0;
    const count = () => writes++;
    edge.on("style", count);
    for (let i = 1; i <= 10; i++) cy.zoom(0.25 + i * 0.001);
    await Promise.resolve();
    edge.off("style", count);
    return writes;
  }), 0);
  await expect.poll(gap).toBeCloseTo(5);
  await graph.evaluate(el => { el._cyreg.cy.zoom(0.27); });
  await alpha.press("Escape");
  await expect(light).toHaveCount(0);
  await page.waitForTimeout(120);
  assert.ok(await graph.evaluate(el => el._cyreg.cy.edges().every(edge =>
    edge.numericStyle("source-distance-from-node") === 0 &&
    edge.numericStyle("target-distance-from-node") === 0)));
});

test("mobile graph keeps zoom visible and groups layout and selection actions", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true });
  await page.goto(origin + "/settings/");
  await seed(page, snapshot([file("2.core/knowledge/one.md", "# Alpha")]));
  // Start from saved positions so the initial arrangement cannot change zoom during taps.
  await page.evaluate(scope => localStorage.setItem(`second-brain-graph-positions-v1:${scope}`, JSON.stringify({
    "collection:knowledge": { x: 350, y: 300 },
    "2.core/knowledge/one": { x: 100, y: 100 },
  })), storageScope);
  await page.goto(origin + "/");
  const button = name => page.getByRole("button", { name, exact: true });
  const more = button("More graph tools");
  const fit = button("Fit graph");
  const arrange = button("Arrange graph");
  const graph = page.locator(".cytoscape-graph");
  await expect(page.getByRole("button", { name: /^Alpha\./ })).toBeAttached();
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(fit).toBeHidden();
  await expect(arrange).toBeHidden();
  await more.tap();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  const menu = await page.locator(".graph-layout-tools").boundingBox();
  assert.ok(menu.x >= 0 && menu.x + menu.width <= (await more.boundingBox()).x);
  for (const action of [fit, arrange]) {
    await expect(action).toBeVisible();
    assert.ok(await action.evaluate(el => el.scrollWidth <= el.clientWidth));
  }
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await expect(fit).toBeHidden();
  await more.tap();
  await button("Zoom in").tap();
  await expect(arrange).toBeHidden();
  const zoom = () => graph.evaluate(el => el._cyreg.cy.zoom());
  const closer = await zoom();
  await button("Zoom out").tap();
  await expect.poll(zoom).toBeLessThan(closer);
  await more.tap();
  await fit.tap();
  await expect(more).toHaveAttribute("aria-expanded", "false");

  await more.tap();
  const search = page.getByLabel("Search all records");
  await search.tap();
  await expect(fit).toBeHidden();
  await search.fill("Alpha");
  const clear = button("Clear search");
  await expect(clear).toHaveCSS("width", "44px");
  await clear.tap();
  await expect(search).toHaveValue("");

  await page.getByRole("button", { name: /^Alpha\./ }).press("Enter");
  await button("Focus on neighbours").tap();
  await button("Show full graph").tap();
  await button("Node information").tap();
  await expect(page.getByRole("dialog", { name: "Node information" })).toBeVisible();
  await button("Close node information").tap();
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(more).toBeHidden();
  await expect(fit).toBeVisible();
  await expect(arrange).toBeVisible();
  await expect(page.locator(".mobile-selection")).toBeHidden();
});

test("mobile reader keeps deep files usable and opens them in place offline", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + "/settings/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const path = "guides/projects/planning/reference/notes/examples/quick start.md";
  await seed(page, snapshot([
    file(path, "# Quick start\n\nFirst example and second example."),
    ...Array.from({ length: 24 }, (_, i) => file(`guide-${i}.md`, `# Guide ${i}`)),
  ]));
  await page.goto(origin + "/markdown/");
  const library = page.locator(".markdown-library");
  const search = page.getByRole("searchbox", { name: "Search Markdown files" });
  await expect(page.locator(".folder-tree")).toBeVisible();
  await library.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(search).toBeInViewport();
  await search.fill("guide");
  await expect(library).toHaveJSProperty("scrollTop", 0);
  await search.fill("quick start");
  const link = page.getByRole("link", { name: /Quick start/ });
  await expect(link).toBeVisible();
  assert.ok((await link.boundingBox()).width > 220);
  assert.ok(await library.evaluate(el => el.scrollWidth <= el.clientWidth));

  await page.context().setOffline(true);
  await page.evaluate(() => { window.libraryDocument = document; });
  await link.tap();
  await expect(page.locator(".markdown-content h1")).toHaveText(/Quick start/);
  assert.ok(await page.evaluate(() => window.libraryDocument === document));
  assert.equal(new URL(page.url()).searchParams.get("file"), path);

  const bar = page.locator(".record-search-bar");
  const input = page.getByRole("searchbox", { name: "Search within this file" });
  const next = page.getByRole("button", { name: "Next match" });
  await expect(next).toBeHidden();
  const idle = await bar.boundingBox();
  assert.ok(idle.height < 70);
  await input.fill("example");
  await expect(page.locator(".record-search-status")).toHaveText("1 of 2 matches");
  await next.tap();
  await expect(page.locator(".record-search-status")).toHaveText("2 of 2 matches");
  assert.ok(await bar.evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.getByRole("button", { name: "Clear file search" }).tap();
  await expect(next).toBeHidden();
  assert.equal((await bar.boundingBox()).height, idle.height);
  assert.deepEqual(errors, []);
});

test("phone navigation keeps the app running with a long legend and node details", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + "/settings/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await seed(page, snapshot([
    file("2.core/knowledge/project-guides/intro.md", "# Introduction\n\n## Planning\n\nSample text."),
    ...Array.from({ length: 30 }, (_, i) => file(`2.core/themes/${i}.md`, `# Example theme ${i}`)),
  ]));
  await page.goto(origin + "/");
  const node = page.getByRole("button", { name: /^Introduction\./ });
  await node.press("Enter");
  await page.locator(".graph-legend summary").tap();
  const legend = page.locator(".graph-legend-content");
  assert.ok(await legend.evaluate(el => el.scrollHeight > el.clientHeight));
  await legend.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(legend.locator("span").last()).toBeInViewport();
  const zoom = await page.getByRole("button", { name: "Zoom out" }).boundingBox();
  assert.ok((await legend.boundingBox()).y > zoom.y + zoom.height);

  await page.getByRole("button", { name: "Node information", exact: true }).tap();
  const dialog = page.getByRole("dialog", { name: "Node information" });
  const stats = dialog.locator(".detail-stats > div");
  await expect(stats).toHaveCount(4);
  const cards = await stats.evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
  assert.equal(cards[0].top, cards[1].top);
  assert.ok(cards[0].right < cards[1].left && cards[0].bottom < cards[2].top);
  assert.ok((await dialog.getByRole("link", { name: "Planning" }).boundingBox()).height >= 44);
  await dialog.getByRole("button", { name: "Close node information" }).tap();

  await page.evaluate(() => { window.graphDocument = document; });
  await page.context().setOffline(true);
  for (const name of ["Markdown reader", "Settings", "Knowledge graph"]) {
    const tab = page.getByRole("link", { name, exact: true });
    await tab.tap();
    await expect(tab).toHaveAttribute("aria-current", "page");
    assert.ok(await page.evaluate(() => window.graphDocument === document));
  }
  await expect(node).toBeAttached();
  assert.deepEqual(errors, []);
});

test("graph search centres matches and clears empty filters without moving nodes", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, hasTouch: true });
  await page.goto(origin + "/settings/");
  await seed(page, snapshot([
    file("2.core/knowledge/one.md", "# Project Alpha"),
    file("2.core/knowledge/two.md", "# Project Beta"),
    file("2.core/knowledge/other/three.md", "# Third"),
  ]));
  await page.evaluate(scope => localStorage.setItem(`second-brain-graph-positions-v1:${scope}`, JSON.stringify({
    "2.core/knowledge/one": { x: 100, y: 100 },
    "2.core/knowledge/two": { x: 900, y: 600 },
  })), storageScope);
  await page.goto(origin + "/");
  const graph = page.locator(".cytoscape-graph");
  const search = page.getByLabel("Search all records");
  const status = page.locator(".graph-matches span");
  const positions = () => graph.evaluate(el => el._cyreg.cy.nodes().map(node => node.position()));
  await expect(page.locator(".graph-keyboard-nodes button")).toHaveCount(5);
  const before = await positions();
  await search.fill("project");
  await expect(status).toHaveText("2 matches");
  await search.press("Enter");
  await expect(status).toHaveText("1 of 2");
  await page.getByRole("button", { name: "Previous graph match" }).tap();
  await expect(status).toHaveText("2 of 2");
  assert.ok(await graph.evaluate(el => {
    const cy = el._cyreg.cy;
    const point = cy.nodes(".selected").first().renderedPosition();
    return Math.abs(point.x - cy.width() / 2) < 1 && Math.abs(point.y - cy.height() / 2) < 1;
  }));
  await page.getByRole("button", { name: "Next graph match" }).tap();
  await expect(status).toHaveText("1 of 2");
  assert.deepEqual(await positions(), before);

  await page.setViewportSize({ width: 720, height: 740 });
  assert.ok((await search.boundingBox()).width > 120);
  await page.setViewportSize({ width: 360, height: 740 });
  const filter = page.getByLabel("Filter by collection");
  await filter.selectOption("other");
  await page.getByRole("button", { name: "Clear filters" }).tap();
  await expect(search).toHaveValue("");
  await expect(filter).toHaveValue("all");
  await expect(page.locator(".graph-keyboard-nodes button")).toHaveCount(5);
});

test("reader counts nested files, expands folders and copies a disclosed path", async t => {
  const { browser, origin } = await preview(t);
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true });
  await page.goto(origin + "/settings/");
  const path = "guides/projects/planning/example document.md";
  await seed(page, snapshot([file(path, "# Example document"), file("guides/second.md", "# Second")]));
  await page.goto(origin + "/markdown/");
  const link = page.getByRole("link", { name: /Example document/ });
  await expect(page.locator(".folder-count").first()).toHaveText("2 files");
  const folder = page.locator(".folder-control").first();
  const icon = folder.locator("i");
  await expect(icon).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await folder.tap();
  await expect(icon).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.getByRole("button", { name: "Expand all" }).tap();
  await expect(link).toBeVisible();
  await page.getByRole("button", { name: "Collapse all" }).tap();
  await expect(page.locator(".folder-node details[open]")).toHaveCount(0);
  await page.getByLabel("Search Markdown files").fill("example");
  await expect(page.locator(".folder-count").first()).toHaveText("1 file");
  await link.tap();
  await page.locator(".record-path").tap();
  await expect(page.locator(".record-path span")).toHaveText(path);
  const title = page.locator(".markdown-content h1");
  await expect(title).toHaveCSS("text-wrap-style", "balance");
  assert.match(await title.evaluate(el => getComputedStyle(el, "::after").backgroundImage), /linear-gradient/);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => { window.copiedPath = text; } } });
  });
  await page.getByRole("button", { name: "Copy path" }).tap();
  await expect(page.locator(".record-context [role=status]")).toHaveText("Copied");
  assert.equal(await page.evaluate(() => window.copiedPath), path);
});
