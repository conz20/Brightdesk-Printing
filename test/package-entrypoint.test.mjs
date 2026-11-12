import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as printing from "@brightdesk/printing";

const packageJsonPath = fileURLToPath(new URL("../package.json", import.meta.url));
const packageJson = JSON.parse(await readFile(packageJsonPath, "utf8"));

test("supports the documented @brightdesk/printing package import", () => {
  assert.equal(typeof printing.createElectronPrintAdapter, "function");
  assert.equal(typeof printing.PrintingError, "function");
  assert.deepEqual(Object.keys(printing).sort(), [
    "PrintingError",
    "createElectronPrintAdapter",
  ]);
});

test("declares the root ES module as the package entry point", () => {
  assert.equal(packageJson.main, "./index.mjs");
  assert.equal(packageJson.exports["."], "./index.mjs");
  assert.equal(packageJson.type, "module");
  assert.equal(packageJson.name, "@brightdesk/printing");
});

test("the public adapter exposes the shared product operations", () => {
  const adapter = printing.createElectronPrintAdapter({
    async getPrintersAsync() { return []; },
  });

  assert.deepEqual(Object.keys(adapter).sort(), [
    "discoverNetworkPrinters",
    "getPrinterCapabilities",
    "listPrinters",
    "openPrinterSettings",
    "pairNetworkPrinter",
    "print",
  ]);
});
