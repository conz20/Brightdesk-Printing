# Platform and printer compatibility

## Supported desktop targets

| Platform | System print path | Compatibility condition |
|---|---|---|
| Windows | Windows printing subsystem | Printer is installed and available to the current user |
| macOS | macOS printing subsystem | Printer is configured and available in macOS |
| Linux | System print service, commonly CUPS with IPP | CUPS/IPP and any required driver are installed and configured |

## Printer types

- USB printers are available when the operating system has configured them.
- Network printers are available when the operating system can reach and use them.
- AirPrint and IPP-capable printers can be used through supported operating-system configuration.
- Legacy or vendor-specific printers may require their manufacturer's driver or utility.

## Compatibility promise

Brightdesk aims to work with printers that the host operating system exposes to desktop applications. It does not claim that every printer model, connection type, optional feature or driver is supported.

Printer capability reporting must be based on runtime evidence. Do not show unsupported options as available merely because another printer supports them.

## Known constraints

- Electron documents that only one page range is honoured on macOS when multiple page ranges are provided. The initial API passes validated ranges through; a future UI should warn or constrain the selection when running on macOS.
- Printer status values are platform/runtime data and must not be interpreted as a guarantee that a device will successfully print.
- A successful submission callback is not a physical completion receipt.
