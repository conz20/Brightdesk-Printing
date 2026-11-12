import test from "node:test";
import assert from "node:assert/strict";
import { openPrinterSettings } from "../src/printer-settings.mjs";

test("opens the Windows Printers & scanners page through the trusted settings URI", async () => {
  let opened;
  const result = await openPrinterSettings({
    platform: "win32",
    shell: {
      async openExternal(uri, options) {
        opened = { uri, options };
      },
    },
  });

  assert.deepEqual(opened, {
    uri: "ms-settings:printers",
    options: { logUsage: true },
  });
  assert.deepEqual(result, {
    status: "opened",
    platform: "win32",
    destination: "system-printer-settings",
  });
});

test("opens the macOS Printers & Scanners settings panel", async () => {
  let opened;
  await openPrinterSettings({
    platform: "darwin",
    shell: {
      async openExternal(uri, options) {
        opened = { uri, options };
      },
    },
  });

  assert.deepEqual(opened, {
    uri: "x-apple.systempreferences:com.apple.Print-Scan-Settings.extension",
    options: { activate: true },
  });
});

test("opens the KDE printer manager with its add-printer action", async () => {
  let launched;
  const result = await openPrinterSettings({
    platform: "linux",
    env: { XDG_CURRENT_DESKTOP: "KDE" },
    async launchCommand(command, args) {
      launched = { command, args };
    },
  });

  assert.deepEqual(launched, {
    command: "systemsettings",
    args: ["kcm_printer_manager", "--args", "--add-printer"],
  });
  assert.deepEqual(result, {
    status: "opened",
    platform: "linux",
    destination: "system-printer-settings",
  });
});

test("opens GNOME printer settings on GNOME desktops", async () => {
  let launched;
  await openPrinterSettings({
    platform: "linux",
    env: { XDG_CURRENT_DESKTOP: "ubuntu:GNOME" },
    async launchCommand(command, args) {
      launched = { command, args };
    },
  });

  assert.deepEqual(launched, {
    command: "gnome-control-center",
    args: ["printers"],
  });
});

test("falls back through known Linux printer setup tools when the preferred tool is absent", async () => {
  const attempts = [];
  const result = await openPrinterSettings({
    platform: "linux",
    env: { XDG_CURRENT_DESKTOP: "GNOME" },
    async launchCommand(command, args) {
      attempts.push({ command, args });
      if (command !== "system-config-printer") {
        const error = new Error("command not found");
        error.code = "ENOENT";
        throw error;
      }
    },
  });

  assert.deepEqual(attempts, [
    { command: "gnome-control-center", args: ["printers"] },
    { command: "system-config-printer", args: [] },
  ]);
  assert.equal(result.status, "opened");
});

test("reports a clear setup-unavailable error when Linux has no supported printer settings tool", async () => {
  await assert.rejects(
    openPrinterSettings({
      platform: "linux",
      env: { XDG_CURRENT_DESKTOP: "Unknown" },
      async launchCommand() {
        const error = new Error("command not found");
        error.code = "ENOENT";
        throw error;
      },
    }),
    {
      code: "PRINTER_SETUP_UNAVAILABLE",
      message: "Brightdesk could not open this desktop's printer settings. Open your computer's Settings and choose Printers to add the device.",
    },
  );
});

test("reports when the desktop cannot open a platform printer settings link", async () => {
  await assert.rejects(
    openPrinterSettings({ platform: "win32", shell: {} }),
    {
      code: "PRINTER_SETUP_UNAVAILABLE",
      message: "The desktop runtime cannot open the Windows printer settings page.",
    },
  );
});

test("rejects platforms without a supported printer settings hand-off", async () => {
  await assert.rejects(
    openPrinterSettings({ platform: "freebsd" }),
    { code: "PRINTER_SETUP_UNSUPPORTED" },
  );
});


test("opens the legacy macOS Print & Fax preference pane when modern System Settings is unavailable", async () => {
  const opened = [];
  await openPrinterSettings({
    platform: "darwin",
    shell: {
      async openExternal(uri) {
        opened.push(uri);
        throw new Error("modern settings URI is unavailable");
      },
      async openPath(path) {
        opened.push(path);
        return "";
      },
    },
  });

  assert.deepEqual(opened, [
    "x-apple.systempreferences:com.apple.Print-Scan-Settings.extension",
    "/System/Library/PreferencePanes/PrintAndFax.prefPane",
  ]);
});

test("reports a legacy macOS printer pane launch error instead of claiming settings opened", async () => {
  await assert.rejects(
    openPrinterSettings({
      platform: "darwin",
      shell: {
        async openExternal() {
          throw new Error("modern settings URI is unavailable");
        },
        async openPath() {
          return "The preference pane could not be opened";
        },
      },
    }),
    {
      code: "PRINTER_SETUP_UNAVAILABLE",
      message: "The operating system's printer settings could not be opened.",
    },
  );
});


test("falls back to the KDE kcmshell printer manager with its add-printer action", async () => {
  const attempts = [];
  await openPrinterSettings({
    platform: "linux",
    env: { XDG_CURRENT_DESKTOP: "KDE" },
    async launchCommand(command, args) {
      attempts.push({ command, args });
      if (command === "systemsettings") {
        const error = new Error("systemsettings is not installed");
        error.code = "ENOENT";
        throw error;
      }
    },
  });

  assert.deepEqual(attempts, [
    {
      command: "systemsettings",
      args: ["kcm_printer_manager", "--args", "--add-printer"],
    },
    {
      command: "kcmshell6",
      args: ["kcm_printer_manager", "--args", "--add-printer"],
    },
  ]);
});


test("supports the Plasma 5 kcmshell printer manager fallback", async () => {
  const attempts = [];
  await openPrinterSettings({
    platform: "linux",
    env: { XDG_SESSION_DESKTOP: "plasma" },
    async launchCommand(command, args) {
      attempts.push({ command, args });
      if (command !== "kcmshell5") {
        const error = new Error("printer manager is not installed");
        error.code = "ENOENT";
        throw error;
      }
    },
  });

  assert.deepEqual(attempts, [
    {
      command: "systemsettings",
      args: ["kcm_printer_manager", "--args", "--add-printer"],
    },
    {
      command: "kcmshell6",
      args: ["kcm_printer_manager", "--args", "--add-printer"],
    },
    {
      command: "kcmshell5",
      args: ["kcm_printer_manager", "--args", "--add-printer"],
    },
  ]);
});
