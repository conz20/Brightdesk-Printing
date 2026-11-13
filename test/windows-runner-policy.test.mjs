import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const workflowPath = fileURLToPath(
  new URL("../.github/workflows/quality.yml", import.meta.url),
);
const workflow = await readFile(workflowPath, "utf8");

test("Windows native helper verification uses the existing private Windows runner", () => {
  assert.ok(workflow.includes("runs-on: [self-hosted, Windows, X64]"));
  assert.ok(workflow.includes("if: github.event_name == 'pull_request'"));
  assert.doesNotMatch(workflow, /windows-latest/);
  assert.doesNotMatch(workflow, /pull_request\.head\.sha ==/);
});

test("Windows native helper verification compiles and smoke-tests the checked-in helper", () => {
  const windowsJob = workflow.slice(workflow.indexOf("  windows:"));
  assert.match(windowsJob, /npm test/);
  assert.match(windowsJob, /npm run build:windows-discovery/);
});

test("verification jobs queue instead of cancelling earlier attempts", () => {
  assert.match(
    workflow,
    /concurrency:\s*\n\s*group:[^\n]+\n\s*queue:\s*max\s*\n\s*cancel-in-progress:\s*false/,
  );
});
