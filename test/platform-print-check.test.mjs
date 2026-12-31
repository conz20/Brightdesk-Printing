import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const workflow = read(".github/workflows/platform-print-check.yml");

test("the check on Windows, macOS and Linux uses GitHub-hosted computers and can only read", () => {
  for (const computer of ["windows-latest", "macos-latest", "ubuntu-latest"]) assert.ok(workflow.includes(`os: ${computer}`), computer);
  assert.doesNotMatch(workflow, /self-hosted|secrets\.|: write/);
  assert.doesNotMatch(workflow, /schedule:|pull_request_target/);
  for (const [, action] of workflow.matchAll(/uses:\s*(\S+)/g)) assert.match(action, /@[0-9a-f]{40}$/);
});

test("the check uses the shared files themselves, not a copy", () => {
  assert.match(read("platform-check/main.js"), /require\(["']\.\.\/desktop\/print-service["']\)/);
  const page = read("platform-check/index.html");
  assert.match(page, /src="\.\.\/desktop\/print-settings\.js"/);
  assert.match(page, /src="\.\.\/desktop\/print-page\.js"/);
});

test("nothing of the check is copied into a product", () => {
  assert.doesNotMatch(read("scripts/sync-to-product.mjs"), /platform-check/);
});
