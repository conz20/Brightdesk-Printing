import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../.github/workflows/quality.yml', import.meta.url), 'utf8');
const jobsIndex = workflow.indexOf('jobs:');
const workflowLevel = workflow.slice(0, jobsIndex);

test('keeps one pending quality run without cancelling an active run', () => {
  assert.match(workflowLevel, /concurrency:\s*[\r\n]+\s*group:\s*printing-quality-/);
  assert.match(workflowLevel, /cancel-in-progress:\s*false/);
  assert.doesNotMatch(workflow, /^\s*queue:\s*max\s*$/m);
});

test('runs routine quality checks on GitHub-hosted Ubuntu only', () => {
  assert.match(workflow, /runs-on:\s*ubuntu-latest/);
  assert.doesNotMatch(workflow, /self-hosted|macos-latest|windows-latest/i);
});
