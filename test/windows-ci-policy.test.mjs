import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const windowsWorkflowPath = fileURLToPath(
  new URL("../.github/workflows/windows-quality.yml", import.meta.url),
);
const qualityWorkflowPath = fileURLToPath(
  new URL("../.github/workflows/quality.yml", import.meta.url),
);
const windowsBuildScriptPath = fileURLToPath(
  new URL("../tools/build-windows-printer-discovery.ps1", import.meta.url),
);
const windowsWorkflow = await readFile(windowsWorkflowPath, "utf8");
const qualityWorkflow = await readFile(qualityWorkflowPath, "utf8");
const windowsBuildScript = await readFile(windowsBuildScriptPath, "utf8");

test("Windows native CI uses the standard hosted Windows Server 2022 runner", () => {
  assert.match(windowsWorkflow, /runs-on: windows-2022/);
  assert.doesNotMatch(windowsWorkflow, /self-hosted|brightdesk-printing-ci|windows-latest/);
  assert.doesNotMatch(windowsWorkflow, /workflow_dispatch/);
  assert.doesNotMatch(windowsWorkflow, /larger runner|windows_4_core|windows_8_core/i);
});

test("Windows CI runs only for relevant code, build, package, workflow, and test changes", () => {
  for (const requiredPath of [
    '".github/workflows/**"',
    '".node-version"',
    '"package.json"',
    '"native/windows/**"',
    '"src/ipp-printer-discovery.mjs"',
    '"tools/build-windows-printer-discovery.ps1"',
    '"test/**"',
  ]) {
    assert.ok(windowsWorkflow.includes(requiredPath), "Windows CI is missing path filter " + requiredPath);
  }

  assert.match(windowsWorkflow, /pull_request:\s*\n\s*paths:/);
  assert.match(windowsWorkflow, /push:\s*\n\s*branches:\s*\n\s*- main\s*\n\s*paths:/);
});

test("Windows workflow has read-only repository permission and a bounded runtime", () => {
  assert.match(windowsWorkflow, /permissions:\s*\n\s*contents: read/);
  assert.match(windowsWorkflow, /timeout-minutes: 8/);
  assert.match(windowsWorkflow, /group: printing-quality-windows-hosted-/);
  assert.match(windowsWorkflow, /cancel-in-progress: false/);
  assert.doesNotMatch(windowsWorkflow, /secrets\./);
});

test("Windows CI runs tests and compiles and smoke-tests the native helper without an unnecessary dependency install", () => {
  assert.doesNotMatch(windowsWorkflow, /npm ci|npm install/);
  assert.match(windowsWorkflow, /npm test/);
  assert.match(windowsWorkflow, /npm run build:windows-discovery/);
  assert.match(windowsWorkflow, /shell: pwsh/);
  assert.match(windowsWorkflow, /node-version-file: .node-version/);
});

test("macOS quality workflow remains independent of Windows CI", () => {
  assert.match(qualityWorkflow, /runs-on: \[self-hosted, macOS, ARM64, brightdesk-printing-ci\]/);
  assert.doesNotMatch(qualityWorkflow, /Windows native helper|runs-on: \[self-hosted, Windows/);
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
