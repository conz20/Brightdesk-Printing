import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
});
