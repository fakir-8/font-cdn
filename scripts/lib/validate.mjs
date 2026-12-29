import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { buildCdnUrlFor, buildManifest, loadGitContext, parseVersion } from "./manifest.mjs";

const REQUIRED_DIST_FILES = [
  "index.html",
  "styles.css",
  "app.js",
  "favicon.svg",
  "fonts-manifest.json",
];

const REQUIRED_IDS = [
  "font-grid",
  "library-count",
  "results-status",
  "search-input",
  "search-clear",
  "filter-chips",
  "empty-state",
  "error-state",
  "tester",
  "tester-font",
  "tester-text",
  "tester-size",
  "tester-size-value",
  "tester-preview",
  "tester-meta",
  "tester-howto",
  "drawer-layer",
  "drawer",
  "drawer-title",
  "drawer-subtitle",
  "drawer-body",
  "drawer-close",
  "snackbar",
  "preset-chips",
];

const EMOJI_RE = /\p{Extended_Pictographic}/u;
const MAIN_REF_RE = /@main(?:[/?"'\s]|$)/;

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
}

function validateRelativeRef(ref, { baseDir, sourceLabel, kind }) {
  const value = ref.trim();
  if (
    !value ||
    value.startsWith("#") ||
    value.startsWith("data:") ||
    value.startsWith("mailto:") ||
    value.startsWith("tel:")
  ) {
    return { skip: true, external: false, ref: value };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith("//")) {
    return { skip: false, external: true, ref: value };
  }
  const clean = value.split(/[?#]/)[0];
  const resolved = path.resolve(baseDir, clean);
  return { skip: false, external: false, ref: value, clean, resolved };
}

export function validateSite({ distDir, repoRoot }) {
  let checks = 0;
  const issues = [];
  let relativePaths = 0;

  function check(condition, message) {
    checks += 1;
    if (!condition) issues.push(message);
    return Boolean(condition);
  }

  function finish(fontCount = 0, styleCount = 0) {
    if (issues.length) {
      const error = new Error(
        `Gallery validation failed with ${issues.length} issue${issues.length === 1 ? "" : "s"}.`,
      );
      error.issues = issues;
      throw error;
    }
    return { checks, relativePaths, fontCount, styleCount };
  }

  for (const file of REQUIRED_DIST_FILES) {
    check(isFile(path.join(distDir, file)), `dist/${file}: required build file is missing`);
  }

  const html = readText(path.join(distDir, "index.html"));
  const css = readText(path.join(distDir, "styles.css"));
  const js = readText(path.join(distDir, "app.js"));
  const manifestText = readText(path.join(distDir, "fonts-manifest.json"));
  const favicon = readText(path.join(distDir, "favicon.svg"));

  if (!html) return finish();

  // HTML structure, IDs, and relative references.
  const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]));
  for (const requiredId of REQUIRED_IDS) {
    check(ids.has(requiredId), `dist/index.html: missing required element #${requiredId}`);
  }

  const htmlRefRe = /<(?:link|script|img|source|a)\b[^>]*?\b(?:href|src)\s*=\s*["']([^"']+)["'][^>]*>/gi;
  for (const match of html.matchAll(htmlRefRe)) {
    const ref = match[1];
    const info = validateRelativeRef(ref, {
      baseDir: distDir,
      sourceLabel: "dist/index.html",
      kind: "html",
    });
    if (info.skip) continue;
    if (info.external) {
      check(!/^http:\/\//i.test(info.ref), `dist/index.html: insecure external URL "${info.ref}"`);
      check(!/^\/\//.test(info.ref), `dist/index.html: protocol-relative URL "${info.ref}" is not allowed`);
      continue;
    }
    relativePaths += 1;
    check(!info.ref.startsWith("/"), `dist/index.html: root-relative path "${info.ref}" breaks project Pages subpaths`);
    const relFromDist = path.relative(distDir, info.resolved);
    check(
      !relFromDist.startsWith("..") && !path.isAbsolute(relFromDist),
      `dist/index.html: relative path "${info.ref}" escapes the site folder`,
    );
    check(isFile(info.resolved), `dist/index.html: broken relative path "${info.ref}"`);
  }

  check(html.includes("fonts.googleapis.com/css2?family=Google+Sans+Flex"), "dist/index.html: Google Sans Flex stylesheet link is missing");
  check(html.includes("Noto+Sans+Bengali"), "dist/index.html: Noto Sans Bengali fallback link is missing");
  check(html.includes("fonts.gstatic.com"), "dist/index.html: fonts.gstatic.com preconnect is missing");
  check(html.includes("cdn.jsdelivr.net"), "dist/index.html: jsDelivr preconnect is missing");
  check(!EMOJI_RE.test(html), "dist/index.html: emoji pictographs are not allowed in the UI");
  check(!MAIN_REF_RE.test(html), "dist/index.html: found a moving @main reference");

  // CSS checks and relative url() references.
  for (const token of ["--md-sys-color-primary", "--md-sys-color-surface", "--md-sys-color-secondary", "--md-sys-color-outline-variant"]) {
    check(css.includes(token), `dist/styles.css: missing MD3 token ${token}`);
  }
  const cssUrlRe = /url\(\s*(?:"([^"]+)"|'([^']+)'|([^)'"\s]+))\s*\)/gi;
  for (const match of css.matchAll(cssUrlRe)) {
    const ref = match[1] || match[2] || match[3];
    const info = validateRelativeRef(ref, {
      baseDir: distDir,
      sourceLabel: "dist/styles.css",
      kind: "css",
    });
    if (info.skip) continue;
    if (info.external) {
      check(!/^http:\/\//i.test(info.ref), `dist/styles.css: insecure external URL "${info.ref}"`);
      continue;
    }
    relativePaths += 1;
    check(!info.ref.startsWith("/"), `dist/styles.css: root-relative URL "${info.ref}" breaks project Pages subpaths`);
    check(isFile(info.resolved), `dist/styles.css: broken relative URL "${info.ref}"`);
  }
  check(!EMOJI_RE.test(css), "dist/styles.css: emoji pictographs are not allowed in the UI");
  check(!MAIN_REF_RE.test(css), "dist/styles.css: found a moving @main reference");

  // JS syntax + behavioral hooks.
  if (js) {
    const syntax = spawnSync(process.execPath, ["--check", path.join(distDir, "app.js")], {
      encoding: "utf8",
    });
    check(syntax.status === 0, `dist/app.js: syntax check failed${syntax.stderr ? ` (${syntax.stderr.trim()})` : ""}`);
    check(js.includes("./fonts-manifest.json"), "dist/app.js: manifest fetch must use ./fonts-manifest.json");
    check(js.includes("document.fonts"), "dist/app.js: expected document.fonts handling");
    check(js.includes("navigator.clipboard"), "dist/app.js: expected clipboard copy support");
    check(js.includes("data-copy"), "dist/app.js: expected copy button handling");
    check(js.includes("aria-pressed"), "dist/app.js: expected toggle state handling");
    check(js.includes("download"), "dist/app.js: expected WOFF2 download links");
    check(!EMOJI_RE.test(js), "dist/app.js: emoji pictographs are not allowed in the UI");
    check(!MAIN_REF_RE.test(js), "dist/app.js: found a moving @main reference");
    check(/fontSize/.test(js) && /testerSize/.test(js), "dist/app.js: expected font-size slider handling");
    check(/testerText/.test(js) && /tester-preview/.test(js), "dist/app.js: expected live tester text handling");
    check(/openDrawer|drawer-layer/.test(js), "dist/app.js: expected how-to-use drawer handling");
  }

  if (favicon) check(favicon.includes("<svg") && !EMOJI_RE.test(favicon), "dist/favicon.svg: invalid SVG favicon");
  check(!MAIN_REF_RE.test(favicon), "dist/favicon.svg: found a moving @main reference");

  // Manifest checks.
  if (manifestText) {
    check(!MAIN_REF_RE.test(manifestText), "dist/fonts-manifest.json: found a moving @main reference");
    check(!EMOJI_RE.test(manifestText), "dist/fonts-manifest.json: emoji pictographs are not allowed");
    check(!/http:\/\//i.test(manifestText), "dist/fonts-manifest.json: insecure http:// URL found");

    let manifest = null;
    try {
      manifest = JSON.parse(manifestText);
    } catch (error) {
      check(false, `dist/fonts-manifest.json: invalid JSON (${error.message})`);
    }

    if (manifest) {
      check(manifest.schemaVersion === 1, "dist/fonts-manifest.json: schemaVersion must be 1");
      const repo = manifest.repository || {};
      const owner = repo.owner;
      const repoName = repo.name;
      check(typeof owner === "string" && owner.length > 0, "dist/fonts-manifest.json: repository.owner is missing");
      check(typeof repoName === "string" && repoName.length > 0, "dist/fonts-manifest.json: repository.name is missing");
      check(repo.fullName === `${owner}/${repoName}`, "dist/fonts-manifest.json: repository.fullName is inconsistent");
      check(repo.url === `https://github.com/${owner}/${repoName}`, "dist/fonts-manifest.json: repository.url is inconsistent");
      check(Boolean(parseVersion(manifest.cdn?.latestTag || "")), "dist/fonts-manifest.json: cdn.latestTag is not a pinned v* semver tag");

      const fonts = Array.isArray(manifest.fonts) ? manifest.fonts : [];
      check(fonts.length > 0, "dist/fonts-manifest.json: no fonts discovered");
      const published = fonts.filter((font) => font.tagVerified !== false);
      check(published.length > 0, "dist/fonts-manifest.json: no tagged fonts are ready to publish");

      const stylesByPublished = published.reduce((sum, font) => sum + (font.styles?.length || 0), 0);
      check(manifest.stats?.discoveredFontCount === fonts.length, "dist/fonts-manifest.json: stats.discoveredFontCount is stale");
      check(manifest.stats?.fontCount === published.length, "dist/fonts-manifest.json: stats.fontCount is stale");
      check(manifest.stats?.styleCount === stylesByPublished, "dist/fonts-manifest.json: stats.styleCount is stale");
      check(
        manifest.stats?.totalWoff2Bytes === published.reduce((sum, font) => sum + (font.totalBytes || 0), 0),
        "dist/fonts-manifest.json: stats.totalWoff2Bytes is stale",
      );
      for (const facet of ["Bangla", "Latin", "Display", "Mono"]) {
        const expected = published.filter((font) => (font.tags || []).includes(facet)).length;
        check(manifest.facets?.[facet] === expected, `dist/fonts-manifest.json: facets.${facet} is stale`);
      }

      const gitContext = loadGitContext(repoRoot);

      for (const font of fonts) {
        const label = `font "${font.slug || font.name || "unknown"}"`;
        check(Boolean(parseVersion(font.tag || "")), `${label}: tag "${font.tag}" is not a pinned v* semver tag`);
        check(typeof font.name === "string" && font.name.trim().length > 0, `${label}: name is missing`);
        check(typeof font.familyName === "string" && font.familyName.trim().length > 0, `${label}: familyName is missing`);
        check(typeof font.slug === "string" && font.slug === font.id, `${label}: slug/id mismatch`);
        check(Array.isArray(font.scripts) && font.scripts.length > 0, `${label}: scripts are missing`);
        check(Array.isArray(font.tags) && font.tags.length > 0, `${label}: tags are missing`);
        check(font.preview?.large && font.preview?.small, `${label}: preview text is missing`);

        const expectedCssUrl = buildCdnUrlFor(owner, repoName, font.tag, font.cssPath || "");
        check(font.cssUrl === expectedCssUrl, `${label}: cssUrl does not match the pinned jsDelivr path`);
        check(font.cssUrl.includes(`@${font.tag}/`), `${label}: cssUrl is not pinned to ${font.tag}`);

        const cssAbs = path.join(repoRoot, font.cssPath || "");
        const cssExists = isFile(cssAbs);
        check(cssExists, `${label}: local CSS file "${font.cssPath}" is missing`);
        const cssText = cssExists ? readText(cssAbs) : "";

        check(Array.isArray(font.styles) && font.styles.length > 0, `${label}: no WOFF2 styles found`);
        for (const style of font.styles || []) {
          const styleLabel = `${label} style "${style.file}"`;
          const styleAbs = path.join(repoRoot, style.path || "");
          const styleExists = isFile(styleAbs);
          check(styleExists, `${styleLabel}: local file "${style.path}" is missing`);
          if (styleExists) {
            const stat = fs.statSync(styleAbs);
            const bytes = fs.readFileSync(styleAbs);
            check(stat.size === style.bytes, `${styleLabel}: byte size mismatch in manifest`);
            check(stat.size > 20 * 1024, `${styleLabel}: file is smaller than 20 KB`);
            check(bytes.subarray(0, 4).toString("latin1") === "wOF2", `${styleLabel}: invalid WOFF2 magic bytes`);
            check(cssText.includes(style.file), `${styleLabel}: font.css does not reference this file`);
          }
          check(style.file?.endsWith(".woff2"), `${styleLabel}: file extension is not .woff2`);
          check(style.cdnUrl === buildCdnUrlFor(owner, repoName, font.tag, style.path || ""), `${styleLabel}: cdnUrl does not match the pinned jsDelivr path`);
          check(style.cdnUrl.includes(`@${font.tag}/`), `${styleLabel}: cdnUrl is not pinned to ${font.tag}`);
          check(typeof style.weight === "number" && style.weight >= 1 && style.weight <= 1000, `${styleLabel}: invalid weight`);
          check(typeof style.weightLabel === "string" && style.weightLabel.length > 0, `${styleLabel}: weightLabel is missing`);
          check(["normal", "italic", "oblique"].some((value) => (style.style || "").startsWith(value)), `${styleLabel}: invalid style`);
          check(style.styleLabel && style.label, `${styleLabel}: style/label text is missing`);
        }

        if (font.tagVerified) {
          check(gitContext.tags.includes(font.tag), `${label}: tag ${font.tag} does not exist in git`);
          check(gitContext.tagContains(font.tag, font.cssPath || ""), `${label}: tag ${font.tag} does not contain ${font.cssPath}`);
        } else {
          check(
            manifest.warnings?.some((warning) => warning.includes(font.directory || "__missing__")),
            `${label}: untagged font is missing a manifest warning`,
          );
        }

        if (font.license?.path) {
          check(isFile(path.join(repoRoot, font.license.path)), `${label}: license file "${font.license.path}" is missing`);
          if (font.license.cdnUrl) {
            check(
              font.license.cdnUrl === buildCdnUrlFor(owner, repoName, font.tag, font.license.path),
              `${label}: license cdnUrl does not match the pinned jsDelivr path`,
            );
          }
        }
      }

      // Freshness: rebuild in memory with the same timestamp/owner and compare.
      try {
        const fresh = buildManifest({
          root: repoRoot,
          owner,
          name: repoName,
          generatedAt: manifest.generatedAt,
        });
        check(
          JSON.stringify(fresh) === JSON.stringify(manifest),
          "dist/fonts-manifest.json is stale; run npm run build to regenerate it",
        );
      } catch (error) {
        check(false, `manifest freshness check failed: ${error.message}`);
      }

      return finish(published.length, stylesByPublished);
    }
  }

  return finish();
}
