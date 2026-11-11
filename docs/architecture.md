# Architecture

## Design

Brightdesk Printing is a shared application-layer adapter, not a printer-driver project.

Each Brightdesk desktop product owns its document rendering lifecycle. The product's trusted desktop main process passes its already-rendered document surface to the Brightdesk Printing adapter. The adapter validates user-selected settings and calls the desktop runtime's system-print API.

```text
Brightdesk product
  -> trusted main-process integration
  -> Brightdesk Printing contract
  -> Electron system print API
  -> operating-system print subsystem
  -> installed driver / IPP-capable printer
```

## Responsibilities

- Discover printers registered with the operating system.
- Normalize printer metadata into a small cross-product shape.
- Validate shared print settings before submission.
- Translate the shared options to the desktop runtime's supported print options.
- Report submission success or a clear failure.

## Non-responsibilities

- Writing or installing printer drivers.
- Replacing Windows Print Spooler, macOS printing, CUPS, or IPP.
- Discovering arbitrary devices by scanning the local network.
- Uploading documents or print data to a remote service.
- Guaranteeing that a printer has paper, ink, toner, or is physically reachable.
- Claiming physical print completion after the OS accepts a job.

## Platform model

Electron's system printing API delegates printing to the platform's configured printer stack. On Windows this uses the installed Windows printer stack; on macOS it uses printers configured in macOS; on Linux it depends on the system printing service and driver/protocol configuration.

Printer support therefore depends on the user's operating system, installed drivers, printer connection and supported protocols. IPP Everywhere is a useful compatibility target for supported network printers, not a promise of universal device compatibility.

## API boundary

The initial public contract is:

- `listPrinters()` returns normalized system printer information.
- `print(request)` submits the current document using user-visible system settings.

The renderer must not receive raw Electron objects or driver-specific metadata. Products should expose a narrow, validated IPC interface and keep the print operation in the trusted main process.

## Delivery result

A successful Electron print callback means the print API reported success for submission. It does not prove that pages physically printed or that a later spooler/device error did not occur.
