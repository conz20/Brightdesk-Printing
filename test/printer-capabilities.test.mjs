import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  normalizePrinterCapabilities,
  queryPrinterCapabilities,
} from "../src/printer-capabilities.mjs";

const windowsHelperPath = fileURLToPath(
  new URL("../native/windows/brightdesk-ipp-discovery.exe", import.meta.url),
);

test("returns unknown instead of guessing when the operating system reports no capabilities", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Office_Printer",
    displayName: "Office Printer",
    platform: "win32",
    printerOptions: {},
  });

  assert.deepEqual(report, {
    systemName: "Office_Printer",
    displayName: "Office Printer",
    completeness: "unknown",
    sources: [],
    capabilities: {
      color: null,
      duplex: { supported: null, modes: null },
      paperSizes: null,
      resolutionsDpi: null,
      maximumCopies: null,
    },
  });
});

test("normalizes supported CUPS paper, duplex, colour and resolution options", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Office_Printer",
    displayName: "Office Printer",
    platform: "linux",
    printerOptions: { "copies-supported": "1-99" },
    cupsOptionsOutput: [
      "PageSize/Media Size: *Letter A4 A5",
      "Duplex/Two-Sided Printing: *None DuplexNoTumble DuplexTumble",
      "ColorModel/Color Mode: *Gray RGB CMYK",
      "Resolution/Print Quality: *300dpi 600dpi 1200x600dpi",
    ].join("\n"),
  });

  assert.deepEqual(report.capabilities, {
    color: true,
    duplex: {
      supported: true,
      modes: ["long-edge", "short-edge"],
    },
    paperSizes: ["Letter", "A4", "A5"],
    resolutionsDpi: [
      { x: 300, y: 300 },
      { x: 600, y: 600 },
      { x: 1200, y: 600 },
    ],
    maximumCopies: 99,
  });
  assert.equal(report.completeness, "complete");
  assert.deepEqual(report.sources, ["cups-options", "electron-allowlisted-option-fields"]);
});

test("uses CUPS printer-type flags only for CUPS-backed macOS and Linux queues", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Colour_Duplex",
    displayName: "Colour Duplex",
    platform: "linux",
    printerOptions: { "printer-type": "28" },
  });

  assert.equal(report.capabilities.color, true);
  assert.deepEqual(report.capabilities.duplex, {
    supported: true,
    modes: null,
  });
  assert.deepEqual(report.sources, ["electron-cups-metadata"]);
});

test("does not interpret CUPS-specific printer-type flags as Windows capabilities", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Windows_Printer",
    displayName: "Windows Printer",
    platform: "win32",
    printerOptions: {
      "printer-type": "28",
      "print-color-mode-supported": "color monochrome",
      "sides-supported": "two-sided-long-edge",
      "media-supported": "na_letter_8.5x11in",
      "printer-resolution-supported": "600dpi",
      "copies-supported": "1-50",
    },
  });

  assert.equal(report.capabilities.color, null);
  assert.equal(report.capabilities.duplex.supported, null);
  assert.deepEqual(report.sources, []);
});

test("does not return raw CUPS options or arbitrary vendor metadata", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Office_Printer",
    displayName: "Office Printer",
    platform: "linux",
    printerOptions: {
      "printer-type": "12",
      "device-uri": "ipps://private-host.example/ipp/print",
      "printer-commands": "VendorSecretCommand",
      "vendor-private-setting": "must-not-escape",
    },
  });

  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes("private-host"), false);
  assert.equal(serialized.includes("VendorSecretCommand"), false);
  assert.equal(serialized.includes("vendor-private-setting"), false);
});

test("normalizes Windows DeviceCapabilities data and labels its source", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Windows_Printer",
    displayName: "Windows Printer",
    platform: "win32",
    windowsCapabilities: {
      color: true,
      duplex: true,
      maximumCopies: 99,
      paperSizes: ["A4", "US Letter"],
      resolutionsDpi: [{ x: 300, y: 300 }, { x: 600, y: 1200 }],
    },
  });

  assert.deepEqual(report.capabilities, {
    color: true,
    duplex: { supported: true, modes: null },
    paperSizes: ["A4", "US Letter"],
    resolutionsDpi: [{ x: 300, y: 300 }, { x: 600, y: 1200 }],
    maximumCopies: 99,
  });
  assert.equal(report.completeness, "partial");
  assert.deepEqual(report.sources, ["windows-device-capabilities"]);
});

test("rejects malformed capability values instead of exposing them", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Windows_Printer",
    displayName: "Windows Printer",
    platform: "win32",
    windowsCapabilities: {
      color: "yes",
      duplex: 1,
      maximumCopies: -4,
      paperSizes: ["A4", "A4 (210 × 297 mm)", "\u0001Invalid", 42],
      resolutionsDpi: [{ x: 300, y: 300 }, { x: -1, y: 600 }],
    },
  });

  assert.deepEqual(report.capabilities, {
    color: null,
    duplex: { supported: null, modes: null },
    paperSizes: ["A4", "A4 (210 × 297 mm)"],
    resolutionsDpi: [{ x: 300, y: 300 }],
    maximumCopies: null,
  });
  assert.equal(report.completeness, "partial");
});

test("queries CUPS for a selected installed queue without invoking a shell", async () => {
  let invocation;
  const webContents = {
    async getPrintersAsync() {
      return [{
        name: "Office_Printer",
        displayName: "Office Printer",
        options: { "printer-type": "28", "device-uri": "ipps://private-host" },
      }];
    },
  };

  const report = await queryPrinterCapabilities(webContents, "Office_Printer", {
    platform: "linux",
    async runCommand(command, args, options) {
      invocation = { command, args, options };
      return { stdout: "Duplex/Two-Sided: *None DuplexNoTumble\n" };
    },
  });

  assert.equal(invocation.command, "lpoptions");
  assert.deepEqual(invocation.args, ["-p", "Office_Printer", "-l"]);
  assert.equal(invocation.options.shell, undefined);
  assert.equal(report.capabilities.color, true);
  assert.deepEqual(report.capabilities.duplex, {
    supported: true,
    modes: ["long-edge"],
  });
});

test("returns metadata-only capabilities when CUPS is not installed", async () => {
  const webContents = {
    async getPrintersAsync() {
      return [{
        name: "Office_Printer",
        options: { "printer-type": "12" },
      }];
    },
  };

  const report = await queryPrinterCapabilities(webContents, "Office_Printer", {
    platform: "darwin",
    async runCommand() {
      const error = new Error("lpoptions not found");
      error.code = "ENOENT";
      throw error;
    },
  });

  assert.equal(report.capabilities.color, true);
  assert.equal(report.capabilities.duplex.supported, false);
  assert.equal(report.completeness, "partial");
});

test("rejects a queue name that is not in the current operating-system printer list", async () => {
  let invoked = false;
  const webContents = {
    async getPrintersAsync() {
      return [{ name: "Office_Printer" }];
    },
  };

  await assert.rejects(
    queryPrinterCapabilities(webContents, "Unlisted_Printer", {
      platform: "linux",
      async runCommand() { invoked = true; },
    }),
    { code: "PRINTER_NOT_FOUND" },
  );
  assert.equal(invoked, false);
});

test("queries Windows DeviceCapabilities for the selected system queue", async () => {
  let invocation;
  const webContents = {
    async getPrintersAsync() {
      return [{ name: "Canon Office", displayName: "Canon Office" }];
    },
  };

  const report = await queryPrinterCapabilities(webContents, "Canon Office", {
    platform: "win32",
    async runCommand(command, args, options) {
      invocation = { command, args, options };
      return {
        stdout: JSON.stringify({
          color: true,
          duplex: true,
          maximumCopies: 50,
          paperSizes: ["A4"],
          resolutionsDpi: [{ x: 600, y: 600 }],
        }),
      };
    },
  });

  assert.equal(invocation.command, windowsHelperPath);
  assert.equal(invocation.args[0], "--capabilities");
  assert.equal(Buffer.from(invocation.args[1], "base64url").toString("utf8"), "Canon Office");
  assert.equal(invocation.options.shell, undefined);
  assert.equal(report.capabilities.maximumCopies, 50);
  assert.deepEqual(report.sources, ["windows-device-capabilities"]);
});

test("returns unknown Windows capabilities when the native helper is unavailable", async () => {
  const webContents = {
    async getPrintersAsync() {
      return [{ name: "Canon Office" }];
    },
  };

  const report = await queryPrinterCapabilities(webContents, "Canon Office", {
    platform: "win32",
    async runCommand() {
      const error = new Error("native helper not built");
      error.code = "ENOENT";
      throw error;
    },
  });

  assert.equal(report.completeness, "unknown");
  assert.equal(report.capabilities.color, null);
});


test("rejects paper-size labels with bidirectional and line-separator controls", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Office_Printer",
    platform: "win32",
    windowsCapabilities: {
      paperSizes: [
        "A4",
        "A4\u202E.exe",
        "Letter\u2066fake\u2069",
        "Legal\u2028Other",
        "Tabloid\u2029Other",
      ],
    },
  });

  assert.deepEqual(report.capabilities.paperSizes, ["A4"]);
});


test("sanitizes public capability display names while preserving the exact queue key", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Office\u202E_Printer",
    displayName: "\u202EOffice\u202C\u2028Printer\u200F",
    platform: "win32",
  });

  assert.equal(report.systemName, "Office\u202E_Printer");
  assert.equal(report.displayName, "Office Printer");
});

test("uses a sanitized queue-name fallback and limits capability display names", () => {
  const fallback = normalizePrinterCapabilities({
    systemName: "Office\u202E_Printer\nRoom",
    platform: "win32",
  });
  const longName = normalizePrinterCapabilities({
    systemName: "Office_Printer",
    displayName: "P".repeat(700),
    platform: "win32",
  });

  assert.equal(fallback.displayName, "Office _Printer Room");
  assert.equal(longName.displayName.length, 512);
});


test("rejects paper-size labels containing invisible Unicode format characters", () => {
  const report = normalizePrinterCapabilities({
    systemName: "Office_Printer",
    platform: "win32",
    windowsCapabilities: {
      paperSizes: ["A4", "Letter\u200B.exe", "Legal\u2060Other", "Tabloid\uFEFFOther", "A5\u00ADx"],
    },
  });

  assert.deepEqual(report.capabilities.paperSizes, ["A4"]);
});


test("uses the exact operating-system queue key for capability queries", async () => {
  const queueName = " Office_Printer ";
  let invocation;
  const report = await queryPrinterCapabilities({
    async getPrintersAsync() {
      return [{ name: queueName, displayName: "Office Printer" }];
    },
  }, queueName, {
    platform: "linux",
    async runCommand(command, args) {
      invocation = { command, args };
      return { stdout: "" };
    },
  });

  assert.equal(report.systemName, queueName);
  assert.deepEqual(invocation.args, ["-p", queueName, "-l"]);
});


test("passes a multibyte Windows queue name within the OS character limit to the native helper", async () => {
  const queueName = "打印机".repeat(80);
  assert.equal(queueName.length, 240);
  assert.ok(Buffer.byteLength(queueName, "utf8") > 255);
  let invocation;

  const report = await queryPrinterCapabilities({
    async getPrintersAsync() {
      return [{ name: queueName, displayName: "Office Printer" }];
    },
  }, queueName, {
    platform: "win32",
    async runCommand(command, args) {
      invocation = { command, args };
      return {
        stdout: JSON.stringify({
          color: true,
          duplex: false,
          maximumCopies: 20,
          paperSizes: ["A4"],
          resolutionsDpi: [{ x: 600, y: 600 }],
        }),
      };
    },
  });

  assert.equal(Buffer.from(invocation.args[1], "base64url").toString("utf8"), queueName);
  assert.equal(report.systemName, queueName);
  assert.equal(report.capabilities.maximumCopies, 20);
});
