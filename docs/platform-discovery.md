# Native printer discovery research and implementation plan

## Decision

Brightdesk Printing delegates printer installation, driver selection, queue management and actual print submission to the host operating system. Brightdesk adds a consistent application-facing experience and uses supported operating-system discovery interfaces; it does not create a parallel driver stack.

A discovered device is not automatically a usable print queue. Discovery results must remain separate from configured queues until the operating system exposes a queue that can accept print jobs.

## Windows

### Application print path

Microsoft documents the Windows print architecture as an application-facing, device-independent print API feeding the Windows Print Spooler and the selected printer's driver/port path. The spooler accepts jobs, manages queues and sends the resulting data to the printer. Brightdesk should submit print jobs through the supported Windows/Electron print path rather than implement spooler or rendering behaviour itself.

### Printer enumeration and discovery

- Use the Windows printing subsystem to enumerate configured printer queues (Win32 `EnumPrinters`).
- Use Windows device enumeration for discovery of network-attached devices. Microsoft documents WSD printer discovery and pairing through `Windows.Devices.Enumeration`; once paired, the WSD port monitor installs the printer.
- For a dynamic discovery experience, investigate `DeviceWatcher` rather than blocking a long-running snapshot operation. Microsoft documents added, removed and updated device events.
- Treat WSD and DNS-SD as supported discovery paths, not as a promise that every printer exposes either protocol.
- Prefer Microsoft's modern IPP inbox class driver for compatible IPP printers. Print Support Apps are an optional vendor extension for device-specific settings and experiences; Brightdesk must not require one for basic printing.

### Brightdesk implementation status

Not implemented in this repository yet. The Windows implementation needs a small, reviewable native bridge/helper for Windows device enumeration and pairing. A PowerShell list of installed queues is not a substitute for network discovery and must not be labelled as such.

## macOS

### Application print path

Use Apple's Core Printing and the standard macOS print panel. Core Printing provides APIs to list printers available to the local print server and launch the printer browser. Keep the operating system responsible for printer setup, drivers, queues and print submission.

### Discovery

- Use Core Printing for printers available to the local print server.
- Use supported Bonjour/DNS-SD IPP discovery for network printers. This repository's first network discovery implementation invokes CUPS `ippfind` for `_ipp._tcp` and `_ipps._tcp` services.
- AirPrint/IPP-compatible devices can often be used without separate manufacturer drivers.
- USB devices not yet configured as printers still require native macOS printer/device discovery and the user's Add Printer workflow; the current IPP DNS-SD implementation does not claim to find every unconfigured USB device.

### Brightdesk implementation status

The shared adapter now exposes `discoverNetworkPrinters()` separately from `listPrinters()`. On macOS, the current implementation searches for IPP/IPPS DNS-SD services and returns them as `availability: "discovered"` and `canPrint: false`. This deliberately prevents a discovered network service from being mistaken for an installed queue.

The macOS command availability and behaviour must be verified on the supported macOS versions using the project's self-hosted Mac runner. A physical printer test is still required for end-to-end hardware confidence.

## Linux

### Application print path

Use CUPS and its IPP interfaces. CUPS provides local and network printing, queue management, job submission and standard command-line/API access. Do not embed a separate CUPS server or modify system configuration from Brightdesk.

### Discovery

- Use configured destinations from the system print service.
- Use CUPS DNS-SD discovery / `ippfind` for advertised IPP and IPPS network printers.
- Use the desktop environment's printer settings for adding a discovered device and any required driver/application.
- Legacy and vendor-specific printers may require a distribution-provided driver or Printer Application.

### Brightdesk implementation status

The same IPP DNS-SD discovery module supports Linux where `ippfind` is installed. Linux integration and hardware testing remain pending.

## Shared discovery contract

A network discovery result includes:

- `id`: stable URI identity for the discovery result.
- `displayName`: a safe display label derived from the service URI.
- `uri`: the IPP/IPPS service URI.
- `source`: `ipp-dns-sd`.
- `availability`: `discovered`.
- `canPrint`: `false` until an operating-system queue is available.

The discovery function does not:
- add or configure a printer queue;
- install a driver or vendor utility;
- submit a print job;
- scan arbitrary IP ranges or probe unrelated devices;
- upload printer information or document contents.

The user must add the printer through the operating system, after which Brightdesk refreshes its configured printer list.

## Ordered implementation plan

1. **Shared discovery contract and IPP DNS-SD** — added in this PR for macOS/Linux, with isolated tests.
2. **macOS verification** — verify the `ippfind` binary, timeout behaviour, network discovery and native Add Printer hand-off on the supported Mac runner; add a physical printer test when hardware is available.
3. **macOS native printer list and setup hand-off** — integrate Core Printing / standard macOS UI where Electron's system printer list is insufficient.
4. **Windows native discovery** — implement `EnumPrinters` plus WSD/DNS-SD device discovery with a native Windows bridge; use the native Windows Add device / Add manually UI for pairing.
5. **Linux native integration** — verify CUPS destinations, DNS-SD discovery and the desktop Add Printer hand-off on a supported Linux runner.
6. **Capability inspection** — query real printer capabilities only through the OS/IPP interface and report unknown values as unknown.
7. **Cross-platform acceptance** — test configured queues, discovered-but-not-added devices, unavailable devices, user cancellation, refresh and print submission separately.

No platform may be marked hardware-verified without an actual device test. A successful discovery is not proof that the printer can accept or physically complete a job.

## Official references

- Microsoft, [Introduction to Printing](https://learn.microsoft.com/en-us/windows-hardware/drivers/print/introduction-to-printing)
- Microsoft, [Print Spooler Architecture](https://learn.microsoft.com/en-us/windows-hardware/drivers/print/print-spooler-architecture)
- Microsoft, [EnumPrinters](https://learn.microsoft.com/en-us/windows/win32/printdocs/enumprinters)
- Microsoft, [Installing Printers that Support Web Services for Devices](https://learn.microsoft.com/en-us/windows-hardware/drivers/print/web-services-device-installation)
- Microsoft, [Enumerate devices](https://learn.microsoft.com/en-us/windows/apps/develop/devices-sensors/enumerate-devices)
- Microsoft, [DeviceWatcher](https://learn.microsoft.com/en-us/uwp/api/windows.devices.enumeration.devicewatcher)
- Microsoft, [Print Schema](https://learn.microsoft.com/en-us/windows-hardware/drivers/print/print-schema)
- Apple, [Core Printing](https://developer.apple.com/documentation/applicationservices/core_printing)
- Apple, [PMServerCreatePrinterList](https://developer.apple.com/documentation/applicationservices/1459953-pmservercreateprinterlist)
- OpenPrinting, [CUPS](https://openprinting.github.io/cups/)
- OpenPrinting, [ippfind](https://openprinting.github.io/cups/doc/man-ippfind.html)
- OpenPrinting, [Using Network Printers](https://openprinting.github.io/cups/doc/network.html)
- Printer Working Group, [IPP Everywhere](https://www.pwg.org/ipp/everywhere.html)
