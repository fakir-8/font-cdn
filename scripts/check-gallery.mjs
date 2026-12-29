#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateSite } from "./lib/validate.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");

const argv = process.argv.slice(2);
let distArg = "dist";
for (let index = 0; index < argv.length; index += 1) {
  if (argv[index] === "--dist") {
    distArg = argv[index + 1];
    if (!distArg) {
      console.error("Missing value for --dist");
      process.exit(1);
    }
    index += 1;
  } else if (argv[index] === "--help" || argv[index] === "-h") {
    console.log("Usage: node scripts/check-gallery.mjs [--dist dist]");
    process.exit(0);
  } else {
    console.error(`Unknown argument: ${argv[index]}`);
    process.exit(1);
  }
}

const distDir = path.resolve(REPO_ROOT, distArg);

try {
  const summary = validateSite({ distDir, repoRoot: REPO_ROOT });
  console.log(
    `PASS gallery lint: ${summary.checks} checks | ${summary.fontCount} published fonts | ${summary.styleCount} styles | ${summary.relativePaths} relative paths | 0 broken paths`,
  );
} catch (error) {
  console.error(`FAIL gallery lint: ${error.message}`);
  if (Array.isArray(error.issues)) {
    for (const issue of error.issues) console.error(`  - ${issue}`);
  }
  process.exit(1);
}
