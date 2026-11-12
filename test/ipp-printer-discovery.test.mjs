import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { discoverNetworkPrinterServices } from "../src/ipp-printer-discovery.mjs";

const macOSHelperPath = fileURLToPath(
  new URL("../native/macos/brightdesk-ipp-discovery", import.meta.url),
);
const windowsHelperPath = fileURLToPath(
  new URL("../native/windows/brightdesk-ipp-discovery.exe", import.meta.url),
);

test("discovers IPP and secure IPP services with Apple's native Bonjour helper on macOS", async () => {
  let received;
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand(command, args, options) {
      received = { command, args, options };
      return {
        stdout: "ipp://Office%20Printer.local:631/ipp/print\nipps://Studio-Printer.local:443/ipp/print\nlpd://Legacy-Printer.local:515/queue\n",
      };
    },
  });

  assert.deepEqual(received, {
    command: macOSHelperPath,
    args: ["--timeout", "10"],
    options: { timeout: 15000, maxBuffer: 1048576, windowsHide: true },
  });
  assert.deepEqual(printers, [
    {
      id: "ipp://Office%20Printer.local:631/ipp/print",
      displayName: "Office Printer",
      uri: "ipp://Office%20Printer.local:631/ipp/print",
      source: "dns-sd",
      availability: "discovered",
      canPrint: false,
    },
    {
      id: "ipps://Studio-Printer.local:443/ipp/print",
      displayName: "Studio Printer",
      uri: "ipps://Studio-Printer.local:443/ipp/print",
      source: "dns-sd",
      availability: "discovered",
      canPrint: false,
    },
    {
      id: "lpd://Legacy-Printer.local:515/queue",
      displayName: "Legacy Printer",
      uri: "lpd://Legacy-Printer.local:515/queue",
      source: "dns-sd",
      availability: "discovered",
      canPrint: false,
    },
  ]);
});

test("uses CUPS ippfind to discover network printers on Linux", async () => {
  let received;
  const printers = await discoverNetworkPrinterServices({
    platform: "linux",
    async runCommand(command, args) {
      received = { command, args };
      return { stdout: "ipp://printer.local/ipp/print\n" };
    },
  });

  assert.deepEqual(received, {
    command: "ippfind",
    args: ["-T", "5", "_ipp._tcp", "_ipps._tcp", "_printer._tcp"],
  });
  assert.equal(printers.length, 1);
});

test("discovers legacy LPD network printers through CUPS on Linux", async () => {
  let received;
  const printers = await discoverNetworkPrinterServices({
    platform: "linux",
    async runCommand(command, args) {
      received = { command, args };
      return { stdout: "lpd://Legacy-Printer.local:515/print\n" };
    },
  });

  assert.deepEqual(received, {
    command: "ippfind",
    args: ["-T", "5", "_ipp._tcp", "_ipps._tcp", "_printer._tcp"],
  });
  assert.deepEqual(printers, [{
    id: "lpd://Legacy-Printer.local:515/print",
    displayName: "Legacy Printer",
    uri: "lpd://Legacy-Printer.local:515/print",
    source: "dns-sd",
    availability: "discovered",
    canPrint: false,
  }]);
});

test("deduplicates discovered printer URIs", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "linux",
    async runCommand() {
      return { stdout: "ipp://printer.local/ipp/print\nipp://printer.local/ipp/print\n" };
    },
  });

  assert.equal(printers.length, 1);
});

test("ignores unsupported output and malformed lines", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return { stdout: "not a printer\nhttp://printer.local/\nipp://\n" };
    },
  });

  assert.deepEqual(printers, []);
});

test("returns an empty list when no network printer services are found", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return { stdout: "" };
    },
  });

  assert.deepEqual(printers, []);
});

test("reports a missing native discovery helper clearly", async () => {
  await assert.rejects(
    discoverNetworkPrinterServices({
      platform: "darwin",
      async runCommand() {
        const error = new Error("not found");
        error.code = "ENOENT";
        throw error;
      },
    }),
    {
      code: "PRINTER_DISCOVERY_UNAVAILABLE",
      message: "Brightdesk's bundled macOS Bonjour helper is not available. Rebuild or repair the Brightdesk Printing component, then try again.",
    },
  );
});


test("reports macOS local-network permission denial with a direct user action", async () => {
  await assert.rejects(
    discoverNetworkPrinterServices({
      platform: "darwin",
      async runCommand() {
        const error = new Error("local network access denied");
        error.code = 1;
        error.stderr = "LOCAL_NETWORK_ACCESS_DENIED: Allow Brightdesk to discover devices on your local network.";
        throw error;
      },
    }),
    {
      code: "PRINTER_DISCOVERY_PERMISSION_REQUIRED",
      message: "Allow Brightdesk to discover printers on your local network in System Settings > Privacy & Security > Local Network, then try again.",
    },
  );
});

test("uses the native Windows DNS-SD helper for IPP and secure IPP services", async () => {
  let received;
  const printers = await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand(command, args, options) {
      received = { command, args, options };
      return { stdout: "ipp://Windows-Office.local:631/ipp/print" };
    },
  });

  assert.deepEqual(received, {
    command: windowsHelperPath,
    args: ["--timeout", "5"],
    options: { timeout: 15000, maxBuffer: 1048576, windowsHide: true },
  });
  assert.equal(printers.length, 1);
  assert.equal(printers[0].displayName, "Windows Office");
  assert.equal(printers[0].canPrint, false);
});

test("parses legacy LPD services returned by the Windows native helper", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand() {
      return { stdout: "lpd://Legacy-Office.local:515/queue" };
    },
  });

  assert.deepEqual(printers, [{
    id: "lpd://Legacy-Office.local:515/queue",
    displayName: "Legacy Office",
    uri: "lpd://Legacy-Office.local:515/queue",
    source: "dns-sd",
    availability: "discovered",
    canPrint: false,
  }]);
});

test("rejects platforms without a native discovery implementation", async () => {
  await assert.rejects(
    discoverNetworkPrinterServices({ platform: "freebsd" }),
    { code: "PRINTER_DISCOVERY_UNSUPPORTED" },
  );
});

test("retains printer services when ippfind exits one after a partial service-type match", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "linux",
    async runCommand() {
      const error = new Error("one service type had no matches");
      error.code = 1;
      error.stdout = "ipps://Secure-Printer.local:443/ipp/print\n";
      throw error;
    },
  });

  assert.equal(printers.length, 1);
  assert.equal(printers[0].displayName, "Secure Printer");
});


test("explains that configured Linux printers remain usable when CUPS ippfind is missing", async () => {
  await assert.rejects(
    discoverNetworkPrinterServices({
      platform: "linux",
      async runCommand() {
        const error = new Error("ippfind not found");
        error.code = "ENOENT";
        throw error;
      },
    }),
    {
      code: "PRINTER_DISCOVERY_UNAVAILABLE",
      message: "CUPS ippfind is not installed or available. You can still use configured printers; open your Linux printer settings to add a device, then refresh Brightdesk.",
    },
  );
});

test("reports a CUPS browsing failure instead of treating it as an empty printer list", async () => {
  await assert.rejects(
    discoverNetworkPrinterServices({
      platform: "linux",
      async runCommand() {
        const error = new Error("CUPS DNS-SD browse failed");
        error.code = 2;
        throw error;
      },
    }),
    {
      code: "PRINTER_DISCOVERY_FAILED",
      message: "Network printer discovery could not be completed.",
    },
  );
});
