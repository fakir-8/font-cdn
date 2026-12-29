# font-cdn

A small, version-pinned font CDN on GitHub + jsDelivr. It serves three open-source fonts with relative-path CSS bundles and WOFF2 files.

All URLs use the release tag **`@v1.0.0`**, never `@main`. jsDelivr caches tagged releases on its edge for one year; `@main` can be cached for up to 12 hours.

## Quick start

Add these tags to `<head>`:

```html
<!-- Connect early to the CDN -->
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>

<!-- Optional: preload only the font used above the fold -->
<link rel="preload" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/kalpurush/v1.0.0/kalpurush-regular.woff2" as="font" type="font/woff2" crossorigin>

<!-- Kalpurush: Bengali body text -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/kalpurush/v1.0.0/font.css">

<!-- Noto Sans Bengali: Bengali UI text -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/noto-sans-bengali/v1.0.0/font.css">

<!-- Inter Tight: Latin UI text -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/inter-tight/v1.0.0/font.css">
```

Then use the CSS families:

```css
.bangla-body { font-family: "Kalpurush CDN", serif; }
.bangla-ui   { font-family: "Noto Sans Bengali CDN", sans-serif; }
.latin-ui    { font-family: "Inter Tight CDN", sans-serif; }
```

## Included fonts

| CSS family | Use for | Font version | WOFF2 file | Size |
| --- | --- | --- | --- | --- |
| `"Kalpurush CDN"` | Bengali body text | Kalpurush 0.258 (Unicode) | [kalpurush-regular.woff2](fonts/kalpurush/v1.0.0/kalpurush-regular.woff2) | 114,424 B (111.74 KB) |
| `"Noto Sans Bengali CDN"` | Bengali UI text | Noto Sans Bengali 3.011 | [notosansbengali-regular.woff2](fonts/noto-sans-bengali/v1.0.0/notosansbengali-regular.woff2) | 57,880 B (56.52 KB) |
| `"Inter Tight CDN"` | Latin UI text | Inter Tight 3.004 | [intertight-regular.woff2](fonts/inter-tight/v1.0.0/intertight-regular.woff2) | 107,872 B (105.34 KB) |

All three files are static weight 400, style `normal`. Each `font.css` uses `font-display: swap` and relative `./…woff2` URLs.

Exact tagged tree size: **319,155 bytes (311.67 KB)**, including the README, CSS, license files, and test page. Total WOFF2 payload: **280,176 bytes (273.61 KB)**. This is well below jsDelivr's 150 MB repo limit and 20 MB per-file limit.

## Test page

Open [test/index.html](test/index.html) in a browser, or serve it locally so the browser receives it as HTML:

```bash
python3 -m http.server 8080 --directory test
# Open http://localhost:8080/
```

jsDelivr serves `.html` files as `text/plain`, so the CDN copy of the test page is raw source, not a rendered page. The page itself loads all fonts from the pinned `@v1.0.0` URLs. It preconnects to jsDelivr, preloads Kalpurush, renders Bengali conjuncts (`ক্ষ, জ্ঞ, ন্ত্র, স্ক্র, কৃষ্ণ, ৳ ১,২৩৪.৫৬`) and Latin text, and prints `LOADED` or `FAILED` for each family after `document.fonts.ready`.

## Versioning and caching

- `@v1.0.0` in the URL is the Git release tag that makes jsDelivr cache the files as an immutable release.
- `/v1.0.0/` after the font folder is the font bundle's own version directory.
- To publish a change, commit it, create a new tag such as `v1.0.1`, push the tag, and update your `<link>` tags. Do not point production pages at `@main`.

## Sources and licenses

- **Kalpurush** — Md. Tanbin Islam Siyam, Avro Free Bangla Font Project. Source: <https://github.com/potasiyam/Kalpurush> (`release/Kalpurush0.258ship.ttf`). SIL Open Font License 1.1; see [fonts/kalpurush/v1.0.0/OFL.txt](fonts/kalpurush/v1.0.0/OFL.txt).
- **Noto Sans Bengali** — The Noto Project Authors. Source: <https://github.com/google/fonts/tree/main/ofl/notosansbengali>. The static Regular cut was taken from the official variable TTF. SIL Open Font License 1.1; see [fonts/noto-sans-bengali/v1.0.0/OFL.txt](fonts/noto-sans-bengali/v1.0.0/OFL.txt).
- **Inter Tight** — Rasmus Andersson / The Inter Project Authors. Source: <https://github.com/google/fonts/tree/main/ofl/intertight>. The static Regular cut was taken from the official variable TTF. SIL Open Font License 1.1; see [fonts/inter-tight/v1.0.0/OFL.txt](fonts/inter-tight/v1.0.0/OFL.txt).

The fonts were converted with `fonttools ttLib.woff2 compress`. Source TTF files are not committed. OpenType shaping tables were kept; Kalpurush retains `akhn`, `half`, `blwf`, `pstf`, `rphf`, `haln`, and its other GSUB features.
