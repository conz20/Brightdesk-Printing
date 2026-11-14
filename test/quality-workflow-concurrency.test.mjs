import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const macWorkflow = readFileSync(new URL("../.github/workflows/quality.yml", import.meta.url), "utf8");
const windowsWorkflow = readFileSync(new URL("../.github/workflows/windows-quality.yml", import.meta.url), "utf8");
const jobsIndex = macWorkflow.indexOf("jobs:");
const workflowLevel = macWorkflow.slice(0, jobsIndex);
const macStart = macWorkflow.indexOf("  test:");
const macJob = macWorkflow.slice(macStart);

test("keeps macOS and Windows quality jobs on independent safe queues", () => {
  assert.doesNotMatch(workflowLevel, /concurrency:/);
  assert.match(macJob, /concurrency:\s*[\r\n]+\s*group:\s*printing-quality-macos-/);
  assert.match(windowsWorkflow, /concurrency:\s*[\r\n]+\s*group:\s*printing-quality-windows-/);
  assert.match(macJob, /cancel-in-progress:\s*false/);
  assert.match(windowsWorkflow, /cancel-in-progress:\s*false/);
  assert.doesNotMatch(macWorkflow, /^\s*queue:\s*max\s*$/m);
  assert.doesNotMatch(windowsWorkflow, /^\s*queue:\s*max\s*$/m);
});
