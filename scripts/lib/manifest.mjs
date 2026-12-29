import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const SCHEMA_VERSION = 1;
export const FACET_TAGS = ["Bangla", "Latin", "Display", "Mono"];
export const DEFAULT_OWNER = "fakir-8";
export const DEFAULT_REPO = "font-cdn";

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const GENERIC_FAMILIES = new Set(["serif", "sans-serif", "monospace", "system-ui", "cursive", "fantasy"]);
const WEIGHT_NAMES = {
  100: "Thin",
  200: "ExtraLight",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "SemiBold",
  700: "Bold",
  800: "ExtraBold",
  900: "Black",
};

function toPosix(value) {
  return value.split(path.sep).join("/");
}

function unique(values) {
  return [...new Set(values.filter((value) => value !== undefined && value !== null && value !== ""))];
}

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isDirectory(dirPath) {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function readJsonOptional(filePath) {
  if (!isFile(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("expected a JSON object");
    }
    return parsed;
  } catch (error) {
    throw new Error(`Invalid JSON in ${filePath}: ${error.message}`);
  }
}

function mergeMeta(base, override) {
  const merged = { ...base, ...override };
  if (base.preview || override.preview) merged.preview = { ...(base.preview || {}), ...(override.preview || {}) };
  if (base.license || override.license) merged.license = { ...(base.license || {}), ...(override.license || {}) };
  return merged;
}

function roundKb(bytes) {
  return Number((bytes / 1024).toFixed(2));
}

function titleCase(slug) {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => (word.length <= 3 && /^[a-z]+$/i.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

function runGit(root, args) {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

export function parseVersion(value) {
  const match = VERSION_RE.exec(String(value).trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] || "",
  };
}

export function compareSemver(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left && !right) return String(a).localeCompare(String(b));
  if (!left) return -1;
  if (!right) return 1;
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  if (left.patch !== right.patch) return left.patch - right.patch;
  if (left.prerelease === right.prerelease) return 0;
  if (!left.prerelease) return 1;
  if (!right.prerelease) return -1;
  return left.prerelease.localeCompare(right.prerelease, "en", { numeric: true });
}

export function detectRepository(root, overrides = {}) {
  let owner = overrides.owner || "";
  let name = overrides.name || "";

  if ((!owner || !name) && process.env.GITHUB_REPOSITORY && process.env.GITHUB_REPOSITORY.includes("/")) {
    const [envOwner, envName] = process.env.GITHUB_REPOSITORY.split("/");
    owner = owner || envOwner;
    name = name || envName;
  }

  if (!owner || !name) {
    const remote = runGit(root, ["remote", "get-url", "origin"]);
    const match = remote ? /github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(remote) : null;
    if (match) {
      owner = owner || match[1];
      name = name || match[2];
    }
  }

  let defaultBranch = "main";
  const originHead = runGit(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (originHead && originHead.startsWith("origin/")) defaultBranch = originHead.slice("origin/".length);
  if (process.env.GITHUB_REF_NAME && process.env.GITHUB_REF_TYPE === "branch") {
    defaultBranch = process.env.GITHUB_DEFAULT_BRANCH || defaultBranch;
  }

  return {
    owner: owner || DEFAULT_OWNER,
    name: name || DEFAULT_REPO,
    defaultBranch,
  };
}

export function loadGitContext(root) {
  const rawTags = runGit(root, ["tag", "--list", "v*"]) || "";
  const tags = unique(rawTags.split(/\r?\n/))
    .filter((tag) => parseVersion(tag))
    .sort((a, b) => compareSemver(b, a));

  const containsCache = new Map();
  function tagContains(tag, repoPath) {
    const cacheKey = `${tag}:${repoPath}`;
    if (containsCache.has(cacheKey)) return containsCache.get(cacheKey);
    const result = runGit(root, ["cat-file", "-e", `${tag}:${repoPath}`]);
    const exists = result !== null;
    containsCache.set(cacheKey, exists);
    return exists;
  }

  return { tags, latestTag: tags[0] || null, tagContains };
}

function canonicalScript(value) {
  const text = String(value).trim();
  if (/^(bangla|bengali|bn)$/i.test(text)) return "Bangla";
  if (/^(latin|en)$/i.test(text)) return "Latin";
  return text;
}

function canonicalTag(value) {
  const text = String(value).trim();
  if (/^(bangla|bengali)$/i.test(text)) return "Bangla";
  if (/^latin$/i.test(text)) return "Latin";
  if (/^display$/i.test(text)) return "Display";
  if (/^(mono|monospace)$/i.test(text)) return "Mono";
  return text;
}

function inferScripts(text) {
  if (/bangla|bengali|kalpurush|solaiman|siyam|rupali|charukola|mukti|sutonny|anek|hind[\s-]*siliguri/i.test(text)) {
    return ["Bangla"];
  }
  return ["Latin"];
}

function inferTags(text) {
  const tags = [];
  if (/mono|monospace|code|console/i.test(text)) tags.push("Mono");
  if (/display|tight|grotesk|headline/i.test(text)) tags.push("Display");
  return tags;
}

function unquoteCss(value) {
  const trimmed = String(value).trim();
  const match = /^(["'])([\s\S]*)\1$/.exec(trimmed);
  return match ? match[2].trim() : trimmed;
}

function extractDescriptor(block, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|;)\\s*${escaped}\\s*:\\s*([^;]+)`, "i").exec(block);
  return match ? match[1].trim() : "";
}

function parseWeightSpec(raw, label) {
  const value = String(raw || "400").trim().toLowerCase();
  if (value === "normal") return { weight: 400, weightRange: null };
  if (value === "bold") return { weight: 700, weightRange: null };
  const match = /^(\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?))?$/.exec(value);
  if (!match) throw new Error(`${label}: unsupported font-weight "${raw}"`);
  if (match[2]) {
    const min = Math.round(Number(match[1]));
    const max = Math.round(Number(match[2]));
    if (min >= max || min < 1 || max > 1000) throw new Error(`${label}: invalid font-weight range "${raw}"`);
    return { weight: min, weightRange: [min, max] };
  }
  const weight = Math.round(Number(match[1]));
  if (weight < 1 || weight > 1000) throw new Error(`${label}: invalid font-weight "${raw}"`);
  return { weight, weightRange: null };
}

function describeFace({ weight, weightRange, style }) {
  const weightName = weightRange ? "Variable" : WEIGHT_NAMES[weight] || "Weight";
  const weightLabel = weightRange ? `${weightRange[0]}\u2013${weightRange[1]} Variable` : `${weight} ${weightName}`;
  const normalizedStyle = style === "normal" ? "Normal" : style.charAt(0).toUpperCase() + style.slice(1);
  return {
    weightName,
    weightLabel,
    styleLabel: normalizedStyle,
    label: style === "normal" ? weightLabel : `${weightLabel} ${normalizedStyle}`,
  };
}

function resolveLocalWoff2(versionAbs, rawUrl, label) {
  const raw = String(rawUrl || "").trim();
  if (!raw) throw new Error(`${label}: empty url() in @font-face src`);
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(raw) || /^data:/i.test(raw) || /^blob:/i.test(raw)) {
    throw new Error(`${label}: font.css must use relative .woff2 URLs, found "${raw}"`);
  }
  const clean = raw.split(/[?#]/)[0];
  let decoded;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    throw new Error(`${label}: invalid URL encoding in "${raw}"`);
  }
  const abs = path.resolve(versionAbs, decoded);
  const relative = path.relative(versionAbs, abs);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`${label}: url("${raw}") escapes the version folder`);
  }
  const file = toPosix(relative);
  if (!file.toLowerCase().endsWith(".woff2")) {
    throw new Error(`${label}: url("${raw}") is not a .woff2 file`);
  }
  if (!isFile(abs)) {
    throw new Error(`${label}: references missing WOFF2 file "${file}"`);
  }
  return { abs, file };
}

function parseFontCss(cssText, versionAbs, label) {
  const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, "");
  const blockRe = /@font-face\s*\{([\s\S]*?)\}/gi;
  const faces = [];
  let blockCount = 0;
  let match;

  while ((match = blockRe.exec(clean)) !== null) {
    blockCount += 1;
    const block = match[1].trim();
    const faceLabel = `${label} (@font-face #${blockCount})`;
    const familyRaw = extractDescriptor(block, "font-family");
    if (!familyRaw) throw new Error(`${faceLabel}: missing font-family`);
    const family = unquoteCss(familyRaw);
    if (!family) throw new Error(`${faceLabel}: empty font-family`);

    const style = (extractDescriptor(block, "font-style") || "normal").toLowerCase().replace(/\s+/g, " ");
    const styleBase = style.split(" ")[0];
    if (!["normal", "italic", "oblique"].includes(styleBase)) {
      throw new Error(`${faceLabel}: unsupported font-style "${style}"`);
    }

    const weight = parseWeightSpec(extractDescriptor(block, "font-weight"), faceLabel);
    const fontDisplay = (extractDescriptor(block, "font-display") || "swap").toLowerCase();
    if (!["auto", "block", "swap", "fallback", "optional"].includes(fontDisplay)) {
      throw new Error(`${faceLabel}: unsupported font-display "${fontDisplay}"`);
    }

    const src = extractDescriptor(block, "src");
    if (!src) throw new Error(`${faceLabel}: missing src`);
    const urls = [...src.matchAll(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^)'"\s]+))\s*\)/gi)].map(
      (urlMatch) => urlMatch[1] || urlMatch[2] || urlMatch[3],
    );
    if (!urls.length) throw new Error(`${faceLabel}: src has no url()`);

    for (const rawUrl of urls) {
      const resolved = resolveLocalWoff2(versionAbs, rawUrl, faceLabel);
      faces.push({
        family,
        file: resolved.file,
        weight: weight.weight,
        weightRange: weight.weightRange,
        style,
        fontDisplay,
      });
    }
  }

  if (!blockCount) throw new Error(`${label}: no @font-face rules found`);
  const families = unique(faces.map((face) => face.family));
  if (families.length !== 1) {
    throw new Error(`${label}: expected one font-family per bundle, found ${families.join(", ")}`);
  }

  return { family: families[0], faces };
}

function collectWoff2Files(dir, prefix = "") {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectWoff2Files(abs, relative));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".woff2")) files.push(relative);
  }
  return files;
}

function validateVersionBundle(root, familySlug, versionFolder) {
  const versionRel = toPosix(path.join("fonts", familySlug, versionFolder));
  const versionAbs = path.join(root, versionRel);
  const cssAbs = path.join(versionAbs, "font.css");
  const label = `${versionRel}/font.css`;

  if (!isFile(cssAbs)) throw new Error(`${versionRel}: missing font.css`);
  const cssText = fs.readFileSync(cssAbs, "utf8");
  const parsed = parseFontCss(cssText, versionAbs, label);
  const woff2Files = collectWoff2Files(versionAbs);
  if (!woff2Files.length) throw new Error(`${versionRel}: no .woff2 files found`);

  const referenced = new Set(parsed.faces.map((face) => face.file));
  const unreferenced = woff2Files.filter((file) => !referenced.has(file)).sort();
  if (unreferenced.length) {
    throw new Error(`${versionRel}: WOFF2 file(s) not referenced by any @font-face rule: ${unreferenced.join(", ")}`);
  }

  const bytesByFile = new Map(
    woff2Files.map((file) => [file, fs.statSync(path.join(versionAbs, file)).size]),
  );

  return { versionFolder, versionRel, versionAbs, cssRel: `${versionRel}/font.css`, cssText, ...parsed, woff2Files, bytesByFile };
}

function resolveTag(gitContext, cssRel, versionFolder) {
  for (const tag of gitContext.tags) {
    if (gitContext.tagContains(tag, cssRel)) return { tag, tagVerified: true };
  }
  const fallback =
    gitContext.latestTag || (versionFolder.startsWith("v") ? versionFolder : `v${versionFolder}`);
  return { tag: fallback, tagVerified: false };
}

function buildCdnUrl(owner, name, tag, repoPath) {
  const encodedPath = repoPath
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `https://cdn.jsdelivr.net/gh/${owner}/${name}@${encodeURIComponent(tag)}/${encodedPath}`;
}

function findLicense(root, familyAbs, versionAbs, metaLicense = {}) {
  const preferred = typeof metaLicense.file === "string" ? metaLicense.file : null;
  const candidates = unique([preferred, "OFL.txt", "OFL.md", "LICENSE", "LICENSE.txt", "LICENSE.md"]);
  const searchDirs = [versionAbs, familyAbs];

  for (const dir of searchDirs) {
    for (const candidate of candidates) {
      if (!candidate) continue;
      const abs = path.resolve(dir, candidate);
      const relativeToDir = path.relative(dir, abs);
      if (relativeToDir.startsWith("..") || path.isAbsolute(relativeToDir)) continue;
      if (isFile(abs)) {
        const isOfl = /ofl/i.test(candidate) || /open font license/i.test(String(metaLicense.name || ""));
        return {
          name: metaLicense.name || (isOfl ? "SIL Open Font License 1.1" : "See license file"),
          url: metaLicense.url || (isOfl ? "https://openfontlicense.org" : ""),
          path: toPosix(path.relative(root, abs)),
          file: path.basename(abs),
          needsCdnUrl: true,
        };
      }
    }
  }

  return {
    name: metaLicense.name || "See source repository",
    url: metaLicense.url || "",
    path: null,
    file: null,
    needsCdnUrl: false,
  };
}

function buildFont(root, familySlug, familyAbs, versionFolder, gitContext, repository) {
  const bundle = validateVersionBundle(root, familySlug, versionFolder);
  const { owner, name: repoName } = repository;
  const meta = mergeMeta(
    readJsonOptional(path.join(familyAbs, "meta.json")),
    readJsonOptional(path.join(bundle.versionAbs, "meta.json")),
  );

  const { tag, tagVerified } = resolveTag(gitContext, bundle.cssRel, versionFolder);
  const cdnFor = (repoPath) => buildCdnUrl(owner, repoName, tag, repoPath);
  const cssUrl = cdnFor(bundle.cssRel);

  const displayName = String(meta.name || bundle.family.replace(/\s+CDN$/i, "").trim() || titleCase(familySlug)).trim();
  const scripts = unique(
    (Array.isArray(meta.scripts) && meta.scripts.length ? meta.scripts : inferScripts(`${familySlug} ${displayName}`)).map(
      canonicalScript,
    ),
  );
  if (!scripts.length) scripts.push("Latin");

  const tags = unique([
    ...scripts,
    ...(Array.isArray(meta.tags) ? meta.tags : []).map(canonicalTag),
    ...inferTags(`${familySlug} ${displayName}`),
  ]);
  if (!tags.length) tags.push("Display");

  const generic = GENERIC_FAMILIES.has(meta.generic)
    ? meta.generic
    : tags.includes("Mono")
      ? "monospace"
      : tags.includes("Serif")
        ? "serif"
        : "sans-serif";

  const fallbackFamilies = unique(
    (Array.isArray(meta.fallbackFamilies) ? meta.fallbackFamilies : [])
      .map((value) => String(value).trim())
      .filter((value) => value && value !== bundle.family && !GENERIC_FAMILIES.has(value)),
  );

  const isBangla = scripts.includes("Bangla");
  const preview = {
    large:
      typeof meta.preview?.large === "string" && meta.preview.large.trim()
        ? meta.preview.large
        : isBangla
          ? "আমার সোনার বাংলা"
          : "The quick brown fox",
    small:
      typeof meta.preview?.small === "string" && meta.preview.small.trim()
        ? meta.preview.small
        : isBangla
          ? "ক্ষ, জ্ঞ, ন্ত্র, স্ক্র, কৃষ্ণ, ৳ ১,২৩৪.৫৬"
          : "ABCDEFGHIJKLMNOPQRSTUVWXYZ · 0123456789",
  };

  const styleOrder = (style) => (style === "normal" ? 0 : style.startsWith("italic") ? 1 : 2);
  const facesSorted = [...bundle.faces].sort(
    (a, b) =>
      a.weight - b.weight ||
      styleOrder(a.style) - styleOrder(b.style) ||
      a.style.localeCompare(b.style) ||
      a.file.localeCompare(b.file) ||
      String(a.weightRange || "").localeCompare(String(b.weightRange || "")),
  );

  const seenStyles = new Set();
  const styles = [];
  for (const face of facesSorted) {
    const key = `${face.file}|${face.weight}|${(face.weightRange || []).join("-")}|${face.style}|${face.fontDisplay}`;
    if (seenStyles.has(key)) continue;
    seenStyles.add(key);
    const bytes = bundle.bytesByFile.get(face.file);
    const labels = describeFace(face);
    styles.push({
      file: face.file,
      path: `${bundle.versionRel}/${face.file}`,
      cdnUrl: cdnFor(`${bundle.versionRel}/${face.file}`),
      bytes,
      kb: roundKb(bytes),
      format: "woff2",
      weight: face.weight,
      weightRange: face.weightRange,
      isVariable: Boolean(face.weightRange),
      weightName: labels.weightName,
      weightLabel: labels.weightLabel,
      style: face.style,
      styleLabel: labels.styleLabel,
      label: labels.label,
      fontDisplay: face.fontDisplay,
    });
  }

  const totalBytes = [...bundle.bytesByFile.values()].reduce((sum, bytes) => sum + bytes, 0);
  const license = findLicense(root, familyAbs, bundle.versionAbs, meta.license || {});
  const repoUrl = `https://github.com/${owner}/${repoName}`;
  const source =
    typeof meta.source === "string" && meta.source.trim()
      ? meta.source.trim()
      : `${repoUrl}/tree/${tag}/${bundle.versionRel}`;

  return {
    id: familySlug,
    slug: familySlug,
    name: displayName,
    familyName: bundle.family,
    version: versionFolder,
    tag,
    tagVerified,
    description:
      typeof meta.description === "string" && meta.description.trim()
        ? meta.description.trim()
        : "Open-source typeface served from the font-cdn release.",
    designer:
      typeof meta.designer === "string" && meta.designer.trim() ? meta.designer.trim() : "Not listed",
    foundry:
      typeof meta.foundry === "string" && meta.foundry.trim()
        ? meta.foundry.trim()
        : "Independent / open-source",
    source,
    scripts,
    tags,
    generic,
    fallbackFamilies,
    preview,
    license: {
      name: license.name,
      url: license.url,
      path: license.path,
      cdnUrl: license.needsCdnUrl && license.path ? cdnFor(license.path) : null,
    },
    directory: bundle.versionRel,
    cssPath: bundle.cssRel,
    cssUrl,
    styles,
    styleCount: styles.length,
    fileCount: bundle.woff2Files.length,
    totalBytes,
    totalKb: roundKb(totalBytes),
  };
}

export function buildManifest(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const repository = detectRepository(root, { owner: options.owner, name: options.name });
  const gitContext = options.gitContext || loadGitContext(root);
  const fontsDir = path.join(root, "fonts");

  if (!isDirectory(fontsDir)) {
    throw new Error(`Fonts directory not found: ${fontsDir}`);
  }

  const familyDirs = fs
    .readdirSync(fontsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const fonts = [];
  for (const familySlug of familyDirs) {
    const familyAbs = path.join(fontsDir, familySlug);
    const versionFolders = fs
      .readdirSync(familyAbs, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => entry.name)
      .filter((folder) => parseVersion(folder) || isFile(path.join(familyAbs, folder, "font.css")));

    if (!versionFolders.length) {
      throw new Error(`fonts/${familySlug}: no versioned font folder found (expected fonts/<family>/<version>/font.css)`);
    }

    // Validate every version folder, then publish the newest semver bundle.
    const inspected = versionFolders.map((folder) => ({
      folder,
      bundle: validateVersionBundle(root, familySlug, folder),
    }));
    inspected.sort((a, b) => compareSemver(b.folder, a.folder));
    const latestFolder = inspected[0].folder;
    fonts.push(buildFont(root, familySlug, familyAbs, latestFolder, gitContext, repository));
  }

  fonts.sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));

  const published = fonts.filter((font) => font.tagVerified);
  const facets = Object.fromEntries(
    FACET_TAGS.map((tag) => [tag, published.filter((font) => font.tags.includes(tag)).length]),
  );
  const scripts = {};
  for (const font of published) {
    for (const script of font.scripts) scripts[script] = (scripts[script] || 0) + 1;
  }

  const styleCount = published.reduce((sum, font) => sum + font.styleCount, 0);
  const totalWoff2Bytes = published.reduce((sum, font) => sum + font.totalBytes, 0);
  const warnings = fonts
    .filter((font) => !font.tagVerified)
    .map(
      (font) =>
        `${font.directory} is not present in any v* git tag yet; it stays hidden in the gallery until a release tag containing it is pushed.`,
    );

  const generatedAt =
    options.generatedAt || (process.env.SOURCE_DATE_EPOCH ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString() : new Date().toISOString());

  const releaseTag =
    gitContext.latestTag || fonts.find((font) => font.tagVerified)?.tag || fonts[0]?.tag || "v1.0.0";
  const baseUrl = `https://cdn.jsdelivr.net/gh/${repository.owner}/${repository.name}`;

  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt,
    repository: {
      owner: repository.owner,
      name: repository.name,
      fullName: `${repository.owner}/${repository.name}`,
      defaultBranch: repository.defaultBranch,
      url: `https://github.com/${repository.owner}/${repository.name}`,
    },
    cdn: {
      provider: "jsDelivr",
      baseUrl,
      latestTag: releaseTag,
    },
    facets,
    stats: {
      discoveredFontCount: fonts.length,
      fontCount: published.length,
      hiddenFontCount: fonts.length - published.length,
      styleCount,
      totalWoff2Bytes,
      totalWoff2Kb: roundKb(totalWoff2Bytes),
      scripts,
      facets,
    },
    warnings,
    fonts,
  };
}

export function buildCdnUrlFor(owner, name, tag, repoPath) {
  return buildCdnUrl(owner, name, tag, repoPath);
}
