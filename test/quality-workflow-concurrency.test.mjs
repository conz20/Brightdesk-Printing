import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/quality.yml", import.meta.url), "utf8");
const jobsIndex = workflow.indexOf("jobs:");
const workflowLevel = workflow.slice(0, jobsIndex);
const macStart = workflow.indexOf("  test:");
const windowsStart = workflow.indexOf("  windows:");
const macJob = workflow.slice(macStart, windowsStart);
const windowsJob = workflow.slice(windowsStart);

test("keeps macOS and Windows quality jobs on independent safe queues", () => {
  assert.doesNotMatch(workflowLevel, /concurrency:/);
  assert.match(macJob, /concurrency:\s*[\r\n]+\s*group:\s*printing-quality-macos-/);
  assert.match(windowsJob, /concurrency:\s*[\r\n]+\s*group:\s*printing-quality-windows-/);
  assert.match(macJob, /cancel-in-progress:\s*false/);
  assert.match(windowsJob, /cancel-in-progress:\s*false/);
  assert.doesNotMatch(workflow, /^\s*queue:\s*max\s*$/m);
});
