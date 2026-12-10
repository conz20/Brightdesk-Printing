import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(
  new URL("../tools/build-macos-printer-discovery.sh", import.meta.url),
);
const script = await readFile(scriptPath, "utf8");

test("builds the macOS printer discovery helper for Apple Silicon and Intel", () => {
  assert.match(script, /arm64-apple-macosx11\.0/);
  assert.match(script, /x86_64-apple-macosx10\.15/);
  assert.match(script, /lipo -create/);
  assert.match(script, /lipo .* -verify_arch arm64 x86_64/);
});

test("only publishes and smoke-tests the completed universal helper", () => {
  assert.match(script, /mktemp -d/);
  assert.match(script, /trap .*rm -rf/);
  assert.match(script, /--version/);
});


test("waits for outstanding Bonjour service resolutions before taking the final result snapshot", () => {
  const nativePath = fileURLToPath(
    new URL("../native/macos/ipp-printer-discovery.swift", import.meta.url),
  );
  const nativeHelper = readFileSync(nativePath, "utf8");
  const run = nativeHelper.slice(nativeHelper.indexOf("func run()"), nativeHelper.indexOf("private func resolve"));
  const resolve = nativeHelper.slice(nativeHelper.indexOf("private func resolve"), nativeHelper.indexOf("private func recordURI"));

  assert.match(nativeHelper, /private let pendingResolutions = DispatchGroup\(\)/);
  assert.match(run, /acceptingResults = false/);
  assert.match(run, /pendingResolutions\.wait\(timeout: \.now\(\) \+ 2\)/);
  assert.match(resolve, /let resolutionGroup = pendingResolutions/);
  assert.match(resolve, /resolutionGroup\.enter\(\)/);
  assert.match(resolve, /resolutionGroup\.leave\(\)/);
  assert.match(resolve, /guard !resolutionFinished else \{ return \}/);

  const stopBrowsers = run.indexOf("browsers.forEach");
  const waitForResolves = run.indexOf("pendingResolutions.wait");
  const cancelConnections = run.indexOf("connections.forEach");
  const snapshotResults = run.indexOf("uris: results.sorted()");
  assert.ok(stopBrowsers >= 0 && stopBrowsers < waitForResolves);
  assert.ok(waitForResolves < cancelConnections);
  assert.ok(cancelConnections < snapshotResults);
});

test("clears a transient local-network permission warning when Bonjour becomes ready", () => {
  const nativePath = fileURLToPath(
    new URL("../native/macos/ipp-printer-discovery.swift", import.meta.url),
  );
  const nativeHelper = readFileSync(nativePath, "utf8");
  const stateHandler = nativeHelper.slice(
    nativeHelper.indexOf("browser.stateUpdateHandler"),
    nativeHelper.indexOf("browser.browseResultsChangedHandler"),
  );

  assert.ok(stateHandler.includes("case .ready:"));
  assert.ok(stateHandler.includes('message = "\\(serviceType) LOCAL_NETWORK_ACCESS_DENIED:'));
  assert.ok(stateHandler.includes('self.searchErrors.removeAll { $0.hasPrefix("\\(serviceType) ") }'));
});


test("reports failed Bonjour endpoint connections instead of returning an empty printer search", () => {
  const nativePath = fileURLToPath(
    new URL("../native/macos/ipp-printer-discovery.swift", import.meta.url),
  );
  const nativeHelper = readFileSync(nativePath, "utf8");
  const resolve = nativeHelper.slice(
    nativeHelper.indexOf("private func resolve"),
    nativeHelper.indexOf("private func recordURI"),
  );
  const failedState = resolve.slice(
    resolve.indexOf("case .failed"),
    resolve.indexOf("case .cancelled"),
  );

  assert.match(failedState, /case \.failed\(let error\):/);
  assert.match(
    failedState,
    /self\.searchErrors\.append\("\\\(serviceType\) endpoint resolution failed: \\\(error\)"\)/,
  );
  assert.match(failedState, /finishResolution\(\)/);
});


test("reports a ready Bonjour connection without a remote host instead of dropping the printer", () => {
  const nativePath = fileURLToPath(
    new URL("../native/macos/ipp-printer-discovery.swift", import.meta.url),
  );
  const nativeHelper = readFileSync(nativePath, "utf8");
  const resolve = nativeHelper.slice(
    nativeHelper.indexOf("private func resolve"),
    nativeHelper.indexOf("private func recordURI"),
  );
  const readyState = resolve.slice(
    resolve.indexOf("case .ready:"),
    resolve.indexOf("case .failed"),
  );

  assert.match(
    readyState,
    /self\.searchErrors\.append\("\\\(serviceType\) connection became ready without a resolved printer host\."\)/,
  );
  assert.match(readyState, /finishResolution\(\)/);
});
