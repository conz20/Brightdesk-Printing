#!/usr/bin/env node
/**
 * Copy the shared Print page and printer support into a Brightdesk product, so
 * the product prints offline and its installer needs nothing else.
 *
 *   node scripts/sync-to-product.mjs <product folder>
 *   node scripts/sync-to-product.mjs <product folder> --check
 *
 * Only committed files are copied. `printing-vendored.json` records the exact
 * commit and a SHA-256 for every file; --check confirms nothing has changed.
 * Words of the Print page that a product's language files lack are added; words
 * a product already has are left as they are.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NAME = "brightdesk-printing";
const WANTED = [
  "desktop/package.json",
  "desktop/print-page.js",
  "desktop/print-paper.js",
  "desktop/print-service.js",
  "desktop/print-settings.js",
  "desktop/safe-save.js",
  "src/printer-capabilities.mjs",
  "src/printer-settings.mjs",
  "src/printer-states.mjs",
  "src/printing-error.mjs",
];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

const args = process.argv.slice(2);
const check = args.includes("--check");
const [product] = args.filter((value) => value !== "--check");
if (!product || !fs.existsSync(path.join(product, "src"))) {
  console.error("Usage: sync-to-product.mjs <product folder> [--check]");
  process.exit(1);
}
const vendor = path.resolve(product, "src", "vendor");
const recordPath = path.join(vendor, "printing-vendored.json");

if (check) {
  const { files } = JSON.parse(fs.readFileSync(recordPath, "utf8"));
  const changed = Object.entries(files).filter(([name, sha]) => {
    const file = path.join(vendor, name);
    return !fs.existsSync(file) || digest(fs.readFileSync(file)) !== sha;
  });
  for (const [name] of changed) console.error(`Changed or missing: ${name}`);
  console.log(`${Object.keys(files).length - changed.length} of ${Object.keys(files).length} printing files match.`);
  process.exit(changed.length ? 1 : 0);
}

const git = (...command) => execFileSync("git", ["-C", ROOT, ...command], { maxBuffer: 64 * 1024 * 1024 });
const record = {
  note: "Copied by Brightdesk-Printing/scripts/sync-to-product.mjs. Do not edit these files here.",
  source: git("rev-parse", "HEAD").toString().trim(),
  files: {},
};
// Every file is read before the old copy goes, so a missing one leaves the product as it was.
const copies = WANTED.map((file) => [file, git("show", `HEAD:${file}`)]);
fs.rmSync(path.join(vendor, NAME), { recursive: true, force: true });
for (const [file, bytes] of copies) {
  const target = path.join(vendor, NAME, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
  record.files[`${NAME}/${file}`] = digest(bytes);
}
fs.writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);

let added = 0;
const languages = path.resolve(product, "src", "window-words");
for (const file of fs.existsSync(languages) ? fs.readdirSync(languages) : []) {
  // The page is written in English, so the variants of English need no words of ours.
  if (/^en-[A-Z]{2}\.json$/.test(file)) continue;
  const shared = JSON.parse(git("show", `HEAD:desktop/words/${file}`).toString());
  const target = path.join(languages, file);
  const own = JSON.parse(fs.readFileSync(target, "utf8"));
  const missing = Object.entries(shared).filter(([english]) => !Object.hasOwn(own, english));
  if (!missing.length) continue;
  added += missing.length;
  fs.writeFileSync(target, `${JSON.stringify({ ...own, ...Object.fromEntries(missing) }, null, 2)}\n`);
}
console.log(`Copied ${copies.length} files into ${path.basename(path.resolve(product))} and added ${added} translated words.`);
