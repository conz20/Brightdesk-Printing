# Architecture

## Design

Brightdesk Printing is a shared application-layer adapter, not a printer-driver project.

Each Brightdesk desktop product owns its document rendering lifecycle. The product's trusted desktop main process passes its already-rendered document surface to the Brightdesk Printing adapter. The adapter validates user-selected settings and calls the desktop runtime's system-print API.

The target discovery and print flow is:

```text
Brightdesk product
  -> trusted main-process integration
  -> Brightdesk Printing contract
  -> enumerate printers exposed by the operating system
  -> supported native discovery when the user needs more printers
  -> native OS printer setup if no usable queue is available
  -> refresh and show available queues
  -> Electron system print API
  -> operating-system print subsystem
  -> installed OS driver or supported driverless print protocol
```

## Responsibilities

- Discover and list printers already registered with the operating system.
- Add platform-native discovery where the operating system supports it, without requiring a Brightdesk printer driver.
- Normalize printer metadata into a small cross-product shape.
- Report a safe, normalized subset of capabilities for an installed queue, with source and completeness information.
- Distinguish a device that was found from a configured queue that can accept print jobs.
- Expose `openPrinterSettings()` as a user-invoked action to open the operating system's native Add Printer workflow when no usable queue is available.
- Refresh printer discovery after the user returns from system setup.
- Validate shared print settings before submission.
- Translate the shared options to the desktop runtime's supported print options.
- Report submission success or a clear failure without claiming physical print completion.

## Platform integration model

- **Windows:** use the Windows Print Spooler and Electron to enumerate configured queues. The native helper uses WinDNS `DnsServiceBrowse`/`DnsServiceResolve` for advertised IPP/IPPS/LPD services and C++/WinRT `DeviceWatcher` for present WSD endpoints categorised as printers. `pairNetworkPrinter()` rechecks a selected WSD endpoint before calling Windows pairing; after pairing, refresh the Print Spooler queue list. Windows `WSDMON` handles queue installation. If no suitable queue is available, `openPrinterSettings()` opens Windows **Printers & scanners** via `ms-settings:printers`, including the manual-add route. Do not silently create queues or install drivers.
- **macOS:** use Core Printing and Electron to enumerate configured queues. The current native helper uses Apple's Network framework to browse Bonjour IPP/IPPS/LPD printer services. Each macOS product must bundle the helper and declare `_ipp._tcp`, `_ipps._tcp`, `_printer._tcp` plus a local-network usage description in its Info.plist. If no queue is usable, `openPrinterSettings()` opens **System Settings → Printers & Scanners** on modern macOS. If that settings URI is unavailable, it uses Electron's `shell.openPath()` to open the legacy `/System/Library/PreferencePanes/PrintAndFax.prefPane` on older macOS.
- **Linux:** use the system print service, commonly CUPS. Use the configured queues exposed by Electron, plus CUPS IPP/IPPS/LPD DNS-SD discovery. For modern IPP-over-USB printers, rely on the distribution's `ipp-usb` service when installed; older USB/vendor-specific devices depend on the distribution's CUPS/udev backend and compatible system drivers. `openPrinterSettings()` launches the detected desktop's printer manager (KDE, GNOME or Deepin), then tries known Linux printer setup tools. If none is available, it returns a clear instruction to use the desktop's Settings → Printers panel.

Electron's `webContents.getPrintersAsync()` remains the cross-platform configured-queue enumeration path. Linux CUPS, macOS Network framework and Windows WinDNS provide IPP/IPPS/LPD discovery behind one shared adapter; Windows additionally uses `DeviceWatcher` for WSD printer discovery and an explicit `pairNetworkPrinter()` action. Native helper builds and the queue-installation hand-off require matching-platform engineering verification. Physical printer acceptance is optional extended compatibility evidence and is not a software acceptance prerequisite.

## Discovery boundaries

Brightdesk must not attempt to discover printers by scanning arbitrary IP ranges, probing unrelated hosts or trying vendor-specific ports. Use operating-system discovery and the network/printer services the user has made available to that operating system.

Printer discovery is not a guarantee of print capability. A discovered device may need a user-approved queue, compatible driver, protocol, network access or permissions before it can accept a job.

## Non-responsibilities

- Writing, bundling or silently installing printer drivers.
- Replacing Windows Print Spooler, macOS printing, CUPS or IPP.
- Guaranteeing that every printer model or connection method is supported.
- Guaranteeing that a printer has paper, ink, toner or is physically reachable.
- Uploading documents or print data to a remote service.
- Claiming physical print completion after the OS accepts a job.

## API boundary

The current adapter contract is:

- `listPrinters()` returns configured system printer information.
- `discoverNetworkPrinters()` separately returns advertised IPP/IPPS/LPD services on supported platforms and WSD endpoints on Windows. A discovery result is not a configured queue.
- `pairNetworkPrinter(printer)` is a Windows-only, explicit user action for a WSD discovery record. It rechecks the selected WSD printer through Windows device enumeration and requests Windows pairing; it does not itself prove that a print queue is usable.
- `getPrinterCapabilities(systemName)` returns allowlisted colour, duplex, paper-size, resolution and copy-limit fields for an installed queue. Windows uses driver `DeviceCapabilitiesW`; macOS and Linux query the selected CUPS queue with `lpoptions`. Missing information remains `null`, and raw platform-specific printer options are never exposed.
- `openPrinterSettings()` launches the native printer setup UI only when the user invokes it. Windows and macOS use fixed trusted settings URIs; Linux uses an allowlist of known desktop printer-manager commands without a shell.
- `print(request)` submits the current document using user-visible system settings.

The native setup action never accepts a caller-provided URL or command, creates a queue, installs a driver or changes system printer configuration itself. The user must invoke that action. The renderer must not receive raw Electron objects or driver-specific metadata. Products should expose a narrow, validated IPC interface and keep the print operation in the trusted main process.

## Delivery result

A successful Electron print callback means the print API reported success for submission. It does not prove that pages physically printed or that a later spooler/device error did not occur.
