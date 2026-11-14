import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const testing = readFileSync(new URL("../docs/virtual-printer-testing.md", import.meta.url), "utf8");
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
});

test("simulated print submission is never presented as proof of a physical page", () => {
  assert.match(testing, /not evidence that a physical page printed/i);
  assert.match(testing, /not evidence that a physical page printed/i);
});
