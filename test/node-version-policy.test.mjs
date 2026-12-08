import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);

test('Printing package and CI runtime selector use Node.js 26.14.0 LTS', async () => {
  const [nodeVersion, swiftVersion, powershellVersion, packageText, workflow, windowsNative] = await Promise.all([
    readFile(new URL('.node-version', root), 'utf8'),
    readFile(new URL('.swift-version', root), 'utf8'),
    readFile(new URL('.powershell-version', root), 'utf8'),
    readFile(new URL('package.json', root), 'utf8'),
    readFile(new URL('.github/workflows/quality.yml', root), 'utf8'),
    readFile(new URL('native/windows/ipp-printer-discovery.cpp', root), 'utf8')
  ]);
  const packageJson = JSON.parse(packageText);

  assert.equal(nodeVersion.trim(), '26.14.0');
  assert.equal(swiftVersion.trim(), '6.4.3');
  assert.equal(powershellVersion.trim(), '7.7.0');
  assert.equal(packageJson.engines.node, '26.14.0');
  assert.match(packageJson.scripts['build:windows-discovery'], /^pwsh /);
  const windowsBuildScript = await readFile(new URL('tools/build-windows-printer-discovery.ps1', root), 'utf8');
  assert.match(windowsBuildScript, /\/std:c\+\+20/);
  assert.equal((windowsNative.match(/\.Stopped\(\s*\[state\]\(DeviceWatcher const&, winrt::Windows::Foundation::IInspectable const&\)/g) ?? []).length, 2);
  assert.doesNotMatch(windowsNative, /DeviceWatcherStoppedEventArgs/);
  assert.doesNotMatch(windowsBuildScript, /\/std:c\+\+17/);
  assert.match(workflow, /node-version-file:\s*\.node-version/);
  assert.match(workflow, /runs-on:\s*ubuntu-latest/);
  assert.match(workflow, /Run adapter and contract test suite/);
  assert.doesNotMatch(workflow, /self-hosted|macos-latest|windows-latest/i);
  assert.doesNotMatch(workflow, /build:macos-discovery|build:windows-discovery/);
});

test('routine CI and repository guidance do not require a self-hosted Mac runner', async () => {
  const [readme, workflowFiles] = await Promise.all([
    readFile(new URL('../README.md', root), 'utf8'),
    readFile(new URL('../.github/workflows/quality.yml', root), 'utf8')
  ]);
  assert.match(readme, /Routine quality checks run on a \\*{0,2}GitHub-hosted Ubuntu runner\\*{0,2}/);
  assert.doesNotMatch(readme, /self-hosted|Local macOS CI runner|Start-Brightdesk-Printing-Mac-Runner/);
  assert.doesNotMatch(workflowFiles, /self-hosted|macos-latest|windows-latest/i);
});

test('the obsolete personal Mac runner registration script is not distributed', async () => {
  const { access } = await import('node:fs/promises');
  await assert.rejects(
    access(new URL('../tools/runner-setup/macos/Start-Brightdesk-Printing-Mac-Runner.sh', root))
  );
});
