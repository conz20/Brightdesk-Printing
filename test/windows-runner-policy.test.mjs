import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const runnerInstallerPath = fileURLToPath(
  new URL("../tools/runner-setup/windows/Install-Brightdesk-Printing-Windows-Runner.ps1", import.meta.url),
);
const runnerLauncherPath = fileURLToPath(
  new URL("../tools/runner-setup/windows/Start-Brightdesk-Printing-Windows-Runner.cmd", import.meta.url),
);
const runnerInstaller = await readFile(runnerInstallerPath, "utf8");
const runnerLauncher = await readFile(runnerLauncherPath, "utf8");

const windowsBuildScriptPath = fileURLToPath(
  new URL("../tools/build-windows-printer-discovery.ps1", import.meta.url),
);
const windowsBuildScript = await readFile(windowsBuildScriptPath, "utf8");

const workflowPath = fileURLToPath(
  new URL("../.github/workflows/quality.yml", import.meta.url),
);
const workflow = await readFile(workflowPath, "utf8");

test("Windows native helper verification uses the dedicated private Printing runner", () => {
  assert.ok(workflow.includes("runs-on: [self-hosted, Windows, X64, brightdesk-printing-ci]"));
  assert.ok(workflow.includes("dedicated label"));
  assert.doesNotMatch(workflow, /Reuse the existing private Windows runner/);
  assert.ok(workflow.includes("if: github.event_name == 'push' || (github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository)"));
  assert.doesNotMatch(workflow, /windows-latest/);
  assert.doesNotMatch(workflow, /pull_request\.head\.sha ==/);
});

test("self-hosted Printing jobs reject pull requests from forks", () => {
  const macJob = workflow.slice(workflow.indexOf("  test:"), workflow.indexOf("  windows:"));
  const windowsJob = workflow.slice(workflow.indexOf("  windows:"));
  assert.ok(macJob.includes("if: github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository"));
  assert.ok(windowsJob.includes("if: github.event_name == 'push' || (github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository)"));
});

test("Windows native helper verification compiles and smoke-tests the checked-in helper", () => {
  const windowsJob = workflow.slice(workflow.indexOf("  windows:"));
  assert.match(windowsJob, /npm test/);
  assert.match(windowsJob, /npm run build:windows-discovery/);
});

test("the Windows runner setup registers only a labelled Brightdesk Printing runner", () => {
  assert.ok(runnerInstaller.includes("$RepositoryName = 'Brightdesk-Printing'"));
  assert.ok(runnerInstaller.includes("$RunnerLabel = 'brightdesk-printing-ci'"));
  assert.ok(runnerInstaller.includes("$RunnerName = 'Brightdesk-Brightdesk-Printing-Windows-X64'"));
  assert.ok(runnerInstaller.includes("--url', $RepositoryUrl"));
  assert.ok(runnerInstaller.includes("'--labels', $RunnerLabel"));
  assert.ok(runnerInstaller.includes("'--runasservice'"));
  assert.ok(runnerInstaller.includes("actions/runners/registration-token"));
  assert.ok(runnerInstaller.includes("$ExpectedSha256"));
  assert.ok(runnerInstaller.includes("Windows Kits\\10\\Include"));
  assert.ok(runnerInstaller.includes("cppwinrt\\winrt\\Windows.Foundation.h"));
  assert.ok(runnerInstaller.includes("windowsapp.lib"));
  assert.ok(runnerInstaller.includes("Test-RunnerHasRequiredLabel"));
  assert.ok(runnerInstaller.includes("No duplicate was created"));
  assert.doesNotMatch(runnerInstaller, /--replace/);
  assert.doesNotMatch(runnerInstaller, /Brightdesk-suite/);
});

test("the one-click Windows launcher pins and verifies its installer", () => {
  assert.match(runnerLauncher, /INSTALLER_API_PATH=repos\/conz20\/Brightdesk-Printing\/contents\/tools\/runner-setup\/windows\/Install-Brightdesk-Printing-Windows-Runner\.ps1\?ref=[a-f0-9]{40}/);
  assert.match(runnerLauncher, /INSTALLER_GIT_BLOB_SHA=[a-f0-9]{40}/);
  assert.ok(runnerLauncher.includes("gh.exe api $env:INSTALLER_API_PATH --jq '.content'"));
  assert.ok(runnerLauncher.includes('[Convert]::FromBase64String($encoded)'));
  assert.ok(runnerLauncher.includes('git.exe hash-object'));
  assert.doesNotMatch(runnerLauncher, /raw\.githubusercontent\.com/);
  assert.ok(runnerLauncher.includes('if errorlevel 1'));
});


function gitBlobSha1(fileContent) {
  // Git hashes the canonical LF blob, even when a Windows checkout uses CRLF.
  const canonicalContent = fileContent.replace(/\r\n/g, "\n");
  const bytes = Buffer.from(canonicalContent, "utf8");
  return createHash("sha1")
    .update(`blob ${bytes.length}\0`, "utf8")
    .update(bytes)
    .digest("hex");
}

test("pins the exact PowerShell installer bytes fetched by the Windows launcher", () => {
  const pinnedBlob = runnerLauncher.match(/^set "INSTALLER_GIT_BLOB_SHA=([a-f0-9]{40})"$/m)?.[1];
  assert.ok(pinnedBlob, "The Windows launcher must declare its pinned installer blob SHA.");

  assert.equal(gitBlobSha1(runnerInstaller), pinnedBlob);
});

test("calculates the same pinned installer blob hash from a Windows CRLF checkout", () => {
  const pinnedBlob = runnerLauncher.match(/^set "INSTALLER_GIT_BLOB_SHA=([a-f0-9]{40})"$/m)?.[1];
  assert.ok(pinnedBlob, "The Windows launcher must declare its pinned installer blob SHA.");

  const windowsCheckout = runnerInstaller.replace(/\r?\n/g, "\r\n");
  assert.equal(gitBlobSha1(windowsCheckout), pinnedBlob);
});

test("the Windows compiler receives the executable path in documented /Fe form", () => {
  assert.match(windowsBuildScript, /'\/Fe:'\s*,\s*\$Output/);
  assert.doesNotMatch(windowsBuildScript, /\/Fe:\$Output/);
});

test("keeps one newest pending verification run without cancelling active work", () => {
  assert.match(
    workflow,
    /concurrency:\s*\n\s*group:[^\n]+\n\s*cancel-in-progress:\s*false/,
  );
  assert.doesNotMatch(workflow, /queue:\s*max/);
});

test("the Windows service runner loads and validates the native C++ toolchain before compilation", () => {
  assert.match(windowsBuildScript, /vswhere\.exe/);
  assert.match(windowsBuildScript, /VsDevCmd\.bat/);
  assert.match(windowsBuildScript, /-no_logo -arch=x64 -host_arch=x64 && set/);
  assert.match(windowsBuildScript, /Get-Command "cl\.exe"/);
  assert.match(windowsBuildScript, /WindowsSDKVersion/);

  for (const requiredSdkFile of [
    "um\\Windows.h",
    "cppwinrt\\winrt\\Windows.Foundation.h",
    "dnsapi.lib",
    "windowsapp.lib",
    "winspool.lib",
  ]) {
    assert.ok(windowsBuildScript.includes(requiredSdkFile), "Missing SDK validation for " + requiredSdkFile);
  }

  assert.match(windowsBuildScript, /finally \{[\s\S]*Remove-Item -LiteralPath \$TempDir -Recurse -Force/);
});


test("runs Windows native verification on trusted main pushes without allowing fork PRs or manual dispatch", () => {
  const windowsJob = workflow.slice(workflow.indexOf("  windows:"));
  const condition = windowsJob.match(/^    if: (.+)$/m)?.[1];

  assert.equal(
    condition,
    "github.event_name == 'push' || (github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository)",
  );
});

test("limits Windows verification push events to the main branch", () => {
  const pushTrigger = workflow.slice(
    workflow.indexOf("\n  push:"),
    workflow.indexOf("\n  workflow_dispatch:"),
  );

  assert.match(pushTrigger, /branches:\s*\n\s*- main(?:\s|$)/);
  assert.doesNotMatch(pushTrigger, /tags:/);
});
