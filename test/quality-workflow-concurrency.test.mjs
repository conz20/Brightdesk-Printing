import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/quality.yml", import.meta.url), "utf8");
const jobsIndex = workflow.indexOf("jobs:");
const workflowLevel = workflow.slice(0, jobsIndex);
const macJob = workflow.slice(workflow.indexOf("  test:"));

test("keeps the Apple Silicon macOS quality job on its own non-cancelling queue", () => {
  assert.doesNotMatch(workflowLevel, /concurrency:/);
  assert.match(macJob, /concurrency:\s*[\r\n]+\s*group:\s*printing-quality-macos-/);
  assert.match(macJob, /cancel-in-progress:\s*false/);
  assert.doesNotMatch(workflow, /^\s*queue:\s*max\s*$/m);
});
