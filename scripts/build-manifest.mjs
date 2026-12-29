#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest } from "./lib/manifest.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--help" || token === "-h") {
      args.help = true;
      continue;
    }
    if (!token.startsWith("--")) throw new Error(`Unexpected argument: ${token}`);
    const equals = token.indexOf("=");
    const key = (equals === -1 ? token : token.slice(0, equals)).slice(2);
    let value;
    if (equals !== -1) value = token.slice(equals + 1);
    else {
      value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) throw new Error(`Missing value for --${key}`);
      index += 1;
    }
    args[key] = value;
  }
  return args;
}

function printHelp() {
  console.log(`Usage: node scripts/build-manifest.mjs [options]

Walks fonts/<family>/<version>/font.css, verifies every WOFF2 reference,
resolves the newest git tag that contains each bundle, and writes a manifest.

Options:
  --out <path>     Output path (default: dist/fonts-manifest.json)
  --root <path>    Repository root (default: parent of scripts/)
  --owner <name>   GitHub owner override
  --name <repo>    GitHub repository name override
  --help           Show this help
`);
}

try {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  const root = path.resolve(args.root || REPO_ROOT);
  const manifest = buildManifest({ root, owner: args.owner, name: args.name });
  const outPath = path.resolve(root, args.out || path.join("dist", "fonts-manifest.json"));

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const { stats } = manifest;
  console.log(`Manifest written: ${path.relative(root, outPath) || outPath}`);
  console.log(
    `Fonts: ${stats.fontCount} published of ${stats.discoveredFontCount} discovered | Styles: ${stats.styleCount} | WOFF2: ${stats.totalWoff2Bytes.toLocaleString("en-US")} bytes (${stats.totalWoff2Kb.toFixed(2)} KB) | Release tag: ${manifest.cdn.latestTag}`,
  );
  for (const font of manifest.fonts) {
    const state = font.tagVerified ? font.tag : `${font.tag} (untagged)`;
    console.log(
      `  - ${font.name} [${font.slug}] ${font.version} -> ${font.tag} | ${font.styles.map((style) => style.label).join(", ")} | ${font.cssUrl}`,
    );
  }
  if (manifest.warnings.length) {
    for (const warning of manifest.warnings) console.warn(`Warning: ${warning}`);
  }
} catch (error) {
  console.error(`build-manifest failed: ${error.message}`);
  process.exit(1);
}
