import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildManifest } from "./lib/manifest.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXED_TIME = "2026-01-01T00:00:00.000Z";

function git(cwd, ...args) {
  return execFileSync("git", ["-c", "user.name=Manifest Test", "-c", "user.email=manifest-test@example.com", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function copyFonts(targetRoot) {
  fs.cpSync(path.join(REPO_ROOT, "fonts"), path.join(targetRoot, "fonts"), { recursive: true });
}

function initTaggedCopy() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "font-cdn-repo-"));
  copyFonts(tempRoot);
  git(tempRoot, "init", "-q");
  git(tempRoot, "add", "-A");
  git(tempRoot, "commit", "-q", "-m", "Import repository fonts");
  git(tempRoot, "tag", "v1.0.0");
  return tempRoot;
}

test("discovers every repository font with weights, styles, files, and pinned CDN URLs", () => {
  const tempRoot = initTaggedCopy();
  try {
    const manifest = buildManifest({
      root: tempRoot,
      owner: "fakir-8",
      name: "font-cdn",
      generatedAt: FIXED_TIME,
    });

    assert.equal(manifest.schemaVersion, 1);
    assert.equal(manifest.cdn.latestTag, "v1.0.0");
    assert.equal(manifest.stats.discoveredFontCount, 5);
    assert.equal(manifest.stats.fontCount, 5);
    assert.equal(manifest.stats.hiddenFontCount, 0);
    assert.equal(manifest.stats.styleCount, 9);
    assert.equal(manifest.stats.totalWoff2Bytes, 630344);
    assert.equal(manifest.stats.totalWoff2Kb, 615.57);
    assert.deepEqual(manifest.facets, { Bangla: 4, Latin: 1, Display: 2, Mono: 0 });
    assert.deepEqual(
      manifest.fonts.map((font) => font.slug).sort(),
      ["hadi", "inter-tight", "kalpurush", "noto-sans-bengali", "potro-sans-bangla"],
    );
    assert.deepEqual(manifest.warnings, []);

    for (const font of manifest.fonts) {
      assert.equal(font.tag, "v1.0.0");
      assert.equal(font.tagVerified, true);
      assert.equal(font.version, "v1.0.0");
      assert.match(font.cssUrl, /^https:\/\/cdn\.jsdelivr\.net\/gh\/fakir-8\/font-cdn@v1\.0\.0\/fonts\//);
      assert.ok(font.styles.length >= 1, `${font.slug} should have at least one style`);
      for (const style of font.styles) {
        assert.match(style.cdnUrl, /^https:\/\/cdn\.jsdelivr\.net\/gh\/fakir-8\/font-cdn@v1\.0\.0\//);
        assert.ok(fs.existsSync(path.join(tempRoot, style.path)), `${style.path} should exist on disk`);
      }
      assert.ok(font.license.path.endsWith("OFL.txt"));
      assert.ok(fs.existsSync(path.join(tempRoot, font.license.path)));
    }

    const kalpurush = manifest.fonts.find((font) => font.slug === "kalpurush");
    assert.equal(kalpurush.familyName, "Kalpurush CDN");
    assert.equal(kalpurush.cssUrl, "https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/kalpurush/v1.0.0/font.css");
    assert.equal(
      kalpurush.styles[0].cdnUrl,
      "https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/kalpurush/v1.0.0/kalpurush-regular.woff2",
    );
    assert.deepEqual(kalpurush.scripts, ["Bangla"]);
    assert.ok(kalpurush.tags.includes("Bangla"));

    const potro = manifest.fonts.find((font) => font.slug === "potro-sans-bangla");
    assert.equal(potro.familyName, "Potro Sans Bangla CDN");
    assert.equal(potro.cssUrl, "https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/potro-sans-bangla/v1.0.0/font.css");
    assert.deepEqual(
      potro.styles.map((style) => style.label),
      ["400 Regular", "500 Medium", "600 SemiBold", "700 Bold"],
    );
    assert.deepEqual(potro.styles.map((style) => style.weight), [400, 500, 600, 700]);
    assert.equal(potro.styles.length, 4);
    assert.equal(potro.fileCount, 4);
    assert.equal(potro.totalBytes, 282936);
    assert.equal(
      potro.styles[3].cdnUrl,
      "https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/potro-sans-bangla/v1.0.0/potrosansbangla-bold.woff2",
    );
    assert.deepEqual(potro.scripts, ["Bangla"]);
    assert.ok(["Bangla", "Sans", "Body", "UI"].every((tag) => potro.tags.includes(tag)));

    const hadi = manifest.fonts.find((font) => font.slug === "hadi");
    assert.equal(hadi.familyName, "Hadi CDN");
    assert.equal(hadi.cssUrl, "https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/hadi/v1.0.0/font.css");
    assert.deepEqual(hadi.styles.map((style) => style.label), ["400 Regular", "400 Regular Italic"]);
    assert.deepEqual(hadi.styles.map((style) => style.style), ["normal", "italic"]);
    assert.equal(hadi.styles[0].file, "hadi-regular.woff2", "the regular face should be first so it is the card specimen");
    assert.equal(hadi.styles[1].weightLabel, "400 Regular");
    assert.equal(hadi.styles[1].styleLabel, "Italic");
    assert.equal(hadi.totalBytes, 67232);
    assert.equal(
      hadi.styles[1].cdnUrl,
      "https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.0.0/fonts/hadi/v1.0.0/hadi-italic.woff2",
    );
    assert.deepEqual(hadi.scripts, ["Bangla"]);
    assert.ok(hadi.tags.includes("Display"));
    assert.ok(hadi.tags.includes("Italic"));
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("a new font folder is discovered automatically and becomes live once tagged", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "font-cdn-manifest-"));
  try {
    copyFonts(tempRoot);
    git(tempRoot, "init", "-q");
    git(tempRoot, "add", "-A");
    git(tempRoot, "commit", "-q", "-m", "Import existing fonts");
    git(tempRoot, "tag", "v1.0.0");

    const baseline = buildManifest({ root: tempRoot, owner: "fakir-8", name: "font-cdn", generatedAt: FIXED_TIME });
    assert.equal(baseline.stats.discoveredFontCount, 5);
    assert.equal(baseline.stats.fontCount, 5);
    assert.equal(baseline.stats.styleCount, 9);
    assert.equal(baseline.stats.totalWoff2Bytes, 630344);

    const dummyDir = path.join(tempRoot, "fonts", "demo-mono", "v1.0.0");
    fs.mkdirSync(dummyDir, { recursive: true });
    const sourceWoff2 = path.join(tempRoot, "fonts", "inter-tight", "v1.0.0", "intertight-regular.woff2");
    fs.copyFileSync(sourceWoff2, path.join(dummyDir, "demo-mono-regular.woff2"));
    fs.copyFileSync(sourceWoff2, path.join(dummyDir, "demo-mono-bold-italic.woff2"));
    fs.writeFileSync(
      path.join(dummyDir, "font.css"),
      `@font-face {
  font-family: "Demo Mono CDN";
  src: url("./demo-mono-regular.woff2") format("woff2");
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}

@font-face {
  font-family: "Demo Mono CDN";
  src: url("./demo-mono-bold-italic.woff2") format("woff2");
  font-weight: 700;
  font-style: italic;
  font-display: swap;
}
`,
    );

    const untagged = buildManifest({ root: tempRoot, owner: "fakir-8", name: "font-cdn", generatedAt: FIXED_TIME });
    assert.equal(untagged.stats.discoveredFontCount, 6);
    assert.equal(untagged.stats.fontCount, 5);
    assert.equal(untagged.stats.hiddenFontCount, 1);
    assert.equal(untagged.stats.styleCount, 9);
    const pendingDummy = untagged.fonts.find((font) => font.slug === "demo-mono");
    assert.ok(pendingDummy, "dummy font should be discovered from its folder");
    assert.equal(pendingDummy.tagVerified, false);
    assert.equal(pendingDummy.name, "Demo Mono");
    assert.deepEqual(pendingDummy.scripts, ["Latin"]);
    assert.ok(pendingDummy.tags.includes("Mono"));
    assert.equal(pendingDummy.styles.length, 2);
    assert.deepEqual(
      pendingDummy.styles.map((style) => style.label),
      ["400 Regular", "700 Bold Italic"],
    );
    assert.ok(untagged.warnings.some((warning) => warning.includes("fonts/demo-mono/v1.0.0")));

    git(tempRoot, "add", "-A");
    git(tempRoot, "commit", "-q", "-m", "Add Demo Mono");
    git(tempRoot, "tag", "v1.1.0");

    const tagged = buildManifest({ root: tempRoot, owner: "fakir-8", name: "font-cdn", generatedAt: FIXED_TIME });
    assert.equal(tagged.cdn.latestTag, "v1.1.0");
    assert.equal(tagged.stats.discoveredFontCount, 6);
    assert.equal(tagged.stats.fontCount, 6);
    assert.equal(tagged.stats.styleCount, 11);
    assert.equal(tagged.stats.totalWoff2Bytes, 630344 + 107872 + 107872);
    assert.deepEqual(tagged.facets, { Bangla: 4, Latin: 2, Display: 2, Mono: 1 });

    const dummy = tagged.fonts.find((font) => font.slug === "demo-mono");
    assert.equal(dummy.tagVerified, true);
    assert.equal(dummy.tag, "v1.1.0");
    assert.equal(dummy.familyName, "Demo Mono CDN");
    assert.equal(dummy.styles[0].weightLabel, "400 Regular");
    assert.equal(dummy.styles[1].weightLabel, "700 Bold");
    assert.equal(dummy.styles[1].styleLabel, "Italic");
    assert.equal(dummy.styles[1].label, "700 Bold Italic");
    assert.equal(
      dummy.cssUrl,
      "https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.1.0/fonts/demo-mono/v1.0.0/font.css",
    );
    assert.equal(
      dummy.styles[1].cdnUrl,
      "https://cdn.jsdelivr.net/gh/fakir-8/font-cdn@v1.1.0/fonts/demo-mono/v1.0.0/demo-mono-bold-italic.woff2",
    );
    assert.deepEqual(tagged.warnings, []);

    const oldFont = tagged.fonts.find((font) => font.slug === "kalpurush");
    assert.equal(oldFont.tag, "v1.1.0", "existing fonts should use the newest tag that contains them");
    const potro = tagged.fonts.find((font) => font.slug === "potro-sans-bangla");
    assert.equal(potro.tag, "v1.1.0");
    assert.match(potro.cssUrl, /@v1\.1\.0\/fonts\/potro-sans-bangla\/v1\.0\.0\/font\.css$/);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("fails loudly when font.css points to a missing WOFF2 file", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "font-cdn-missing-"));
  try {
    copyFonts(tempRoot);
    const cssPath = path.join(tempRoot, "fonts", "kalpurush", "v1.0.0", "font.css");
    const css = fs.readFileSync(cssPath, "utf8").replace("kalpurush-regular.woff2", "missing-file.woff2");
    fs.writeFileSync(cssPath, css);

    assert.throws(
      () => buildManifest({ root: tempRoot, owner: "fakir-8", name: "font-cdn", generatedAt: FIXED_TIME }),
      /references missing WOFF2 file "missing-file\.woff2"/,
    );
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
