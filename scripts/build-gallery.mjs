#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateSite } from "./lib/validate.mjs";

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
  console.log(`Usage: node scripts/build-gallery.mjs [options]

Stages a self-contained static gallery in dist/ and validates every relative path.

Options:
  --manifest <path>  Manifest produced by build-manifest (default: dist/fonts-manifest.json)
  --source <path>    Gallery source folder (default: gallery)
  --out <path>       Output folder (default: dist)
  --help             Show this help
`);
}

try {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  const sourceDir = path.resolve(REPO_ROOT, args.source || "gallery");
  const outDir = path.resolve(REPO_ROOT, args.out || "dist");
  const manifestPath = path.resolve(REPO_ROOT, args.manifest || path.join("dist", "fonts-manifest.json"));

  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    throw new Error(`Gallery source folder not found: ${sourceDir}`);
  }
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest not found at ${path.relative(REPO_ROOT, manifestPath)}. Run scripts/build-manifest.mjs first.`);
  }

  const manifestText = fs.readFileSync(manifestPath, "utf8");
  const tempDir = `${outDir}.tmp-${process.pid}`;
  fs.rmSync(tempDir, { recursive: true, force: true });
  fs.mkdirSync(tempDir, { recursive: true });

  try {
    fs.cpSync(sourceDir, tempDir, {
      recursive: true,
      filter: (source) => {
        const base = path.basename(source);
        return base !== "fonts-manifest.json" && base !== ".DS_Store" && base !== "node_modules";
      },
    });

    fs.writeFileSync(
      path.join(tempDir, "fonts-manifest.json"),
      manifestText.endsWith("\n") ? manifestText : `${manifestText}\n`,
    );

    const summary = validateSite({ distDir: tempDir, repoRoot: REPO_ROOT });

    fs.rmSync(outDir, { recursive: true, force: true });
    fs.renameSync(tempDir, outDir);

    console.log(`Staged gallery: ${path.relative(REPO_ROOT, outDir) || outDir}`);
    console.log(
      `Validated ${summary.checks} checks | ${summary.fontCount} published fonts | ${summary.styleCount} styles | ${summary.relativePaths} relative paths | 0 broken`,
    );
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }
} catch (error) {
  console.error(`build-gallery failed: ${error.message}`);
  if (Array.isArray(error.issues)) {
    for (const issue of error.issues) console.error(`  - ${issue}`);
  }
  process.exit(1);
}
