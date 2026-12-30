import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { discoverNetworkPrinterServices, pairDiscoveredWsdPrinter } from "../src/ipp-printer-discovery.mjs";

function assertOpaqueId(printer) {
  assert.match(printer.id, /^dns-sd:[a-f0-9]{64}$/);
}

function withoutDnsSdIds(printers) {
  return printers.map(({ id, ...printer }) => printer);
}

const TEST_WSD_DEVICE_ID = "XFw_XFNXRCNEQUZVUG5QUHJvdmlkZXIjV1NEUHJpbnRlciMwMDAwMDAwMA";
const TEST_WSD_DISPLAY_NAME = "V1NEIE9mZmljZSBQcmludGVy";

async function createDiscoveredWsdPrinter(overrides = {}) {
  const [printer] = await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand() {
      return { stdout: `WSD\t${TEST_WSD_DEVICE_ID}\t${TEST_WSD_DISPLAY_NAME}\t1\t0\n` };
    },
  });
  assert.ok(printer, "expected the mock Windows helper to discover a WSD printer");
  return { ...printer, ...overrides };
}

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
  assert.deepEqual(withoutDnsSdIds(printers), [
    {
      displayName: "Office Printer",
            source: "dns-sd",
      availability: "discovered",
      canPrint: false,
    },
    {
      displayName: "Studio Printer",
            source: "dns-sd",
      availability: "discovered",
      canPrint: false,
    },
    {
      displayName: "Legacy Printer",
            source: "dns-sd",
      availability: "discovered",
      canPrint: false,
    },
  ]);
  for (const printer of printers) assertOpaqueId(printer);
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
  assert.deepEqual(withoutDnsSdIds(printers), [{
    displayName: "Legacy Printer",
        source: "dns-sd",
    availability: "discovered",
    canPrint: false,
  }]);
  for (const printer of printers) assertOpaqueId(printer);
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

test("keeps network printer addresses and service URIs out of discovery records", async () => {
  const serviceUri = "ipp://192.168.10.24:631/ipp/print";
  const printers = await discoverNetworkPrinterServices({
    platform: "linux",
    async runCommand() {
      return { stdout: `${serviceUri}\n` };
    },
  });

  assert.deepEqual(withoutDnsSdIds(printers), [{
    displayName: "Network printer",
    source: "dns-sd",
    availability: "discovered",
    canPrint: false,
  }]);
  assert.doesNotMatch(JSON.stringify(printers), /192\.168\.10\.24|ipp:\/\//);
  const { createHash } = await import("node:crypto");
  const plainDigest = `dns-sd:${createHash("sha256").update(serviceUri, "utf8").digest("hex")}`;
  assert.notEqual(printers[0].id, plainDigest);
  const repeated = await discoverNetworkPrinterServices({
    platform: "linux",
    async runCommand() { return { stdout: `${serviceUri}\n` }; },
  });
  assert.equal(repeated[0].id, printers[0].id);
  for (const printer of printers) assertOpaqueId(printer);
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
    args: ["--timeout", "10"],
    options: { timeout: 20000, maxBuffer: 1048576, windowsHide: true },
  });
  assert.equal(printers.length, 1);
  assert.equal(printers[0].displayName, "Windows Office");
  assert.equal(printers[0].canPrint, false);
});

test("reports an incomplete Windows WSD search as a timeout rather than an empty printer list", async () => {
  await assert.rejects(
    discoverNetworkPrinterServices({
      platform: "win32",
      async runCommand() {
        const error = new Error("Windows WSD enumeration timed out");
        error.code = 4;
        error.stderr = "WINDOWS_PRINTER_DISCOVERY_TIMEOUT: Windows did not finish WSD printer enumeration.";
        throw error;
      },
    }),
    {
      code: "PRINTER_DISCOVERY_TIMEOUT",
      message: "Windows did not finish searching for WSD printers. Search again in a moment.",
    },
  );
});

test("parses legacy LPD services returned by the Windows native helper", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand() {
      return { stdout: "lpd://Legacy-Office.local:515/queue" };
    },
  });

  assert.deepEqual(withoutDnsSdIds(printers), [{
    displayName: "Legacy Office",
        source: "dns-sd",
    availability: "discovered",
    canPrint: false,
  }]);
  for (const printer of printers) assertOpaqueId(printer);
});

test("includes WSD printers from Windows Device Enumeration without marking them printable", async () => {
  const deviceId = "XFw_XFNXRCNEQUZVUG5QUHJvdmlkZXIjV1NEUHJpbnRlciMwMDAwMDAwMA";
  const displayName = "V1NEIE9mZmljZSBQcmludGVy";
  const printers = await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand() {
      return { stdout: `WSD\t${deviceId}\t${displayName}\t1\t0\n` };
    },
  });

  assert.deepEqual(printers.map(({ id, ...printer }) => printer), [{
    displayName: "WSD Office Printer",
    source: "windows-wsd",
    protocol: "wsd",
    availability: "discovered",
    canPair: true,
    isPaired: false,
    canPrint: false,
  }]);
  assert.match(printers[0].id, /^wsd:[a-f0-9]{64}$/);
  assert.notEqual(printers[0].id, `wsd:${deviceId}`);
});

test("ignores malformed WSD records from the native Windows helper", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand() {
      return { stdout: "WSD\tnot-base64\t\t2\t0\n" };
    },
  });

  assert.deepEqual(printers, []);
});

test("pairs only a discovered WSD endpoint through the native Windows helper", async () => {
  const deviceId = TEST_WSD_DEVICE_ID;
  const printer = await createDiscoveredWsdPrinter({ canPair: true, isPaired: false });
  let received;
  const result = await pairDiscoveredWsdPrinter(printer, {
    platform: "win32",
    async runCommand(command, args, options) {
      received = { command, args, options };
      return { stdout: "WSD_PAIR_RESULT\tPAIRED\n" };
    },
  });

  assert.equal(received.command, windowsHelperPath);
  assert.deepEqual(received.args, ["--pair-wsd", deviceId]);
  assert.deepEqual(received.options, { timeout: 120000, maxBuffer: 1048576, windowsHide: true });
  assert.deepEqual(result, { status: "paired", protocol: "wsd", refreshRequired: true });
});

test("keeps WSD selectors usable across a refreshed search while pairing by the private device ID", async () => {
  const selectedPrinter = await createDiscoveredWsdPrinter();
  const otherDeviceId = Buffer.from("WSD-Another-Printer", "utf8").toString("base64url");
  const otherDisplayName = Buffer.from("Another Printer", "utf8").toString("base64url");
  await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand() {
      return { stdout: `WSD\t${otherDeviceId}\t${otherDisplayName}\t1\t0\n` };
    },
  });

  let receivedArgs;
  const result = await pairDiscoveredWsdPrinter(selectedPrinter, {
    platform: "win32",
    async runCommand(_command, args) {
      receivedArgs = args;
      return { stdout: "WSD_PAIR_RESULT\tPAIRED\n" };
    },
  });
  assert.deepEqual(receivedArgs, ["--pair-wsd", TEST_WSD_DEVICE_ID]);
  assert.deepEqual(result, { status: "paired", protocol: "wsd", refreshRequired: true });
});

test("maps a WSD endpoint that becomes non-pairable to a clear error", async () => {
  const printer = await createDiscoveredWsdPrinter({ canPair: true, isPaired: false });
  await assert.rejects(
    pairDiscoveredWsdPrinter(printer, {
      platform: "win32",
      async runCommand() {
        const error = new Error("Windows reports the device is no longer pairable");
        error.code = 2;
        error.stdout = "WSD_PAIR_RESULT\tNOT_PAIRABLE\n";
        throw error;
      },
    }),
    { code: "PRINTER_NOT_PAIRABLE" },
  );
});

test("does not invoke Windows pairing for arbitrary or malformed printer IDs", async () => {
  let invoked = false;
  await assert.rejects(
    pairDiscoveredWsdPrinter({ id: "wsd:../not-a-device", canPair: true }, {
      platform: "win32",
      async runCommand() { invoked = true; },
    }),
    { code: "INVALID_PRINTER_SELECTION" },
  );
  assert.equal(invoked, false);
});

test("reports user cancellation from the Windows WSD pairing dialog", async () => {
  const printer = await createDiscoveredWsdPrinter({ canPair: true, isPaired: false });
  const result = await pairDiscoveredWsdPrinter(printer, {
    platform: "win32",
    async runCommand() {
      const error = new Error("pairing was canceled");
      error.code = 2;
      error.stdout = "WSD_PAIR_RESULT\tCANCELED\n";
      throw error;
    },
  });

  assert.deepEqual(result, { status: "cancelled", protocol: "wsd", refreshRequired: false });
});

test("rechecks live Windows pairing state instead of trusting a cached paired flag", async () => {
  let invoked = false;
  const printer = await createDiscoveredWsdPrinter({ canPair: false, isPaired: true });
  const result = await pairDiscoveredWsdPrinter(printer, {
    platform: "win32",
    async runCommand() {
      invoked = true;
      return { stdout: "WSD_PAIR_RESULT\tALREADY_PAIRED\n" };
    },
  });

  assert.deepEqual(result, { status: "already-paired", protocol: "wsd", refreshRequired: true });
  assert.equal(invoked, true);
});

test("rechecks a WSD printer whose cached state says it cannot pair", async () => {
  let invoked = false;
  const printer = await createDiscoveredWsdPrinter({ canPair: false, isPaired: false });
  const result = await pairDiscoveredWsdPrinter(printer, {
    platform: "win32",
    async runCommand() {
      invoked = true;
      return { stdout: "WSD_PAIR_RESULT\tPAIRED\n" };
    },
  });

  assert.deepEqual(result, { status: "paired", protocol: "wsd", refreshRequired: true });
  assert.equal(invoked, true);
});

test("uses Windows' live non-pairable result instead of trusting the cached discovery flag", async () => {
  let invoked = false;
  await assert.rejects(
    pairDiscoveredWsdPrinter(await createDiscoveredWsdPrinter({ canPair: false, isPaired: false }), {
      platform: "win32",
      async runCommand() {
        invoked = true;
        const error = new Error("Windows reports the device is no longer pairable");
        error.code = 2;
        error.stdout = "WSD_PAIR_RESULT\tNOT_PAIRABLE\n";
        throw error;
      },
    }),
    { code: "PRINTER_NOT_PAIRABLE" },
  );
  assert.equal(invoked, true);
});

test("reports an incomplete Windows WSD recheck as a timeout, not as a missing printer", async () => {
  await assert.rejects(
    pairDiscoveredWsdPrinter(await createDiscoveredWsdPrinter({ canPair: false, isPaired: false }), {
      platform: "win32",
      async runCommand() {
        const error = new Error("Windows did not complete device enumeration");
        error.code = 4;
        error.stdout = "WSD_PAIR_RESULT\tTIMEOUT\n";
        throw error;
      },
    }),
    {
      code: "PRINTER_DISCOVERY_TIMEOUT",
      message: "Windows did not finish checking for the selected WSD printer. Search again before trying to pair it.",
    },
  );
});

test("reports when the selected WSD printer is no longer present on Windows", async () => {
  const printer = await createDiscoveredWsdPrinter({ canPair: true, isPaired: false });
  await assert.rejects(
    pairDiscoveredWsdPrinter(printer, {
      platform: "win32",
      async runCommand() {
        const error = new Error("device is no longer present");
        error.code = 2;
        error.stdout = "WSD_PAIR_RESULT\tNOT_FOUND\n";
        throw error;
      },
    }),
    { code: "PRINTER_NOT_FOUND" },
  );
});

test("rejects WSD pairing on non-Windows platforms", async () => {
  await assert.rejects(
    pairDiscoveredWsdPrinter({ id: "wsd:QUJD", canPair: true }, { platform: "darwin" }),
    { code: "PRINTER_PAIRING_UNSUPPORTED" },
  );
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


test("rejects discovered printer URIs that embed usernames or passwords", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return {
        stdout: [
          "ipp://user:secret@printer.local:631/ipp/print",
          "ipps://user%40example.com:secret@secure-printer.local/ipp/print",
        ].join("\n"),
      };
    },
  });

  assert.deepEqual(printers, []);
});


test("rejects WSD records containing invalid UTF-8 or control characters", async () => {
  const validDeviceId = Buffer.from("WSD-Office-Printer", "utf8").toString("base64url");
  const validDisplayName = Buffer.from("WSD Office Printer", "utf8").toString("base64url");
  const invalidUtf8 = Buffer.from([0xff]).toString("base64url");
  const controlCharacters = Buffer.from("Printer\nInjected Record", "utf8").toString("base64url");
  const bidirectionalControl = Buffer.from("Office\u202EPrinter", "utf8").toString("base64url");

  const printers = await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand() {
      return {
        stdout: [
          `WSD\t${invalidUtf8}\t${validDisplayName}\t1\t0`,
          `WSD\t${validDeviceId}\t${invalidUtf8}\t1\t0`,
          `WSD\t${validDeviceId}\t${controlCharacters}\t1\t0`,
          `WSD\t${validDeviceId}\t${bidirectionalControl}\t1\t0`,
        ].join("\n"),
      };
    },
  });

  assert.deepEqual(printers, []);
});


test("rejects printer service URIs containing control characters", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return {
        stdout: [
          "ipp://printer.local/ipp/print\tinjected",
          "ipps://secure-printer.local/ipp/print\u0000injected",
          "lpd://legacy-printer.local/queue\u007f",
          "ipp://office-printer.local/ipp/print\u0085injected",
        ].join("\n"),
      };
    },
  });

  assert.deepEqual(printers, []);
});


test("rejects percent-encoded control characters in printer service hostnames", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return {
        stdout: [
          "ipp://Office%0APrinter.local:631/ipp/print",
          "ipps://Secure%09Printer.local:443/ipp/print",
          "lpd://Legacy%7FPrinter.local:515/queue",
          "ipp://Office%C2%85Printer.local:631/ipp/print",
        ].join("\n"),
      };
    },
  });

  assert.deepEqual(printers, []);
});


test("preserves IPv6 printer hosts when deriving the display name", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return { stdout: "ipps://[2001:db8::25]:631/ipp/print\n" };
    },
  });

  assert.deepEqual(withoutDnsSdIds(printers), [{
    displayName: "Network printer",
        source: "dns-sd",
    availability: "discovered",
    canPrint: false,
  }]);
  for (const printer of printers) assertOpaqueId(printer);
});


test("rejects bidirectional override characters in printer service hostnames", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return {
        stdout: [
          "ipp://Office%E2%80%AEevil.local:631/ipp/print",
          "ipps://Secure%E2%80%8FPrinter.local:443/ipp/print",
        ].join("\n"),
      };
    },
  });

  assert.deepEqual(printers, []);
});


test("does not expose dotted IPv4 addresses disguised as local printer hostnames", async () => {
  const serviceUri = "ipp://192.168.10.24.local:631/ipp/print";
  const printers = await discoverNetworkPrinterServices({
    platform: "linux",
    async runCommand() {
      return { stdout: `${serviceUri}\n` };
    },
  });

  assert.deepEqual(withoutDnsSdIds(printers), [{
    displayName: "Network printer",
    source: "dns-sd",
    availability: "discovered",
    canPrint: false,
  }]);
  assert.equal(JSON.stringify(printers).includes("192.168.10.24"), false);
  for (const printer of printers) assertOpaqueId(printer);
});


test("reports an incomplete macOS Bonjour resolution as a retryable timeout", async () => {
  await assert.rejects(
    discoverNetworkPrinterServices({
      platform: "darwin",
      async runCommand() {
        const error = new Error("Bonjour endpoint resolution timed out");
        error.code = 1;
        error.stderr = "BONJOUR_RESOLVE_TIMEOUT: Some advertised printer services did not resolve.";
        throw error;
      },
    }),
    {
      code: "PRINTER_DISCOVERY_TIMEOUT",
      message: "Some advertised printers did not finish responding to Bonjour discovery. Search again in a moment.",
    },
  );
});


test("keeps valid Linux printers returned before a later CUPS browse failure", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "linux",
    async runCommand() {
      const error = new Error("a later printer service could not be resolved");
      error.code = 2;
      error.stdout = "ipp://Office-Printer.local:631/ipp/print\n";
      error.stderr = "CUPS could not resolve one advertised service";
      throw error;
    },
  });

  assert.deepEqual(withoutDnsSdIds(printers), [{
    displayName: "Office Printer",
    source: "dns-sd",
    availability: "discovered",
    canPrint: false,
  }]);
  for (const printer of printers) assertOpaqueId(printer);
});


test("does not accept failed Linux discovery when partial output has no valid printer URI", async () => {
  await assert.rejects(
    discoverNetworkPrinterServices({
      platform: "linux",
      async runCommand() {
        const error = new Error("CUPS service resolution failed");
        error.code = 2;
        error.stdout = "ipp://user:secret@printer.local:631/ipp/print\n";
        throw error;
      },
    }),
    {
      code: "PRINTER_DISCOVERY_FAILED",
      message: "Network printer discovery could not be completed.",
    },
  );
});


test("rejects WSD names and identifiers containing invisible Unicode format characters", async () => {
  const deviceId = Buffer.from("WSD-Office\u200BPrinter", "utf8").toString("base64url");
  const displayName = Buffer.from("Office\u2060Printer", "utf8").toString("base64url");

  const printers = await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand() {
      return {
        stdout: "WSD\t" + deviceId + "\t" + displayName + "\t1\t0\n",
      };
    },
  });

  assert.deepEqual(printers, []);
});

test("rejects percent-encoded invisible Unicode format characters in printer hostnames", async () => {
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return {
        stdout: [
          "ipp://Office%E2%80%8BPrinter.local:631/ipp/print",
          "ipps://Secure%E2%81%A0Printer.local:443/ipp/print",
          "lpd://Legacy%EF%BB%BFPrinter.local:515/queue",
          "ipp://Soft%E2%80%ADHyphen.local:631/ipp/print",
        ].join("\n"),
      };
    },
  });

  assert.deepEqual(printers, []);
});


test("limits Windows WSD display names without changing the opaque device selector", async () => {
  const deviceId = Buffer.from("WSD-Office-Printer", "utf8").toString("base64url");
  const displayName = Buffer.from("W".repeat(700), "utf8").toString("base64url");

  const printers = await discoverNetworkPrinterServices({
    platform: "win32",
    async runCommand() {
      return {
        stdout: "WSD\t" + deviceId + "\t" + displayName + "\t1\t0\n",
      };
    },
  });

  assert.equal(printers.length, 1);
  assert.equal(printers[0].displayName.length, 512);
  assert.match(printers[0].id, /^wsd:[a-f0-9]{64}$/);
});


test("limits Bonjour printer display names to the shared public text limit", async () => {
  const longHostname = `Office-${"P".repeat(600)}.local`;
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return { stdout: `ipp://${longHostname}:631/ipp/print\n` };
    },
  });

  assert.equal(printers.length, 1);
  assert.equal(printers[0].displayName.length, 512);
  assert.equal(printers[0].displayName.startsWith("Office "), true);
});


test("reports a Linux CUPS discovery timeout as retryable instead of a generic failure", async () => {
  await assert.rejects(
    discoverNetworkPrinterServices({
      platform: "linux",
      async runCommand() {
        const error = new Error("Command timed out");
        error.killed = true;
        error.signal = "SIGTERM";
        error.stdout = "";
        throw error;
      },
    }),
    {
      code: "PRINTER_DISCOVERY_TIMEOUT",
      message: "Linux did not finish searching for network printers. Search again in a moment.",
    },
  );
});


test("rejects oversized printer service URIs before parsing or creating discovery IDs", async () => {
  const oversizedPath = "x".repeat(9000);
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return { stdout: "ipp://printer.local/" + oversizedPath + "\n" };
    },
  });

  assert.deepEqual(printers, []);
});


test("measures the printer service URI limit in UTF-8 bytes rather than JavaScript characters", async () => {
  const multibytePath = "\u00e9".repeat(5000);
  assert.equal(multibytePath.length, 5000);
  assert.ok(Buffer.byteLength(multibytePath, "utf8") > 8192);
  const printers = await discoverNetworkPrinterServices({
    platform: "darwin",
    async runCommand() {
      return { stdout: "ipp://printer.local/" + multibytePath + "\n" };
    },
  });

  assert.deepEqual(printers, []);
});
