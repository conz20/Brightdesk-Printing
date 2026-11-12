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

test("publishes TypeScript declarations for the package root", async () => {
  const declarationPath = fileURLToPath(new URL("../index.d.ts", import.meta.url));
  const declaration = await readFile(declarationPath, "utf8");

  assert.equal(packageJson.types, "./index.d.ts");
  assert.equal(packageJson.exports["."].types, "./index.d.ts");
  assert.match(declaration, /export interface PrintingAdapter/);
  assert.match(declaration, /getPrinterCapabilities\(systemName: string\)/);
  assert.match(declaration, /export interface PrinterCapabilityReport/);
  assert.match(declaration, /export interface WindowsWsdPrinterDiscovery/);
  assert.match(declaration, /export declare class PrintingError/);
  assert.match(declaration, /failureReason\?: string/);
  assert.match(declaration, /openExternal\(url: string, options\?: NativeShellExternalOptions\)/);
});

test("declares the root ES module as the package entry point", () => {
  assert.equal(packageJson.main, "./index.mjs");
  assert.equal(packageJson.exports["."].import, "./index.mjs");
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
