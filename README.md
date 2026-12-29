# font-cdn

A small, version-pinned font CDN on GitHub + jsDelivr. It serves five open-source font families with relative-path CSS bundles and WOFF2 files.

All URLs use the current release tag **`@v1.1.0`**, never `@main`. jsDelivr caches tagged releases on its edge for one year; `@main` can be cached for up to 12 hours.

Browse, test, and copy snippets for every published family in **Fonts Gallery**: <https://fakir-8.github.io/font-cdn/>.

## Quick start

Add these tags to `<head>`:

```html
<!-- Connect early to the CDN -->
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>

<!-- Optional: preload only the font used above the fold -->
<link rel="preload" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.1.0/fonts/potro-sans-bangla/v1.0.0/potrosansbangla-regular.woff2" as="font" type="font/woff2" crossorigin>

<!-- Potro Sans Bangla: Bengali body and UI, 400/500/600/700 -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.1.0/fonts/potro-sans-bangla/v1.0.0/font.css">

<!-- Hadi: Bengali display, regular and italic -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.1.0/fonts/hadi/v1.0.0/font.css">

<!-- Kalpurush: Bengali body text -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.1.0/fonts/kalpurush/v1.0.0/font.css">

<!-- Noto Sans Bengali: Bengali UI text -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.1.0/fonts/noto-sans-bengali/v1.0.0/font.css">

<!-- Inter Tight: Latin UI text -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.1.0/fonts/inter-tight/v1.0.0/font.css">
```

Then use the CSS families:

```css
.potro-body  { font-family: "Potro Sans Bangla CDN", "Noto Sans Bengali CDN", sans-serif; font-weight: 500; }
.hadi-title  { font-family: "Hadi CDN", "Noto Sans Bengali CDN", sans-serif; font-style: italic; }
.bangla-body { font-family: "Kalpurush CDN", serif; }
.bangla-ui   { font-family: "Noto Sans Bengali CDN", sans-serif; }
.latin-ui    { font-family: "Inter Tight CDN", sans-serif; }
```

## Fonts Gallery

The gallery is a static Material Design 3 light-theme site deployed to GitHub Pages from [`.github/workflows/deploy-gallery.yml`](.github/workflows/deploy-gallery.yml).

- **Live site:** <https://fakir-8.github.io/font-cdn/>
- **Source:** [`gallery/`](gallery/) (`index.html`, `styles.css`, `app.js`, `favicon.svg`)
- **Scanner:** [`scripts/build-manifest.mjs`](scripts/build-manifest.mjs) with shared logic in [`scripts/lib/manifest.mjs`](scripts/lib/manifest.mjs)

Features:

- Live specimen cards that load each family from its real jsDelivr `font.css` URL, with weight and style pills.
- Search by name, plus Bangla, Latin, Display, and Mono tag filters with live counts.
- An interactive tester with font selection, a 20–112 px size slider, and toggleable English pangram, Bangla conjunct, and UI label presets.
- A "How to use" drawer with copy buttons for the `<link>` tag, the CSS `font-family` rule, and the preload tag, plus per-style WOFF2 downloads and a direct `.woff2` download button.
- Automatic discovery: any new `fonts/<slug>/<version>/` folder appears on the next workflow run. A font becomes visible on the site once a `v*` tag contains it.

## Adding a font

1. Add the bundle under `fonts/<family-slug>/<version>/`, for example `fonts/demo-mono/v1.0.0/`.
2. Include `font.css`, one or more `.woff2` files, and `OFL.txt` (or your license file). Every WOFF2 in the folder must be referenced by `font.css`, and every `url(...)` must point to an existing file.
3. Optionally add `fonts/<family-slug>/meta.json` to set `name`, `familyName`, `designer`, `description`, `scripts`, `tags`, `generic`, `fallbackFamilies`, and `preview`. Without it, the scanner reads the family name from `font.css` and infers tags from the folder name.
4. Run `npm test` and `npm run build` locally to confirm discovery, tag resolution, and validation.
5. Commit and push to `main`, then tag that commit with a new `v*` tag (`v1.2.0`, for example) and push the tag. Pushing a tag triggers the deploy workflow, which builds the tagged content and publishes it through `main` so the new font becomes visible in the gallery. A commit without a tag is still discovered, but stays hidden and reported as a warning until it is tagged.

Each `font.css` face can declare `font-weight`, `font-style`, and `font-display`. The scanner records every face, including variable weight ranges. `meta.json` values are optional; inferred defaults keep new font folders zero-config.

## Local development

No dependencies or install step are required; use Node.js 20 or newer.

```bash
npm test                      # scanner tests, including a temporary dummy-font discovery test
npm run build                 # build dist/ and write dist/fonts-manifest.json
npm run lint                  # validate the built site, relative paths, manifest freshness, and CDN files
python3 -m http.server 8080 --directory dist
# Open http://localhost:8080/
```

`npm run check` runs tests, build, and lint in sequence. `dist/` is generated output and is gitignored; the workflow builds it on each run and uploads it as the GitHub Pages artifact.

The generated `fonts-manifest.json` includes:

- `schemaVersion`, `generatedAt`, and `repository` / `cdn` metadata with the latest `v*` release tag.
- `stats` and `facets` for published (tag-verified) fonts, plus `warnings` for hidden or untagged fonts.
- For each font: `slug`, `name`, `familyName`, `version`, resolved `tag`, `tagVerified`, `scripts`, `tags`, `license`, `cssUrl`, preview text, and every `styles[]` entry with `file`, `weight`, `weightLabel`, `style`, `styleLabel`, `bytes`, `cdnUrl`, and `fontDisplay`.

## Included fonts

| CSS family | Use for | Styles | WOFF2 files | Size |
| --- | --- | --- | --- | --- |
| `"Potro Sans Bangla CDN"` | Bengali body and UI | 400 Regular, 500 Medium, 600 SemiBold, 700 Bold | [regular](fonts/potro-sans-bangla/v1.0.0/potrosansbangla-regular.woff2), [medium](fonts/potro-sans-bangla/v1.0.0/potrosansbangla-medium.woff2), [semibold](fonts/potro-sans-bangla/v1.0.0/potrosansbangla-semibold.woff2), [bold](fonts/potro-sans-bangla/v1.0.0/potrosansbangla-bold.woff2) | 282,936 B (276.30 KB) total |
| `"Hadi CDN"` | Bengali display | 400 Regular, 400 Italic | [regular](fonts/hadi/v1.0.0/hadi-regular.woff2), [italic](fonts/hadi/v1.0.0/hadi-italic.woff2) | 67,232 B (65.66 KB) total |
| `"Kalpurush CDN"` | Bengali body text | 400 Regular | [kalpurush-regular.woff2](fonts/kalpurush/v1.0.0/kalpurush-regular.woff2) | 114,424 B (111.74 KB) |
| `"Noto Sans Bengali CDN"` | Bengali UI text | 400 Regular | [notosansbengali-regular.woff2](fonts/noto-sans-bengali/v1.0.0/notosansbengali-regular.woff2) | 57,880 B (56.52 KB) |
| `"Inter Tight CDN"` | Latin UI text | 400 Regular | [intertight-regular.woff2](fonts/inter-tight/v1.0.0/intertight-regular.woff2) | 107,872 B (105.34 KB) |

Each `font.css` uses `font-display: swap` and relative `./…woff2` URLs. Potro Sans Bangla ships four static weights and Hadi ships regular and italic faces. Total WOFF2 payload: **630,344 bytes (615.57 KB)**, well below jsDelivr's 150 MB repo limit and 20 MB per-file limit.

## Test page

Open [test/index.html](test/index.html) in a browser, or serve it locally so the browser receives it as HTML:

```bash
python3 -m http.server 8080 --directory test
# Open http://localhost:8080/
```

jsDelivr serves `.html` files as `text/plain`, so the CDN copy of the test page is raw source, not a rendered page. The page itself loads all fonts from the pinned `@v1.0.0` URLs. It preconnects to jsDelivr, preloads Kalpurush, renders Bengali conjuncts (`ক্ষ, জ্ঞ, ন্ত্র, স্ক্র, কৃষ্ণ, ৳ ১,২৩৪.৫৬`) and Latin text, and prints `LOADED` or `FAILED` for each family after `document.fonts.ready`.

## Deployment (GitHub Pages)

`.github/workflows/deploy-gallery.yml` runs on pushes to `main` that touch `fonts/**`, `gallery/**`, `scripts/**`, `package.json`, `README.md`, or the workflow file, on `v*` tag pushes, and on manual `workflow_dispatch` (with an optional `release_tag` input to build a tag while deploying through `main`).

On a `v*` tag push, the handoff job dispatches the deploy on `main` with the tag passed as `release_tag`. GitHub Pages can accept a tag-ref deploy as successful while continuing to serve the prior artifact, so publishing always runs from `main`. The build job checks out `inputs.release_tag` (or the triggering ref) with `fetch-depth: 0` so all tags are available, runs `npm test`, generates `dist/fonts-manifest.json`, stages `dist/` with the gallery, runs `npm run lint`, then uploads the Pages artifact. The deploy job publishes that artifact with `actions/deploy-pages`.

One-time repository setting: **Settings → Pages → Build and deployment → Source** must be set to **GitHub Actions**, not **Deploy from a branch** (which serves this README as a Jekyll site). After that, every push or tag runs the workflow and updates the live gallery at <https://fakir-8.github.io/font-cdn/>.

## Versioning and caching

- `@v1.1.0` in the URL is the current Git release tag that makes jsDelivr cache the files as an immutable release.
- `/v1.0.0/` after the font folder is the font bundle's own version directory.
- To publish a change, commit it, create a new tag such as `v1.2.0`, push the tag, and update your `<link>` tags. Do not point production pages at `@main`.

## Sources and licenses

- **Kalpurush** — Md. Tanbin Islam Siyam, Avro Free Bangla Font Project. Source: <https://github.com/potasiyam/Kalpurush> (`release/Kalpurush0.258ship.ttf`). SIL Open Font License 1.1; see [fonts/kalpurush/v1.0.0/OFL.txt](fonts/kalpurush/v1.0.0/OFL.txt).
- **Noto Sans Bengali** — The Noto Project Authors. Source: <https://github.com/google/fonts/tree/main/ofl/notosansbengali>. The static Regular cut was taken from the official variable TTF. SIL Open Font License 1.1; see [fonts/noto-sans-bengali/v1.0.0/OFL.txt](fonts/noto-sans-bengali/v1.0.0/OFL.txt).
- **Inter Tight** — Rasmus Andersson / The Inter Project Authors. Source: <https://github.com/google/fonts/tree/main/ofl/intertight>. The static Regular cut was taken from the official variable TTF. SIL Open Font License 1.1; see [fonts/inter-tight/v1.0.0/OFL.txt](fonts/inter-tight/v1.0.0/OFL.txt).
- **Potro Sans Bangla** — Codepotro Fonts. Four static weights (Regular, Medium, SemiBold, Bold) sourced from [Fontbd](https://fontbd.com/free-font/potro-sans-bangla/) (`download-font?cp-font-id=997`); upstream source: <https://github.com/codepotro-fonts/Potro-Sans-Bangla>. SIL Open Font License 1.1; see [fonts/potro-sans-bangla/v1.0.0/OFL.txt](fonts/potro-sans-bangla/v1.0.0/OFL.txt).
- **Hadi** — Jayed Ahsan Saad & Codepotro Fonts, enhanced by Okkhor52. Regular and Italic sourced from [Fontbd](https://fontbd.com/free-font/hadi/) (`download-font?cp-font-id=2381`). SIL Open Font License 1.1; see [fonts/hadi/v1.0.0/OFL.txt](fonts/hadi/v1.0.0/OFL.txt).

The fonts were converted with `fonttools ttLib.woff2 compress`. Source TTF files are not committed. OpenType shaping tables were kept; Kalpurush retains `akhn`, `half`, `blwf`, `pstf`, `rphf`, `haln`, and its other GSUB features.

### Bengali sources reviewed

- **Fontbd** — used for Potro Sans Bangla and Hadi, which Fontbd publishes under SIL OFL 1.1.
- **Lipighor**, **Okkhor52**, and **Fontlipi** — not included. Their free font terms allow design use but forbid copying, redistributing, or (for Okkhor52) converting the font files, so hosting them on a public CDN would break those terms. Download those fonts directly from <https://lipighor.com/>, <https://okkhor52.com/>, and <https://fontlipi.com/>.
