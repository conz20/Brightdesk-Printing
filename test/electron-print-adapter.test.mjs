import test from "node:test";
import assert from "node:assert/strict";
import { createElectronPrintAdapter } from "../src/electron-print-adapter.mjs";

test("lists installed printers using stable public fields", async () => {
  const adapter = createElectronPrintAdapter({
    isDestroyed: () => false,
    async getPrintersAsync() {
      return [
        {
          name: "Office_Printer",
          displayName: "Office Printer",
          description: "Network printer",
          status: 0,
          isDefault: true,
          options: { privateDriverDetail: "must not be exposed" },
        },
        { name: "", displayName: "Invalid" },
        null,
      ];
    },
  });

  assert.deepEqual(await adapter.listPrinters(), [{
    systemName: "Office_Printer",
    displayName: "Office Printer",
    description: "Network printer",
    status: 0,
    isDefault: true,
  }]);
});

test("submits with the visible system print dialog and normalized settings", async () => {
  let receivedOptions;
  const adapter = createElectronPrintAdapter({
    isDestroyed: () => false,
    async getPrintersAsync() {
      return [{ name: "Office_Printer", displayName: "Office Printer" }];
    },
    print(options, callback) {
      receivedOptions = options;
      callback(true, "");
    },
  });

  const result = await adapter.print({
    printerName: "Office_Printer",
    orientation: "landscape",
    color: false,
    duplex: "longEdge",
    copies: 2,
    pageRanges: [{ from: 0, to: 1 }],
  });

  assert.deepEqual(receivedOptions, {
    silent: false,
    printBackground: false,
    color: false,
    landscape: true,
    duplexMode: "longEdge",
    copies: 2,
    deviceName: "Office_Printer",
    pageRanges: [{ from: 0, to: 1 }],
  });
  assert.deepEqual(result, { status: "submitted", requestedPrinterName: "Office_Printer" });
});

test("does not submit to a printer queue that disappeared after it was selected", async () => {
  let printCalled = false;
  const adapter = createElectronPrintAdapter({
    isDestroyed: () => false,
    async getPrintersAsync() {
      return [];
    },
    print() {
      printCalled = true;
    },
  });

  await assert.rejects(
    adapter.print({ printerName: "Office_Printer" }),
    {
      code: "PRINTER_NOT_FOUND",
      message: "The selected printer is no longer available. Refresh the printer list and choose an available printer.",
    },
  );
  assert.equal(printCalled, false);
});

test("reports operating-system print failures", async () => {
  const adapter = createElectronPrintAdapter({
    print(_options, callback) {
      callback(false, "Print job canceled");
    },
  });

  await assert.rejects(
    adapter.print({}),
    { code: "PRINT_FAILED", message: "Print job canceled" },
  );
});

test("rejects printing when the document has been destroyed", async () => {
  const adapter = createElectronPrintAdapter({
    isDestroyed: () => true,
    print() {
      assert.fail("print must not be called for a destroyed document");
    },
  });

  await assert.rejects(adapter.print({}), { code: "PRINTING_UNAVAILABLE" });
});

test("rejects printer discovery when the runtime API is unavailable", async () => {
  const adapter = createElectronPrintAdapter({});
  await assert.rejects(adapter.listPrinters(), { code: "PRINTING_UNAVAILABLE" });
});

test("rejects a print request when the runtime API is unavailable", async () => {
  const adapter = createElectronPrintAdapter({});
  await assert.rejects(adapter.print({}), { code: "PRINTING_UNAVAILABLE" });
});


test("exposes network discovery separately from configured printer queues", async () => {
  const discovered = [{
    id: "ipp://printer.local/ipp/print",
    displayName: "printer",
    uri: "ipp://printer.local/ipp/print",
    source: "ipp-dns-sd",
    availability: "discovered",
    canPrint: false,
  }];
  const adapter = createElectronPrintAdapter({}, {
    async discoverNetworkPrinters() {
      return discovered;
    },
  });

  assert.deepEqual(await adapter.discoverNetworkPrinters(), discovered);
});


test("exposes WSD pairing only as an explicit user-invoked adapter operation", async () => {
  let selected;
  const printer = { id: "wsd:QUJD", canPair: true, isPaired: false };
  const adapter = createElectronPrintAdapter({}, {
    platform: "win32",
    async pairNetworkPrinter(value) {
      selected = value;
      return { status: "paired", protocol: "wsd", refreshRequired: true };
    },
  });

  assert.deepEqual(await adapter.pairNetworkPrinter(printer), {
    status: "paired",
    protocol: "wsd",
    refreshRequired: true,
  });
  assert.equal(selected, printer);
});

test("exposes safe operating-system capabilities for an installed printer", async () => {
  let invocation;
  const adapter = createElectronPrintAdapter({
    async getPrintersAsync() {
      return [{
        name: "Office_Printer",
        displayName: "Office Printer",
        options: {
          "printer-type": "28",
          "device-uri": "ipps://private-printer.example/ipp/print",
          "vendor-private-option": "must not escape",
        },
      }];
    },
  }, {
    platform: "linux",
    async runCapabilityCommand(command, args, options) {
      invocation = { command, args, options };
      return { stdout: "Duplex/Two-Sided: *None DuplexNoTumble\n" };
    },
  });

  const report = await adapter.getPrinterCapabilities("Office_Printer");
  assert.equal(invocation.command, "lpoptions");
  assert.deepEqual(invocation.args, ["-p", "Office_Printer", "-l"]);
  assert.equal(report.capabilities.color, true);
  assert.deepEqual(report.capabilities.duplex, {
    supported: true,
    modes: ["long-edge"],
  });
  assert.equal(JSON.stringify(report).includes("private-printer.example"), false);
  assert.equal(JSON.stringify(report).includes("vendor-private-option"), false);
});

test("rejects capability requests when the print runtime is unavailable", async () => {
  const adapter = createElectronPrintAdapter({});
  await assert.rejects(
    adapter.getPrinterCapabilities("Office_Printer"),
    { code: "PRINTING_UNAVAILABLE" },
  );
});

test("opens native Windows printer settings through an explicit adapter action", async () => {
  let opened;
  const adapter = createElectronPrintAdapter({}, {
    platform: "win32",
    shell: {
      async openExternal(uri, options) {
        opened = { uri, options };
      },
    },
  });

  assert.deepEqual(await adapter.openPrinterSettings(), {
    status: "opened",
    platform: "win32",
    destination: "system-printer-settings",
  });
  assert.deepEqual(opened, {
    uri: "ms-settings:printers",
    options: { logUsage: true },
  });
});

test("opens Linux printer settings through the adapter without shell access", async () => {
  let launched;
  const adapter = createElectronPrintAdapter({}, {
    platform: "linux",
    env: { XDG_CURRENT_DESKTOP: "GNOME" },
    async launchCommand(command, args) {
      launched = { command, args };
    },
  });

  await adapter.openPrinterSettings();
  assert.deepEqual(launched, {
    command: "gnome-control-center",
    args: ["printers"],
  });
});


test("sanitizes untrusted printer display text without changing the exact system queue name", async () => {
  const adapter = createElectronPrintAdapter({
    async getPrintersAsync() {
      return [{
        name: "Office_Printer",
        displayName: "\u202EOffice\u202C Printer",
        description: "Network\u2028printer\u2066 hidden\u2069 details",
        status: "Paused\u2029Check queue\u200F",
        isDefault: true,
      }];
    },
  });

  assert.deepEqual(await adapter.listPrinters(), [{
    systemName: "Office_Printer",
    displayName: "Office Printer",
    description: "Network printer hidden details",
    status: "Paused Check queue",
    isDefault: true,
  }]);
});


test("sanitizes operating-system print failure text before returning it to products", async () => {
  const adapter = createElectronPrintAdapter({
    print(_options, callback) {
      callback(false, "\u202EPrinter\u202C\nreported\u200F error");
    },
  });

  await assert.rejects(
    adapter.print({}),
    { code: "PRINT_FAILED", message: "Printer reported error" },
  );
});

test("limits operating-system print failure text to the public printer text limit", async () => {
  const adapter = createElectronPrintAdapter({
    print(_options, callback) {
      callback(false, "x".repeat(700));
    },
  });

  await assert.rejects(adapter.print({}), (error) => {
    assert.equal(error.code, "PRINT_FAILED");
    assert.equal(error.message.length, 512);
    return true;
  });
});


test("removes invisible Unicode format characters from public printer text", async () => {
  const adapter = createElectronPrintAdapter({
    async getPrintersAsync() {
      return [{
        name: "Office_Printer",
        displayName: "Office\u200B Printer\u2060",
        description: "Network\uFEFF printer\u00AD details",
        status: "Ready\u200B now",
      }];
    },
  });

  assert.deepEqual(await adapter.listPrinters(), [{
    systemName: "Office_Printer",
    displayName: "Office Printer",
    description: "Network printer details",
    status: "Ready now",
    isDefault: false,
  }]);
});


test("submits to the exact selected operating-system queue key", async () => {
  const queueName = " Office_Printer ";
  let receivedOptions;
  const adapter = createElectronPrintAdapter({
    async getPrintersAsync() {
      return [{ name: queueName, displayName: "Office Printer" }];
    },
    print(options, callback) {
      receivedOptions = options;
      callback(true, "");
    },
  });

  const result = await adapter.print({ printerName: queueName });

  assert.equal(receivedOptions.deviceName, queueName);
  assert.equal(result.requestedPrinterName, queueName);
});
