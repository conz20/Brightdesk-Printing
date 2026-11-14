import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const testing = readFileSync(new URL("../docs/virtual-printer-testing.md", import.meta.url), "utf8");
const compatibility = readFileSync(new URL("../docs/compatibility.md", import.meta.url), "utf8");
const platformDiscovery = readFileSync(new URL("../docs/platform-discovery.md", import.meta.url), "utf8");
const architecture = readFileSync(new URL("../docs/architecture.md", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

test("physical printer access is optional for contributors and product owners", () => {
  assert.match(testing, /No contributor, maintainer or product owner is required to own, borrow, visit or obtain access to a physical printer/i);
  assert.match(testing, /not required for the virtual-printer test, CI acceptance, source review or normal software release gate/i);
  assert.match(testing, /Not physically verified/);
});

test("the documented acceptance path is hardware-free and available in CI", () => {
  assert.match(testing, /deterministic virtual printer fixture/i);
  assert.match(testing, /can run in CI without a printer being present/i);
  assert.match(readme, /Run the hardware-free virtual printer acceptance tests/);
  assert.match(readme, /Physical-printer spot checks are optional extended compatibility evidence/i);
  assert.doesNotMatch(readme, /real-printer verification|physical-printer verification/i);
  assert.doesNotMatch(readme, /Still outstanding:[^\\n]*physical-printer verification/i);
  assert.match(compatibility, /Physical hardware spot checks are optional evidence/i);
  assert.match(platformDiscovery, /not a prerequisite for software acceptance/i);
  assert.match(architecture, /not a software acceptance prerequisite/i);
});

test("simulated print submission is never presented as proof of a physical page", () => {
  assert.match(testing, /not evidence that a physical page printed/i);
  assert.match(testing, /never reported as a physical print/i);
});
