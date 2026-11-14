import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const setupPath = fileURLToPath(
  new URL("../tools/runner-setup/macos/Start-Brightdesk-Printing-Mac-Runner.sh", import.meta.url),
);
const setup = await readFile(setupPath, "utf8");

test("the Mac runner setup never replaces an existing repository runner", () => {
  assert.doesNotMatch(setup, /--replace/);
  assert.match(setup, /RUNNERS_ENDPOINT=/);
});

test("checks the repository runner list before requesting a registration token", () => {
  const listCheck = setup.indexOf('gh api "$RUNNERS_ENDPOINT"');
  const tokenRequest = setup.indexOf("actions/runners/registration-token");
  const configureRunner = setup.indexOf("./config.sh");

  assert.ok(listCheck >= 0, "The repository runner list must be checked.");
  assert.ok(tokenRequest > listCheck, "Check for an existing runner before requesting a token.");
  assert.ok(configureRunner > tokenRequest, "Only configure after the remote registration check.");
});

test("refuses to replace a remote registration when local runner configuration is missing", () => {
  assert.match(setup, /\.runner/);
  assert.match(setup, /EXISTING_RUNNER/);
  assert.match(setup, /already registered/);
  assert.match(setup, /No existing runner configuration/);
});

test("reuses a local runner only when its remote registration has the dedicated label", () => {
  assert.match(setup, /brightdesk-printing-ci/);
  assert.match(setup, /labels/);
  assert.match(setup, /gh api "\\$RUNNERS_ENDPOINT"/);
  assert.match(setup, /grep -Fq "https:\/\\/github\\.com\\/\\$REPOSITORY" \.runner/);
  assert.match(setup, /Existing runner configuration found; reusing it/);
});
