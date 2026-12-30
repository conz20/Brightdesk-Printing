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
- Use `DeviceWatcher` for WSD endpoint discovery. Restrict the selector to the WSD protocol, then use `System.Devices.Aep.Category` and `System.Devices.Aep.IsPresent` to show only present printer endpoints, not unrelated WSD devices or cached/offline endpoints. Wait for `EnumerationCompleted` so the initial scan can return early, with a bounded timeout for slow networks.
- Treat WSD and DNS-SD as supported discovery paths, not as a promise that every printer exposes either protocol.
- Treat WSD device IDs, WSD display names and DNS-SD hostnames as untrusted discovery data. Reject Unicode control (`Cc`), format (`Cf`), line-separator (`Zl`) and paragraph-separator (`Zp`) characters before creating discovery records or product-facing names; do not attempt to repair an ambiguous device identity. Accepted WSD friendly names and Bonjour printer display names are whitespace-normalized and limited to 512 characters; opaque printer selectors continue to derive from unchanged private device IDs or service URIs. Reject individual DNS-SD IPP/IPPS/LPD service URIs longer than 8 KiB of UTF-8 data before URL parsing or opaque selector creation; keep the child-process output cap at 1 MiB.
- Prefer Microsoft's modern IPP inbox class driver for compatible IPP printers. Print Support Apps are an optional vendor extension for device-specific settings and experiences; Brightdesk must not require one for basic printing.

### Brightdesk implementation status

The repository now contains a native C++ helper using WinDNS `DnsServiceBrowse` and `DnsServiceResolve` for `_ipp._tcp.local`, `_ipps._tcp.local` and `_printer._tcp.local`. Its native callback boundaries contain unexpected C++ exceptions; resolve results are still released and pending work is signalled complete when normalization fails. It also uses C++/WinRT `DeviceWatcher` (Windows 10 and later, including Windows 11) with the WSD protocol selector to discover only present endpoints whose Windows AEP category is `Printer`. The helper's base64url device identity is decoded and retained only in the trusted main process. Product interfaces receive a keyed, process-local HMAC selector instead; the mapping remains in main-process memory for that process lifetime and is bounded to 4096 recent selectors. The selector is not a credential or an authorization token. Discovery also returns `CanPair`/`IsPaired` snapshots, which are never treated as authoritative when the user acts. The selected pairing action re-enumerates the exact endpoint and checks its live state, so the snapshots must not be treated as authoritative when the user acts. Build it with `npm run build:windows-discovery` on Windows with Visual Studio C++ Build Tools and the Windows SDK. The Windows capability command validates queue names after UTF-8 decoding, using the same 255 UTF-16-code-unit limit as the JavaScript adapter so non-English names are not rejected merely because their UTF-8 encoding is longer. The build script locates the toolchain with `vswhere`, runs `VsDevCmd.bat`, and loads the x64 compiler environment itself, including when invoked by the owner-approved GitHub-hosted Windows validation. It verifies that the imported compiler environment targets x64 and that the selected SDK's UM and C++/WinRT include directories and x64 import-library directory are active in the compiler/linker search paths, not merely present on disk. The WSD pairing action re-enumerates the exact identity through the WSD-only selector, checks the printer category and presence again, then calls basic `PairAsync`; Windows handles any required system consent dialog. After pairing, the Windows WSDMON port monitor installs the printer queue. Brightdesk must refresh `listPrinters()` and must not treat discovery or pairing alone as proof that the queue is ready. The native Windows build and smoke test must be verified through the owner-approved GitHub-hosted Windows validation workflow on the exact revision; evidence from an earlier revision does not establish current-head acceptance. Physical-printer checks are optional extended compatibility evidence, not a software acceptance requirement.

## macOS

### Application print path

Use Apple's Core Printing and the standard macOS print panel. Core Printing provides APIs to list printers available to the local print server and launch the printer browser. Keep the operating system responsible for printer setup, drivers, queues and print submission.

### Discovery

- Use Apple's Network framework `NWBrowser` with Bonjour TXT records to browse local `_ipp._tcp`, `_ipps._tcp` and `_printer._tcp` services.
- Resolve only the endpoint of a printer service that was advertised through Bonjour. Do not scan arbitrary network addresses or ports. No document or print-job data is sent during discovery.
- Keep the discovered service separate from the configured queue. The user still needs to add it through macOS printer settings before Brightdesk marks it as available for printing.
- The app bundle must declare the Bonjour service types and a clear local-network purpose in `NSBonjourServices` and `NSLocalNetworkUsageDescription`. macOS can report denied local-network permission through the Network framework's waiting state; Brightdesk must show that as a permission/access problem, not as an empty printer list.
- AirPrint/IPP-compatible devices can often be used without separate manufacturer drivers.
- USB devices not yet configured as printers, printers that do not advertise IPP/IPPS/LPD, and devices blocked by network policy are outside this network-discovery path.

### Brightdesk implementation status

The repository now contains a small Swift helper using Apple's current Network framework for IPP/IPPS and legacy LPD services. Build it with `npm run build:macos-discovery`; the quality workflow compiles it on the repository's Mac runner. The Node adapter invokes that helper on macOS and returns discovered IPP/IPPS or LPD services as `availability: "discovered"` and `canPrint: false`. The helper waits for advertised Bonjour endpoints to finish resolving. Failed endpoint connections and ready connections without a resolved host are recorded as discovery errors; when no usable services remain, Brightdesk reports the error instead of returning a misleading empty list. Valid services that did resolve are retained.

The helper must also be built and bundled by each Brightdesk macOS product build. Its Bonjour service declarations and local-network usage description must be present in the product app's Info.plist. The native helper build and product packaging configuration still require matching-platform CI verification. Real-printer spot checks are optional and are not required to complete the software integration.

The adapter now provides a user-invoked native settings hand-off to System Settings → Printers & Scanners. If that URI is unavailable on an older release, it falls back to Electron `shell.openPath()` for the legacy `/System/Library/PreferencePanes/PrintAndFax.prefPane`. Core Printing also exposes `PMServerLaunchPrinterBrowser` and `PMServerCreatePrinterList` for the local print server, which remain candidates for a deeper native Add Printer experience. Physical printer verification is optional extended compatibility evidence, not a prerequisite for software acceptance.

## Linux

### Application print path

Use CUPS and its IPP interfaces. CUPS provides local and network printing, queue management, job submission and standard command-line/API access. Do not embed a separate CUPS server or modify system configuration from Brightdesk.

### Discovery

- Use configured destinations from the system print service.
- Use CUPS `ippfind` for advertised IPP, IPPS and legacy LPD network printers. Keep the search bounded to DNS-SD printer services; do not use broad IP-range or port scanning.
- Do not make `lpinfo -v` a new product dependency: OpenPrinting currently marks `lpinfo` as deprecated. It can still be useful as a diagnostic on older CUPS installations, but Brightdesk should prefer the system's configured queues plus the DNS-SD IPP/IPPS/LPD discovery path.
- Use the Linux distribution's CUPS and udev integration for USB devices. For modern IPP-over-USB printers, the distribution may provide `ipp-usb`, which exposes the USB printer's IPP service locally so CUPS and IPP discovery can use the same driverless path.
- Use the adapter's user-invoked `openPrinterSettings()` action to launch the desktop's printer manager. It prefers KDE `systemsettings` / `kcmshell6` / `kcmshell5`, GNOME `gnome-control-center printers`, or Deepin `dde-printer`, and falls back to `system-config-printer` where present. These are fixed executable/argument pairs launched without a shell.
- Legacy USB or vendor-specific printers may need a distribution-supported CUPS backend, Printer Application or manufacturer driver. Brightdesk must not download or install those packages itself.
- Use the configured queues exposed by CUPS/Electron for devices already installed. `lpstat -e` can report available network destinations; do not treat a discovered destination as a configured local queue.

### Brightdesk implementation status

The same IPP/IPPS/LPD DNS-SD discovery module supports Linux where CUPS `ippfind` is installed. If that system utility is absent, Brightdesk reports network discovery as unavailable but continues to list configured queues through Electron and offers the native printer-settings hand-off. When CUPS reports a browse or service-resolution error after already returning printer URIs, Brightdesk keeps only the URIs that pass its normal validation; if none are valid, discovery still reports a failure. It must not suggest rebuilding Brightdesk to restore a missing operating-system package. Modern IPP-over-USB devices can be discovered where the Linux distribution provides and runs `ipp-usb`; legacy USB discovery still depends on the distribution's own CUPS/udev support. The routine private quality workflow runs the Node.js adapter and contract suite on GitHub-hosted Ubuntu with Node.js 26.14.0; it does not install or validate CUPS utilities. The owner-approved Brightdesk-Assets Ubuntu validation has run the Printing Node.js suite on an earlier exact revision, but its recorded steps do not show CUPS utility installation or live queue integration. CUPS utility presence and actual system-queue integration remain unverified until separately tested. Automated tests cover adapter discovery and capability handling with controlled service results and virtual queues. These checks do not start a CUPS daemon or perform a live network scan. A successful run establishes only the commands and environment actually exercised, not physical-printer compatibility. Direct physical-printer spot checks remain optional.

## Printer capability inspection

Capability reporting applies only to a printer queue already present in the current operating-system printer list. A network discovery record or an unpaired WSD device cannot be queried as though it were an installed queue.

The shared `getPrinterCapabilities(systemName)` operation returns an allowlisted report:

- `color`: `true`, `false` or `null`;
- `duplex.supported`: `true`, `false` or `null`;
- `duplex.modes`: confirmed `long-edge` / `short-edge` modes, an empty list when explicitly not supported, or `null` when the binding direction is not known;
- `paperSizes`: reported paper labels or `null`;
- `resolutionsDpi`: reported X/Y DPI values or `null`;
- `maximumCopies`: a reported upper limit or `null`;
- `sources` and `completeness`: which operating-system sources contributed and whether the common report is unknown, partial or complete.

**Windows:** the native helper opens only the selected installed queue and calls the driver's `DeviceCapabilitiesW` API for colour, duplex, copy count, paper names and resolutions. This is the standard fixed capability subset exposed by that API. It does not replace the richer Windows PrintCapabilities XML model; unknown duplex binding direction and unreported attributes remain unknown.

**macOS and Linux:** the adapter queries the selected CUPS destination using `lpoptions -p <queue> -l`. Where Electron's printer record supplies allowlisted CUPS/IPP fields, those can also contribute. The command lists queue-specific options; the adapter does not use `lpoptions` to set, reset or create options. If the command is unavailable or the queue/driver does not publish details, the report falls back to safe metadata or returns unknown.

Raw Electron `printer.options`, printer URIs, vendor-private metadata and arbitrary driver strings are never returned. Capability inspection makes no queue changes and does not submit a print job. A product should use the visible system print dialog as the final authority and must not select a feature merely because its capability is unknown. Paper-size labels and public printer text are treated as untrusted operating-system or driver data; Unicode control (`Cc`), format (`Cf`), line-separator (`Zl`) and paragraph-separator (`Zp`) characters are removed from display text, and labels containing those characters or angle brackets are rejected. Public display text is whitespace-normalized and limited to 512 characters; the exact system queue name remains an opaque key for OS operations.

This is a useful shared baseline, not a guarantee that every driver publishes full capabilities. Advanced finishing, trays, staple/fold features, colour profiles and other vendor-specific options need future platform-specific support.

## Shared discovery contract

A network discovery result includes:

- `id`: a keyed HMAC-SHA-256 identifier derived from the service URI using a random key held only in the trusted process. It is stable during that process lifetime and changes after restart; it is not a credential or an authorization token.
- `displayName`: a safe display label derived from the advertised host name. IP-literal hosts, dotted-numeric names disguised as `.local` hosts, and malformed names use the generic label `Network printer`.
- `source`: `dns-sd`.
- `availability`: `discovered`.
- `canPrint`: `false` until an operating-system queue is available.

The service URI and network address stay inside the trusted main process and are not returned to products or renderers.

The discovery function does not:
- add or configure a printer queue;
- install a driver or vendor utility;
- submit a print job;
- scan arbitrary IP ranges or probe unrelated devices;
- upload printer information or document contents.

The user must add the printer through the operating system. The adapter's `openPrinterSettings()` action is a setup hand-off only; after the user returns, Brightdesk refreshes its configured printer list.

## Ordered implementation plan

1. **Shared discovery contract and initial IPP/IPPS/LPD DNS-SD** — implemented in this PR for macOS, Windows and Linux, with isolated Node tests. Native helper builds are required platform-specific engineering checks; physical hardware acceptance is optional extended compatibility evidence.
2. **macOS native Bonjour helper** — source and build script added; Mac CI compilation and real-device/package verification are still required.
3. **Native printer-settings hand-off** — implemented through fixed trusted OS settings URIs on Windows/macOS and an allowlist of desktop-native printer manager commands on Linux. End-to-end user approval and return-to-Brightdesk testing still required.
4. **Windows native discovery** — build and verify the combined WinDNS and WSD `DeviceWatcher` helper in the owner-approved GitHub-hosted Windows Server 2022 validation, verify configured queue enumeration, pair selected WSD printer endpoints through Windows-managed consent, refresh the installed queues, and test the native Add device / Add manually fallback UI. No owner-operated Windows PC is required.
5. **Linux native integration** — the owner-approved GitHub-hosted Ubuntu validation currently verifies the Node.js Printing test suite; it does not install CUPS utilities, verify an actual CUPS destination, or perform a live DNS-SD scan. Those system-integration checks remain outstanding until a suitable approved Linux environment runs them. Physical-printer spot checks remain optional.
6. **Expanded capability coverage** — add richer Windows PrintCapabilities XML and deeper macOS/Core Printing or IPP attribute coverage where real platform evidence supports it. The current safe shared baseline is implemented; unknown attributes must remain unknown.
7. **Cross-platform acceptance** — test configured queues, discovered-but-not-added devices, unavailable devices, user cancellation, refresh and print submission separately.

No platform may be marked hardware-verified without an actual device test. That label is optional compatibility evidence, not a prerequisite for software acceptance. A successful discovery is not proof that the printer can accept or physically complete a job.

## Official references

- Microsoft, [Introduction to Printing](https://learn.microsoft.com/en-us/windows-hardware/drivers/print/introduction-to-printing)
- Microsoft, [Print Spooler Architecture](https://learn.microsoft.com/en-us/windows-hardware/drivers/print/print-spooler-architecture)
- Microsoft, [EnumPrinters](https://learn.microsoft.com/en-us/windows/win32/printdocs/enumprinters)
- Microsoft, [Installing Printers that Support Web Services for Devices](https://learn.microsoft.com/en-us/windows-hardware/drivers/print/web-services-device-installation)
- Microsoft, [DnsServiceBrowse](https://learn.microsoft.com/en-us/windows/win32/api/windns/nf-windns-dnsservicebrowse)
- Microsoft, [DNS_SERVICE_BROWSE_REQUEST](https://learn.microsoft.com/en-us/windows/win32/api/windns/ns-windns-dns_service_browse_request)
- Microsoft, [DnsServiceResolve](https://learn.microsoft.com/en-us/windows/win32/api/windns/nf-windns-dnsserviceresolve)
- Microsoft, [DNS_SERVICE_INSTANCE](https://learn.microsoft.com/en-us/windows/win32/api/windns/ns-windns-dns_service_instance)
- Microsoft, [Enumerate devices](https://learn.microsoft.com/en-us/windows/apps/develop/devices-sensors/enumerate-devices)
- Microsoft, [DeviceWatcher](https://learn.microsoft.com/en-us/uwp/api/windows.devices.enumeration.devicewatcher)
- Microsoft, [Device information properties](https://learn.microsoft.com/en-us/windows/apps/develop/devices-sensors/device-information-properties)
- Microsoft, [Device pairing](https://learn.microsoft.com/en-us/windows/uwp/devices-sensors/pair-devices)
- Microsoft, [Device pairing result status](https://learn.microsoft.com/en-us/uwp/api/windows.devices.enumeration.devicepairingresultstatus)
- Microsoft, [DeviceCapabilitiesW](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-devicecapabilitiesw)
- Microsoft, [Print Schema](https://learn.microsoft.com/en-us/windows-hardware/drivers/print/print-schema)
- Apple, [Network framework](https://developer.apple.com/documentation/network)
- Apple, [NWBrowser](https://developer.apple.com/documentation/network/nwbrowser)
- Apple, [Bonjour service declarations](https://developer.apple.com/documentation/foundation/bonjour)
- Apple, [Understanding local network privacy (TN3179)](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy)
- Apple, [Local Network Usage Description](https://developer.apple.com/documentation/bundleresources/information-property-list/nslocalnetworkusagedescription)
- Apple, [Core Printing](https://developer.apple.com/documentation/applicationservices/core_printing)
- Apple, [PMServerCreatePrinterList](https://developer.apple.com/documentation/applicationservices/1459953-pmservercreateprinterlist)
- OpenPrinting, [CUPS](https://openprinting.github.io/cups/)
- OpenPrinting, [ippfind](https://openprinting.github.io/cups/doc/man-ippfind.html)
- OpenPrinting, [lpoptions](https://openprinting.github.io/cups/doc/man-lpoptions.html)
- OpenPrinting, [Using Network Printers](https://openprinting.github.io/cups/doc/network.html)
- OpenPrinting, [CUPS command-line printer administration and device backends](https://openprinting.github.io/cups/doc/admin.html)
- OpenPrinting, [ipp-usb — driverless IPP-over-USB support](https://openprinting.github.io/projects/03-ipp-usb)
- Printer Working Group, [IPP Everywhere](https://www.pwg.org/ipp/everywhere.html)
- Electron, [shell.openExternal and shell.openPath](https://www.electronjs.org/docs/latest/api/shell)
- Chromium, [macOS System Settings pane navigation](https://chromium.googlesource.com/chromium/src/+/HEAD/base/mac/mac_util.mm) — current reference for the Printers & Scanners settings identifier
- Microsoft, [Launch the default Windows app for a URI](https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-default-app)
- Apple Support, [Printers & Scanners settings](https://support.apple.com/guide/mac-help/prtct004/27/mac/27)
- GNOME, [Set up a local printer](https://help.gnome.org/gnome-help/printing-setup.html)
- KDE, [Print Manager command-line options](https://github.com/KDE/print-manager#building-running-and-testing)
- OpenPrinting, [system-config-printer](https://github.com/OpenPrinting/system-config-printer)
