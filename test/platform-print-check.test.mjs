import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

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

test("the check knows a printed page by its look, and a blank or strange page is no page", () => {
  const { recognise } = createRequire(import.meta.url)("../platform-check/paper.js");
  const page = (...ink) => ({ ink });
  const preview = [page(9, 0, 0, 9), page(0, 9, 9, 0)];
  assert.deepEqual(recognise([page(0, 8, 9, 0), page(9, 0, 1, 9)], preview), [2, 1]);
  assert.deepEqual(recognise([page(0, 0, 0, 0)], preview), [null]);
  assert.deepEqual(recognise([page(9, 9, 9, 9, 9, 9)], preview), [null]);
  assert.deepEqual(recognise([page(0, 0, 0, 9), page(1, 0, 0, 0)], [page(9, 9, 9, 9)]), [null, null]);
});

test("the check on the installed products covers all ten, can only read, and takes only builds of the main branch", () => {
  const installed = read(".github/workflows/installed-print-check.yml");
  assert.match(installed, /product: \[Pages, Sheets, Decks, Notes, Database, Forms, Lists, Planner, To-Do, Workspace\]/);
  assert.doesNotMatch(installed, /self-hosted|secrets\.|: write|schedule:|pull_request_target/);
  for (const [, action] of installed.matchAll(/uses:\s*(\S+)/g)) assert.match(action, /@[0-9a-f]{40}$/);
  const fetching = read("platform-check/fetch-installer.sh");
  assert.ok(fetching.includes('.workflow_run.head_branch == "main" and .workflow_run.head_repository_id == .workflow_run.repository_id'));
});

test("a line that a printer driver moves by a hair is still the same page, and another page is not", () => {
  const { alike, soften } = createRequire(import.meta.url)("../platform-check/paper.js");
  // Ten squares across and ten down, with one line on the row that is named.
  const page = (row) => soften({ width: 60, ink: Array.from({ length: 100 }, (_, index) => (Math.floor(index / 10) === row ? 9 : 0)) });
  assert.ok(alike(page(2), page(3)) >= 0.45);
  assert.equal(alike(page(2), page(7)), 0);
  assert.equal(alike(page(2), soften({ width: 60, ink: Array(100).fill(0) })), 0);
});
