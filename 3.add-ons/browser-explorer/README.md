# Browser explorer

Browse Markdown files and explore linked notes in a read-only knowledge graph.

## Build and run

Install Node.js 22.13 or later with npm. Start in the root of your Git checkout.

```bash
cd 3.add-ons/browser-explorer
npm ci
npm run build
npm run preview
```

Open [Settings](http://localhost:4173/settings/), select your repository and
follow the read-only token instructions. Choose **Connect and sync** to download
your notes. Keep the terminal open while browsing. Press Ctrl+C to stop.

The build creates a static app in `out/` without your notes. To browse files
from your local checkout without a token, use `npm run dev` instead of the build
and preview commands.

## Other ways to run

Run commands from `3.add-ons/browser-explorer/`. For the npm options, run
`npm ci` first if you haven't already installed dependencies.

| Goal | Command or link | What opens |
| --- | --- | --- |
| Browse your checkout | `npm run dev` | [Local explorer](http://localhost:3000) with repository sync disabled. Restart after editing Markdown. |
| Try a sample graph | `npm start` | [Demo](http://localhost:3000) with 100 synthetic nodes. The reader still shows your repository files. |
| Use Docker | `docker compose up --build explorer` | [Local explorer](http://localhost:3000) using a copy of the working tree. |
| Skip the local build | [Open the hosted Second Brain Explorer (external site)](https://cruddasj.github.io/second-brain-architecture/) | Connect a repository in **Settings**. |

### Run with Docker

Use Docker Compose with Linux containers. Rebuild after changes. Press Ctrl+C,
then run `docker compose down` to remove the containers and network.
Run `docker compose run --build --rm checks` for validation.

**Keep images and build caches private.** They can contain uncommitted notes.
Never publish an image built from a personal second brain.

## Settings and offline use

The hosted app and production preview support repository sync and offline use.
Your browser downloads Markdown directly from the repository service. The app
does not encrypt browser storage. Use a trusted deployment and device, and
only save a token on a private device.

- **Background** defaults to Dark and switches between Light and Dark. **Colour palette** defaults to Silver and sets the accent independently. Both choices are saved in this browser.
- **Font** defaults to Open Sans. System uses your device's interface font. Roboto, Open Sans,
  Lato and DM Sans are bundled for offline use across the interface, reader
  and graph labels. Code stays monospaced.
- The expanded desktop menu shows the first five characters of the latest commit that
  changed the explorer at build time. When available, the version links to
  that revision's source. This is independent of the notes you connect.
- **Refresh content** downloads the latest notes from the default branch.
  A failed refresh leaves the last saved copy available.
- **Change token** or **Replace token** lets you verify a new read-only token.
  If the expiry date is unavailable, you can set a reminder in Settings.
- **Clear token** keeps your notes and removes the local credential.
  **Disconnect and clear device copy** also removes downloaded notes.
- **Install app** adds the explorer to supported devices. On iPhone or iPad,
  use Safari's **Share** menu and choose **Add to Home Screen**.
- **Update app** updates the installed software and keeps your notes and settings.
  Refresh content separately to get newer notes.

After the app has been cached and the first sync completes, you can read offline.
To install on a phone, serve `out/` over HTTPS at an address the phone can reach.
For a subdirectory deployment, set `NEXT_PUBLIC_BASE_PATH=/example` for both
build and preview. Serve only `out/`.

## Exploring notes

The reader and search cover repository Markdown, including tracked archive
and raw Markdown files. The graph draws from Core memory, knowledge, source
notes and themes. Local graph builds can also include untracked records there.
Frontmatter cannot hide a record. Keep generated files and offline copies
private. Archived records leave the graph after a refresh but remain searchable.

The graph shows Core records and explicit relationships. Filter by collection,
select a node to see linked files, or drag nodes to rearrange them. Pulses trace
direct connections while a node is selected, unless you prefer reduced motion. Tap the
background to clear the selection, or press Escape on a focused node. Positions
are saved locally. **Arrange graph** moves visible nodes. **Reset layout**
clears all saved positions first.

On a touchscreen, twist two fingers to rotate the visible graph around their
midpoint. Pinch to zoom. Labels stay upright and the browser saves the layout
when you lift a finger.

The reader searches the full Markdown index. Search matches titles, paths and
content. Within a file, press Enter or Shift+Enter to move between matches.
See the [Core record policy](../../2.core/system/record-structure-policy.md)
for link resolution and frontmatter rules.

The reader supports nested formatting, tables, task lists, reference links,
autolinks and quoted alerts. Start a quote with `> [!IMPORTANT]`, `> [!NOTE]`,
`> [!TIP]`, `> [!WARNING]` or `> [!CAUTION]` on its own line. Raw HTML stays inert.

Embed a tracked image with `![Description](../images/map.png)`. Paths resolve
from the note or from the repository root if they start with `/`. Refresh
content once after updating the app to include images in your offline copy.
The reader keeps up to 200 referenced images (25 MiB total) in PNG, JPEG, GIF,
WebP, AVIF or SVG format. Missing images show their alternative text. External
web images load only when you choose to contact the named site.

[Graph screenshot](../../assets/images/knowledge-graph.png) ·
[Filtered graph](../../assets/images/knowledge-graph-collection-filtered.png) ·
[Markdown reader](../../assets/images/markdown-reader.png)

## Checks

```bash
npm audit --include=dev --audit-level=critical
npm run lint -- --max-warnings=0
npx playwright install chromium
npm test
```

The native TypeScript compiler is installed alongside the TypeScript 6 API
required by the framework tooling. Three lint plugins still declare peer
support only through ESLint 9. The version-specific overrides use the project
ESLint with the rule adapters in `eslint.config.mjs`. Recheck these overrides
when upgrading the plugins and remove them as each gains ESLint 10 support.

On Linux, use `npx playwright install --with-deps chromium` if system libraries
are missing. For Core validation, install Python 3 first.

```bash
python -m pip install -r ../../2.core/scripts/requirements.txt
npm run brain:check
```

See [on-device reader components](offline/README.md) for storage, indexing
and the optional repository adapter.
