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

test("discovers every repository font with weights, styles, files, and pinned CDN URLs", () => {
  const manifest = buildManifest({
    root: REPO_ROOT,
    owner: "fakir-8",
    name: "font-cdn",
    generatedAt: FIXED_TIME,
  });

  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.cdn.latestTag, "v1.0.0");
  assert.equal(manifest.stats.discoveredFontCount, 3);
  assert.equal(manifest.stats.fontCount, 3);
  assert.equal(manifest.stats.styleCount, 3);
  assert.equal(manifest.stats.totalWoff2Bytes, 280176);
  assert.deepEqual(manifest.facets, { Bangla: 2, Latin: 1, Display: 1, Mono: 0 });
  assert.deepEqual(
    manifest.fonts.map((font) => font.slug).sort(),
    ["inter-tight", "kalpurush", "noto-sans-bengali"],
  );

  for (const font of manifest.fonts) {
    assert.equal(font.tag, "v1.0.0");
    assert.equal(font.tagVerified, true);
    assert.equal(font.version, "v1.0.0");
    assert.match(font.cssUrl, /^https:\/\/cdn\.jsdelivr\.net\/gh\/fakir-8\/font-cdn@v1\.0\.0\/fonts\//);
    assert.equal(font.styles.length, 1);
    assert.equal(font.styles[0].weight, 400);
    assert.equal(font.styles[0].label, "400 Regular");
    assert.equal(font.styles[0].style, "normal");
    assert.match(font.styles[0].cdnUrl, /^https:\/\/cdn\.jsdelivr\.net\/gh\/fakir-8\/font-cdn@v1\.0\.0\//);
    assert.ok(font.license.path.endsWith("OFL.txt"));
    assert.ok(fs.existsSync(path.join(REPO_ROOT, font.license.path)));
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
    assert.equal(baseline.stats.discoveredFontCount, 3);
    assert.equal(baseline.stats.fontCount, 3);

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
    assert.equal(untagged.stats.discoveredFontCount, 4);
    assert.equal(untagged.stats.fontCount, 3);
    assert.equal(untagged.stats.hiddenFontCount, 1);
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
    assert.equal(tagged.stats.discoveredFontCount, 4);
    assert.equal(tagged.stats.fontCount, 4);
    assert.equal(tagged.stats.styleCount, 5);
    assert.equal(tagged.facets.Mono, 1);
    assert.equal(tagged.facets.Latin, 2);
    assert.equal(tagged.facets.Bangla, 2);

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
