import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/quality.yml", import.meta.url), "utf8");

test("preserves pending quality runs without cancelling active runs", () => {
  assert.match(workflow, /group:\\s*printing-quality-\\$\\{\\{\\s*github\\.ref\\s*\\}\\}/);
  assert.match(workflow, /^\\s*queue:\\s*max\\s*$/m);
  assert.match(workflow, /cancel-in-progress:\\s*false/);
  assert.doesNotMatch(workflow, /cancel-in-progress:\\s*true/);
});
