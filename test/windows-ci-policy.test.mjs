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

test("CircleCI path filtering avoids platform compute for documentation-only changes", () => {
  assert.match(setupWorkflow, /setup: true/);
  assert.match(setupWorkflow, /circleci\/path-filtering@1\.0\.0/);
  assert.match(setupWorkflow, /path-filtering\/filter/);
  assert.match(setupWorkflow, /base-revision: main/);
  assert.match(setupWorkflow, /config-path: \.circleci\/continue_config\.yml/);

  for (const requiredMapping of [
    "\\.circleci/.* run-windows-build true",
    "\\.github/workflows/.* run-windows-build true",
    "\\.node-version run-windows-build true",
    "package\\.json run-windows-build true",
    "native/windows/.* run-windows-build true",
    "src/.* run-windows-build true",
    "tools/build-windows-printer-discovery\\.ps1 run-windows-build true",
    "test/.* run-windows-build true",
    "\\.circleci/.* run-linux-build true",
    "\\.github/workflows/.* run-linux-build true",
    "\\.node-version run-linux-build true",
    "package\\.json run-linux-build true",
    "index\\.d\\.ts run-linux-build true",
    "src/.* run-linux-build true",
    "test/.* run-linux-build true",
  ]) {
    assert.ok(setupWorkflow.includes(requiredMapping), "Missing platform CI path mapping: " + requiredMapping);
  }
});

test("CircleCI uses the standard Windows medium class and a pinned Windows Server 2022 image", () => {
  assert.match(continuation, /windows-server-2022-gui:2026\.10\.2/);
  assert.match(continuation, /resource_class: windows\.medium/);
  assert.doesNotMatch(continuation, /windows\.large|windows\.xlarge|windows\.2xlarge/);
  assert.match(continuation, /when: << pipeline\.parameters\.run-windows-build >>/);
  assert.match(continuation, /default: false/);
});

test("CircleCI selects the exact Node.js version recorded by the repository on Windows", () => {
  assert.match(continuation, /Get-Content -LiteralPath "\.node-version" -Raw/);
  assert.match(continuation, /nvm install \$nodeVersion 64/);
  assert.match(continuation, /nvm use \$nodeVersion/);
  assert.match(continuation, /v\$nodeVersion/);
});

test("CircleCI verifies Linux with the exact Node.js version and installed CUPS utilities", () => {
  assert.match(continuation, /image: cimg\/node:24\.22\.2/);
  assert.match(continuation, /resource_class: small/);
  assert.match(continuation, /when: << pipeline\.parameters\.run-linux-build >>/);
  assert.match(continuation, /apt-get install --yes --no-install-recommends cups-client cups-ipp-utils/);
  assert.match(continuation, /expected="v\$\(cat \.node-version\)"/);
  assert.match(continuation, /ippfind --version/);
  assert.match(continuation, /command -v lpoptions/);
  assert.match(continuation, /command -v lpstat/);
  assert.match(continuation, /Run the full shared printing test suite on Linux/);
  assert.match(continuation, /command: npm test/);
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
  const windowsMapping = setupWorkflow
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("index\\.d\\.ts ") && line.endsWith("run-windows-build true"));
  const linuxMapping = setupWorkflow
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("index\\.d\\.ts ") && line.endsWith("run-linux-build true"));

  assert.equal(windowsMapping, "index\\.d\\.ts run-windows-build true");
  assert.equal(linuxMapping, "index\\.d\\.ts run-linux-build true");

  const pattern = linuxMapping.split(/\s+/, 1)[0];
  assert.equal(new RegExp("^" + pattern + "$").test("index.d.ts"), true);
});


test("verifies that the compiler uses the selected x64 Windows SDK include and library paths", () => {
  assert.match(windowsBuildScript, /VSCMD_ARG_HOST_ARCH\s+-ne\s+"x64"/);
  assert.match(windowsBuildScript, /VSCMD_ARG_TGT_ARCH\s+-ne\s+"x64"/);
  assert.match(windowsBuildScript, /function Normalize-PathForComparison/);
  assert.match(windowsBuildScript, /\$env:INCLUDE\s+-split\s+";"/);
  assert.match(windowsBuildScript, /\$env:LIB\s+-split\s+";"/);
  assert.match(windowsBuildScript, /selected Windows SDK include directory is not in the compiler search path/);
  assert.match(windowsBuildScript, /selected x64 Windows SDK library directory is not in the linker search path/);
  const importedEnvironment = windowsBuildScript.indexOf("foreach ($Line in $EnvironmentOutput)");
  const architectureCheck = windowsBuildScript.indexOf('if ($env:VSCMD_ARG_HOST_ARCH');
  assert.ok(importedEnvironment >= 0 && architectureCheck > importedEnvironment);
});


test("uses the compiler and linker binaries from the selected x64 Visual Studio toolset", () => {
  assert.match(windowsBuildScript, /\$env:VCToolsInstallDir/);
  assert.match(windowsBuildScript, /"bin\\Hostx64\\x64"/);
  assert.match(windowsBuildScript, /Join-Path \\$ToolchainBin "cl\\.exe"/);
  assert.match(windowsBuildScript, /Join-Path \\$ToolchainBin "link\\.exe"/);
  assert.match(windowsBuildScript, /selected x64 MSVC compiler is not the compiler on PATH/);
  assert.match(windowsBuildScript, /selected x64 MSVC linker is not the linker on PATH/);
});
