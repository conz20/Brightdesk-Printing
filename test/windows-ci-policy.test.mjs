import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const setupPath = fileURLToPath(
  new URL("../.circleci/config.yml", import.meta.url),
);
const continuationPath = fileURLToPath(
  new URL("../.circleci/continue_config.yml", import.meta.url),
);
const macWorkflowPath = fileURLToPath(
  new URL("../.github/workflows/quality.yml", import.meta.url),
);
const windowsBuildScriptPath = fileURLToPath(
  new URL("../tools/build-windows-printer-discovery.ps1", import.meta.url),
);
const setupWorkflow = await readFile(setupPath, "utf8");
const continuation = await readFile(continuationPath, "utf8");
const macWorkflow = await readFile(macWorkflowPath, "utf8");
const windowsBuildScript = await readFile(windowsBuildScriptPath, "utf8");

test("CircleCI path filtering avoids Windows compute for documentation-only changes", () => {
  assert.match(setupWorkflow, /setup: true/);
  assert.match(setupWorkflow, /circleci\/path-filtering@1\.0\.0/);
  assert.match(setupWorkflow, /path-filtering\/filter/);
  assert.match(setupWorkflow, /base-revision: main/);
  assert.match(setupWorkflow, /config-path: \.circleci\/continue_config\.yml/);

  for (const requiredMapping of [
    String.raw`\.circleci/.* run-windows-build true`,
    String.raw`\.github/workflows/.* run-windows-build true`,
    String.raw`\.node-version run-windows-build true`,
    String.raw`package\.json run-windows-build true`,
    String.raw`native/windows/.* run-windows-build true`,
    String.raw`src/ipp-printer-discovery\.mjs run-windows-build true`,
    String.raw`tools/build-windows-printer-discovery\.ps1 run-windows-build true`,
    String.raw`test/.* run-windows-build true`,
  ]) {
    assert.ok(setupWorkflow.includes(requiredMapping), "Missing Windows CI path mapping: " + requiredMapping);
  }
});

test("CircleCI uses the standard Windows medium class and a pinned Windows Server 2022 image", () => {
  assert.match(continuation, /windows-server-2022-gui:2026\.10\.2/);
  assert.match(continuation, /resource_class: windows\.medium/);
  assert.doesNotMatch(continuation, /windows\.large|windows\.xlarge|windows\.2xlarge/);
  assert.match(continuation, /when: << pipeline\.parameters\.run-windows-build >>/);
  assert.match(continuation, /default: false/);
});

test("CircleCI selects the exact Node.js version recorded by the repository", () => {
  assert.match(continuation, /Get-Content -LiteralPath "\.node-version" -Raw/);
  assert.match(continuation, /nvm install \$nodeVersion 64/);
  assert.match(continuation, /nvm use \$nodeVersion/);
  assert.match(continuation, /v\$nodeVersion/);
});

test("CircleCI runs the full test suite and the actual native Windows build and smoke test", () => {
  assert.match(continuation, /npm test/);
  assert.match(continuation, /npm run build:windows-discovery/);
  assert.match(continuation, /no_output_timeout: 8m/);
  assert.doesNotMatch(continuation, /npm ci|npm install/);
  assert.doesNotMatch(continuation, /secrets\.|deploy|publish/i);
});

test("the existing macOS quality workflow remains on the dedicated Apple Silicon runner", () => {
  assert.match(macWorkflow, /runs-on: \[self-hosted, macOS, ARM64, brightdesk-printing-ci\]/);
  assert.doesNotMatch(macWorkflow, /Windows native helper|runs-on: \[self-hosted, Windows/);
});

test("Windows build script rejects non-Windows hosts and locates the native toolchain", () => {
  assert.match(windowsBuildScript, /\$env:OS -ne "Windows_NT"/);
  assert.match(windowsBuildScript, /vswhere\.exe/);
  assert.match(windowsBuildScript, /VsDevCmd\.bat/);
  assert.match(windowsBuildScript, /-no_logo -arch=x64 -host_arch=x64 && set/);
  assert.match(windowsBuildScript, /Get-Command "cl\.exe"/);
  assert.match(windowsBuildScript, /WindowsSDKVersion/);
});

test("Windows build script validates required SDK headers and import libraries", () => {
  assert.match(windowsBuildScript, /um\\Windows\.h/);
  assert.match(windowsBuildScript, /cppwinrt\\winrt\\Windows\.Foundation\.h/);
  assert.match(windowsBuildScript, /dnsapi\.lib/);
  assert.match(windowsBuildScript, /windowsapp\.lib/);
  assert.match(windowsBuildScript, /winspool\.lib/);
});

test("Windows compiler arguments keep the executable path separate and remove temporary objects", () => {
  assert.match(windowsBuildScript, /'\/Fe:'\s*,\s*\$Output/);
  assert.doesNotMatch(windowsBuildScript, /\/Fe:\$Output/);
  assert.match(windowsBuildScript, /finally \{[\s\S]*Remove-Item -LiteralPath \$TempDir -Recurse -Force/);
  assert.match(windowsBuildScript, /& \$Output --version/);
});

test("CircleCI path filtering correctly matches the TypeScript declaration entrypoint", () => {
  const mapping = setupWorkflow
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith(String.raw`index\.d\.ts `) && line.endsWith("run-windows-build true"));

  assert.equal(mapping, String.raw`index\.d\.ts run-windows-build true`);

  const pattern = mapping.split(/\s+/, 1)[0];
  assert.equal(new RegExp(`^${pattern}$`).test("index.d.ts"), true);
});
