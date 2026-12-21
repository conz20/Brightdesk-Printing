# Product integration

All ten Brightdesk customer products use the same shared printing contract:

1. Pages
2. Sheets
3. Decks
4. Notes
5. Database
6. Forms
7. Lists
8. Planner
9. To Do
10. Workspace

**Since 22 December 2026 all ten are connected through [the shared Print page](print-page.md).** The rules below still hold, except that the Print page itself is the confirmation: it prints without a second print window, as Word and Excel do. The print window of the computer stays one click away.

## Integration rules

- Keep document rendering and document ownership inside the product.
- Invoke printing from the product's trusted desktop main process.
- Keep raw Electron `webContents` objects out of renderer code.
- Expose only narrowly scoped IPC operations for printer discovery and print submission.
- Validate IPC payloads again at the main-process boundary.
- Print only after the person presses Print on the Print page, which shows the printer, the choices and the paper.
- Do not silently print, persist document contents, or send print content to remote services.
- Use the same user-facing names and settings across products.
- Treat `systemName` as an opaque exact operating-system queue key. Pass it unchanged to `print({ printerName })` and `getPrinterCapabilities(systemName)`; do not trim, case-fold or otherwise normalize it. Display the separate, sanitized `displayName` value.

## Example

```js
import { shell } from "electron";
import { createElectronPrintAdapter } from "@brightdesk/printing";

// Create this adapter in the trusted desktop main process.
const printing = createElectronPrintAdapter(window.webContents, { shell });

const printers = await printing.listPrinters();
const networkDiscoveries = await printing.discoverNetworkPrinters();
// Discovery results are suggestions only; they are not print queues.

// Connect this function to the product's "Add printer" button.
async function onAddPrinterSelected() {
  await printing.openPrinterSettings();
  // The user completes setup in the operating system and returns to Brightdesk.
  return printing.listPrinters();
}

// Call printing.print() only after the user selects an available queue.
const result = await printing.print({
  printerName: printers[0]?.systemName,
  orientation: "portrait",
  color: true,
  duplex: "simplex",
  copies: 1,
});

if (result.status === "submitted") {
  // Tell the user the operating system accepted the print request.
  // Do not describe this as proof that the pages physically printed.
}
```

The example assumes the product has already verified that a printer is selected and that the document is ready to print. Production integration must also handle user cancellation and unavailable printers in the product's normal UI.



### Print submission result

A successful `print()` call returns `status: "submitted"` and a `requestedPrinterName` field. Treat that field only as the exact system queue name Brightdesk passed to Electron before opening the visible print dialog:

- When a queue was explicitly requested, `requestedPrinterName` echoes that requested queue name. It is not a receipt confirming the final destination; the user can choose a different printer in the system dialog.
- When Brightdesk did not request a specific queue, `requestedPrinterName` is `null`. Do not infer which default printer the user selected.
- Tell the user that the operating system accepted the submission, not that a particular printer received it or that pages physically printed.

Keep the product's selected-printer UI state separate from the submission result. Do not label `requestedPrinterName` as the confirmed destination or use it as proof of physical completion.


### Windows WSD pairing

Show an explicit Add/Pair action for a WSD printer discovery result. The `canPair` and `isPaired` fields are snapshots from discovery time; the printer can change state before the user acts. They may inform the initial UI label, but they must not be treated as the final eligibility check or used to skip the native pairing operation after the user selects the device.

Invoke pairing only in response to that user's explicit action:

```js
const result = await printing.pairNetworkPrinter(selectedWsdPrinter);

if (result.refreshRequired) {
  const configuredPrinters = await printing.listPrinters();
  // Update the product's printer list from the operating-system queues.
}
```

The native helper re-enumerates the exact selected WSD endpoint and checks its current presence, printer category and pairing state. It reports already-paired, no-longer-present, non-pairable, timed-out and cancelled outcomes separately. Windows handles any required pairing consent. This uses the Windows 10-and-later device enumeration/pairing APIs and also applies to Windows 11. Its WSDMON port monitor installs the printer queue after successful pairing. Always refresh and verify that the queue appears; do not mark a device ready from the discovery snapshot or pairing result alone. A cancelled pairing leaves the device unpaired and should be reported as cancelled, not as a failure or successful connection.

## Printer capabilities

Capability reporting is for an installed queue. Request it after the product has selected a printer from `listPrinters()`:

```js
const selectedPrinter = selectedPrinterFromTheProductUI; // user-selected installed queue
if (!selectedPrinter) return;

const capabilities = await printing.getPrinterCapabilities(selectedPrinter.systemName);

// null means the operating system did not confirm the capability.
// Do not treat null as supported or unsupported.
if (capabilities.capabilities.duplex.supported === true) {
  // The system reports duplex support.
}
```

The report uses the same shape in all ten products. It contains confirmed colour support, duplex details, paper labels, DPI resolutions and copy limit where available, plus source and completeness fields. A product must keep unknown values unknown and continue to show the native print dialog. Do not forward raw Electron printer options or vendor-specific metadata to the renderer.

## Discovery and queue distinction

- `listPrinters()` returns configured queues exposed by Electron and the operating system.
- `getPrinterCapabilities(systemName)` reports a safe shared subset of capabilities for a currently installed queue. Values the platform does not confirm are `null`.
- `discoverNetworkPrinters()` returns advertised IPP/IPPS and legacy LPD network services where the platform implementation is available.
- A discovery record has `canPrint: false`; do not pass its URI or ID as a printer name.
- The product must invoke `openPrinterSettings()` only in response to the user's "Add printer" action. After the user completes setup and returns, call `listPrinters()` again.
- If discovery is unsupported or unavailable on a platform, show a clear explanation and offer `openPrinterSettings()`. Do not silently create a queue or install a driver.
- The Electron main process must pass the trusted `shell` module when constructing the adapter on Windows/macOS. The shell module is used for the modern settings URI and the legacy macOS preference-pane path. The Linux hand-off launches only a fixed allowlist of installed printer-manager commands without invoking a shell.
- For macOS product builds, compile and bundle `native/macos/brightdesk-ipp-discovery` using `npm run build:macos-discovery`; declare `_ipp._tcp`, `_ipps._tcp`, `_printer._tcp` and `NSLocalNetworkUsageDescription` in the product app's Info.plist. The product must handle local-network permission being denied.
- Windows IPP/IPPS/LPD discovery uses WinDNS; WSD printer discovery uses the Windows `DeviceWatcher` API restricted to the WSD protocol and the Windows `Printer` category. `pairNetworkPrinter()` is only for a selected WSD discovery result. It rechecks the endpoint and starts basic Windows pairing; Windows handles any consent dialog and its WSDMON port monitor installs the printer. After pairing, call `listPrinters()` again and confirm the queue exists. Compile and bundle `native/windows/brightdesk-ipp-discovery.exe` with `npm run build:windows-discovery`; the owner-approved Brightdesk-Assets GitHub-hosted validation workflow can perform the native build and smoke test on a Windows Server 2022 VM without requiring an owner-operated Windows PC. The exact revision must pass that hosted Windows build and smoke test before Windows native support is claimed. Physical-printer checks remain optional. Do not show an empty list as proof that no printer exists.
- Linux discovery uses CUPS `ippfind` for IPP/IPPS and legacy LPD services. Modern IPP-over-USB printers can be exposed by the distribution's `ipp-usb` service. Brightdesk must use the existing CUPS queue after the operating system adds it; never install `ipp-usb`, CUPS backends or printer drivers itself.
