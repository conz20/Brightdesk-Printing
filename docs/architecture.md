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
- Distinguish a device that was found from a configured queue that can accept print jobs.
- Offer a user-invoked link or action to the operating system's native Add Printer workflow when no usable queue is available.
- Refresh printer discovery after the user returns from system setup.
- Validate shared print settings before submission.
- Translate the shared options to the desktop runtime's supported print options.
- Report submission success or a clear failure without claiming physical print completion.

## Platform integration model

- **Windows:** use the Windows Print Spooler and supported Windows discovery facilities. Win32 `EnumPrinters` is the native reference for enumerating installed local printers, user connections and supported shared/network printer scopes. If no suitable queue is available, give the user the Windows **Printers & scanners → Add device** workflow, including its manual-add route. Do not silently create queues or install drivers.
- **macOS:** use Core Printing to obtain the printers available to the local print server. If none is usable, offer the native **System Settings → Printers & Scanners → Add Printer** workflow.
- **Linux:** use the system print service, commonly CUPS. Use its configured queues and supported discovery backends (including DNS-SD/Bonjour and IPP where available), then direct the user to the desktop printer settings or CUPS administration path when setup is needed.

Electron's `webContents.getPrintersAsync()` remains the initial cross-platform enumeration path. Additional native discovery and setup integration must be added as separately testable platform capabilities; documentation must not imply they are already implemented.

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

The initial public contract is:

- `listPrinters()` returns normalized system printer information.
- `print(request)` submits the current document using user-visible system settings.

The discovery expansion should add a narrow, explicit capability to open the native printer setup workflow (or return a clear unsupported result where a platform does not permit this). The user must invoke that action. The renderer must not receive raw Electron objects or driver-specific metadata. Products should expose a narrow, validated IPC interface and keep the print operation in the trusted main process.

## Delivery result

A successful Electron print callback means the print API reported success for submission. It does not prove that pages physically printed or that a later spooler/device error did not occur.
