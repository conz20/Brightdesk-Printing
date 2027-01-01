<p align="center">
  <img src="assets/brand/brightdesk-mark.svg" width="96" height="96" alt="Brightdesk logo: four panels on a deep ink tile">
</p>

# Brightdesk Printing

The logo above is the shared Brightdesk mark approved by the owner on 21 December 2026, the same file used across the Brightdesk projects. Printing is shared engineering infrastructure rather than a customer product, so it uses the Brightdesk mark instead of an icon of its own.

> **Portfolio contract:** This repository follows the [Brightdesk Portfolio Charter](https://github.com/conz20/Brightdesk-suite/blob/main/docs/architecture/BRIGHTDESK_PORTFOLIO_CHARTER.md) alongside its repository-specific requirements.


Shared, local-first printing infrastructure for Brightdesk Suite and its ten products.

## Purpose

Brightdesk Printing gives Pages, Sheets, Decks, Notes, Database, Forms, Lists, Planner, To Do and Workspace one consistent printing contract.

Brightdesk must aim for the widest practical printer compatibility without requiring a Brightdesk-specific printer driver, printer package, cloud service or vendor utility merely to detect a printer. It uses the printer discovery and printing facilities provided by the host operating system.

Brightdesk does not write a separate driver for every printer model. A legacy printer may still require a compatible driver supplied by the operating system or its manufacturer before it can print. Brightdesk must never describe a detected device as ready to print until the host operating system exposes a usable print queue.

## Cross-repository workflow boundary

Products own local document preparation, import/export processing and user-visible operation checkpoints. Brightdesk Printing receives the prepared print request and owns operating-system printer discovery and submission. Keep print states distinct: submission accepted is not proof that a physical page was printed. See the Suite's [local media/background-work architecture](https://github.com/conz20/Brightdesk-suite/blob/main/docs/architecture/LOCAL_MEDIA_AND_BACKGROUND_WORK.md) and [repository hand-off map](https://github.com/conz20/Brightdesk-suite/blob/main/docs/architecture/REPOSITORY_HANDOFF_MAP.md).

## Printer detection and connection

Printer discovery and printing are separate steps:

1. **Enumerate configured printers.** List the printer queues and connections the operating system already exposes to the current user.
2. **Use supported operating-system discovery.** Where the platform provides a supported way to discover nearby USB, network, wireless or shared printers, use that platform facility. Do not depend on a Brightdesk driver being installed.
3. **Offer native setup when needed.** If no usable printer is listed, give the user a clear action to open the operating system's own printer setup or discovery screen. Let the user choose and approve any setup or driver installation.
4. **Refresh and check again.** When the user returns from system setup, refresh the list and report what the operating system now exposes.
5. **Explain failure plainly.** If the operating system still cannot find or use the printer, say so and provide practical next steps. Never pretend that an unsupported device is connected.

### Detection is not the same as printing

Brightdesk must distinguish these states:

- **Found:** the operating system's discovery facility reported a printer or print device.
- **Available:** the operating system exposes a configured printer queue that Brightdesk can offer to the user.
- **Submission accepted:** the operating system accepted the print request.
- **Physically printed:** not confirmed by the initial Brightdesk API. An accepted submission is not proof that paper came out or that the device completed the job.

A device can be found but still need a queue, permission, compatible driver or supported print protocol before it can print.

### Platform detection and Microsoft-style fallback

- **Windows:** enumerate printers and connections through the Windows printing subsystem. The Win32 `EnumPrinters` API is the native enumeration reference; use the appropriate local, connection, shared or network scopes supported by the user's environment. If no usable queue is available, offer the native Windows **Settings → Bluetooth & devices → Printers & scanners → Add device** flow. Where automatic discovery does not find the printer, direct the user to Windows' **Add manually** path. Do not silently create queues or install drivers.
- **macOS:** use the macOS Core Printing facilities to list printers available to the local print server. If the printer is missing, offer **System Settings → Printers & Scanners → Add Printer**. AirPrint and supported IPP printers can often be added without a separate printer driver; older or vendor-specific models may need manufacturer software.
- **Linux:** use the system print service, commonly CUPS. CUPS provides printer and destination discovery, including network discovery through supported backends such as DNS-SD/Bonjour and IPP. If no usable queue is available, direct the user to the desktop's printer settings or the system's CUPS administration path.

The Windows route is the model for the user experience: enumerate what is already available, offer the platform's own discovery/setup when something is missing, refresh, and explain what remains unavailable. Brightdesk should follow the equivalent native workflow on macOS and Linux rather than inventing a separate driver installer.

### What to tell the user when no printer is found

Use a clear message such as:

> Brightdesk couldn't find a printer that this computer can currently use. Check that the printer is powered on and connected by USB or to the same network. You can open your computer's printer settings to search for or add it, then return here and refresh the list. Some older printers need an operating-system or manufacturer driver. Brightdesk does not install printer drivers automatically.

Do not say that no printer exists. The truthful statement is that the available operating-system discovery methods did not find a printer Brightdesk can currently use.

## Current implementation and remaining work

The adapter uses Electron's `webContents.getPrintersAsync()` to read configured system queues (Electron 45 no longer reports the default printer or a printer's status, so `src/printer-states.mjs` asks the operating system), validates print requests and submits through the visible operating-system print dialog. It also exposes a separate `discoverNetworkPrinters()` operation:

- **macOS:** Apple Network framework Bonjour helper for advertised IPP/IPPS and legacy LPD network printers. Build it with `npm run build:macos-discovery` and bundle the generated helper with each macOS product. The product app's Info.plist must declare `_ipp._tcp`, `_ipps._tcp`, `_printer._tcp` and `NSLocalNetworkUsageDescription`.
- **Linux:** CUPS `ippfind` for advertised IPP/IPPS and legacy LPD printers. If `ippfind` is missing, Brightdesk still lists configured system queues and offers the native printer settings route; it does not ask users to rebuild Brightdesk. Modern USB printers that support IPP-over-USB can also be exposed locally by the Linux distribution's `ipp-usb` service. Older USB/vendor-specific devices depend on the distribution's CUPS/udev support and compatible system drivers. Brightdesk does not install these packages.
- **Windows:** the native helper uses WinDNS for IPP/IPPS/LPD discovery and the Windows `DeviceWatcher` API for present WSD printer endpoints. It identifies WSD printers using Windows' printer category, exposes whether Windows allows pairing, and only pairs a freshly re-discovered WSD printer after the user selects it. Build with `npm run build:windows-discovery` on Windows with the Visual Studio C++ Build Tools and Windows SDK. The native helper needs a platform build and smoke test before Windows native support is claimed. Physical-printer checks are optional extended compatibility evidence, not a software or CI acceptance requirement.

Discovery results are marked as found but not available for printing (`canPrint: false`) until the user adds the printer through the operating system and Brightdesk can see its configured queue.

### Printer capability reporting

For an already installed printer, the shared adapter exposes `getPrinterCapabilities(systemName)`. It reports only safe, normalized fields that the operating system or print system actually returns: colour support, duplex support and known binding modes, paper sizes, resolutions and maximum copies. Each report includes its source and a completeness status.

A value of `null` means **unknown** — it does not mean supported or unsupported. Windows uses the installed driver's `DeviceCapabilitiesW` results. macOS and Linux query the selected CUPS queue with `lpoptions -p <queue> -l` and normalize the supported options. These are a basic common set, not the complete Windows PrintCapabilities XML or every possible IPP/vendor feature.

Capability inspection is read-only. It does not add queues, change defaults, alter printer settings or submit print jobs. Raw platform-specific printer options are never passed to products or renderers.

The adapter exposes `openPrinterSettings()` as an explicit, user-invoked setup action:
- **Windows:** opens Settings → Printers & scanners using the documented `ms-settings:printers` URI.
- **macOS:** opens System Settings → Printers & Scanners.
- **Linux:** tries the current desktop's native printer manager (KDE, GNOME or Deepin), then known CUPS printer setup tools. If none is installed, it returns an actionable setup-unavailable error.

Opening settings does not mean a printer was added. The product must wait for the user to return, then refresh `listPrinters()`.

**Compatibility boundaries:** broader USB and vendor-specific discovery depend on operating-system and distribution support; deeper capability reporting varies by driver and print system. Platform-native helper builds and smoke tests must be verified on their own operating systems before native support is claimed. Physical-printer spot checks are optional extended compatibility evidence and do not block normal software acceptance. The shared capability report is a safe common subset, not a promise that every printer or driver exposes every setting.

## Package interface

The package root is exported through `index.mjs` and includes TypeScript declarations in `index.d.ts`. Products should import only from `@brightdesk/printing`; internal files under `src/` are not the public interface. The declarations cover the shared adapter, print requests, discovery results, capability reports and error codes without requiring Electron type imports in product code.

## Development

Requirements: Node.js **26.14.0 LTS** for the shared adapter and tests; Swift **6.4.3** for the macOS Bonjour helper; PowerShell **7.7.0** and Visual Studio C++ Build Tools/Windows SDK for the Windows helper. The exact native toolchain selectors are `.swift-version` and `.powershell-version`.

Run the test suite:

```sh
npm test
```

Run the hardware-free virtual printer acceptance tests:

```sh
npm run test:virtual-printer
```

These tests exercise configured-queue listing, capability reporting, print submission and failure handling with an in-memory virtual queue. They do not require or claim access to physical printer hardware. See [hardware-free printer testing](docs/virtual-printer-testing.md) for the exact coverage and limits.

For a Windows product build, compile the combined WinDNS and WSD printer discovery helper on Windows with the Visual Studio C++ Build Tools and Windows SDK. The build script locates and initializes the selected x64 toolchain:

```sh
npm run build:windows-discovery
```

For a macOS product build, compile the native Bonjour helper:

```sh
npm run build:macos-discovery
```

The macOS build step requires the Xcode Swift compiler; bundle the generated helper and include the Bonjour/local-network declarations in the product app's Info.plist. The Windows build step requires the Visual Studio C++ Build Tools and Windows SDK. It links to the Windows DNS API and Windows Runtime libraries already supplied by Windows. Bundle the generated helper with the Windows product. The WSD discovery and pairing APIs are available from Windows 10 onward, including Windows 11. Run each native helper build and smoke test on its supported operating system before claiming platform-native support. Physical-printer checks remain optional. The package uses Node.js built-ins and has no runtime npm dependencies.

## The shared Print page

All ten products use one Print page from this repository, with their own colours and content. It is copied into each product with `scripts/sync-to-product.mjs`, and each product tests that its copy is unchanged. See [the shared Print page](docs/print-page.md) for how it works, what was checked and what was not. Save as PDF writes a new file and renames it over the old one only once it is complete, so a save stopped part way keeps the last saved PDF (`desktop/safe-save.js`). Help with printing, next to the Print button, explains the page in 51 languages besides English and works offline.

## Repository boundaries

- No printer driver binaries are bundled.
- No network service, cloud relay, telemetry, analytics, or remote document upload is included.
- Document content remains in the local Brightdesk application and is passed to the local desktop print path.
- Discovery uses supported operating-system facilities; Brightdesk must not perform broad, arbitrary network-port scanning or probe unrelated devices.
- Any printer setup or driver installation remains visible to and under the control of the user and operating system.
- Platform-specific capabilities must be detected and reported honestly; unsupported features must not be silently simulated.

See [architecture](docs/architecture.md), [compatibility](docs/compatibility.md), [platform discovery research](docs/platform-discovery.md), [product integration](docs/product-integration.md), and [security](docs/security.md).

## Platform references

- [Microsoft: EnumPrinters](https://learn.microsoft.com/en-us/windows/win32/printdocs/enumprinters)
- [Microsoft: DeviceCapabilitiesW](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-devicecapabilitiesw)
- [CUPS: lpoptions](https://openprinting.github.io/cups/doc/man-lpoptions.html)
- [Electron: webContents.getPrintersAsync](https://www.electronjs.org/docs/latest/api/web-contents/#contentsgetprintersasync)
- [Microsoft: Add or install a printer in Windows](https://support.microsoft.com/en-us/windows/hardware/printer/add-or-install-a-printer-in-windows)
- [Microsoft: Enumerate devices](https://learn.microsoft.com/en-us/windows/apps/develop/devices-sensors/enumerate-devices)
- [Microsoft: Pair devices](https://learn.microsoft.com/en-us/windows/apps/develop/devices-sensors/pair-devices)
- [Microsoft: WSD service class IDs](https://learn.microsoft.com/en-us/windows/uwp/devices-sensors/aep-service-class-ids)
- [Microsoft: Launch the default Windows app for a URI](https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-default-app) — includes `ms-settings:`
- [Apple: Add and manage printers on Mac](https://support.apple.com/guide/mac-help/add-and-manage-printers-mh14004/mac)
- [Apple: Printers & Scanners settings](https://support.apple.com/guide/mac-help/prtct004/27/mac/27)
- [Electron: shell.openExternal](https://www.electronjs.org/docs/latest/api/shell)
- [CUPS: Command-line printer administration](https://openprinting.github.io/cups/doc/admin.html)
- [CUPS: lpstat](https://openprinting.github.io/cups/doc/man-lpstat.html)
- [CUPS: ippfind](https://openprinting.github.io/cups/doc/man-ippfind.html)
- [CUPS: Using network printers](https://openprinting.github.io/cups/doc/network.html)
- [OpenPrinting: ipp-usb](https://openprinting.github.io/projects/03-ipp-usb)
- [OpenPrinting: system-config-printer](https://github.com/OpenPrinting/system-config-printer)
- [GNOME: Set up a local printer](https://help.gnome.org/gnome-help/printing-setup.html)
- [KDE: Print Manager](https://github.com/KDE/print-manager)

## CI and platform validation

Routine quality checks run on a **GitHub-hosted Ubuntu runner** with Node.js **26.15.1 LTS**. The workflow runs the shared adapter and contract test suite and does not require a personal Apple Silicon Mac, a privately managed runner, or paid macOS compute.

A separate workflow, **Printing on Windows, macOS and Linux**, prints with the shared Print page through the real print system of each GitHub-hosted computer and reads the paper that comes out. It runs when a pull request changes the shared printing code, or when it is started by hand. It uses a printer queue that writes to a file, so it does not show that a physical printer works. A second workflow, **Printing from the installed products**, installs the newest finished installer of each product on Windows and macOS and prints from it. See [the check on every system](docs/platform-print-check.md).

The macOS Bonjour helper and Windows WinDNS/WSD helper are platform-specific native components. Their source and build instructions are kept in this repository, but the routine Ubuntu workflow does not compile either native helper. Do not treat the adapter test pass as proof of native helper builds, printer discovery, pairing, packaging, or physical-printer compatibility. Where separately approved, the Brightdesk-Assets validation workflow runs native checks on the exact revision using GitHub-hosted platform runners. The private Printing workflow itself does not trigger or prove those platform checks.

The old repository-specific Mac runner registration procedure is no longer part of the supported CI path. No local runner needs to be installed or left running for routine Brightdesk Printing validation.

## Project #4 activity notifications

This repository's GitHub Actions workflow can send a minimal activity notification to the Brightdesk Project #4 monitor in `Brightdesk-Assets`. It covers approved repository activity events, including issues, pull requests, reviews, checks, releases and completed workflows. The sender runs on GitHub-hosted runners with read-only `GITHUB_TOKEN` permissions and uses the separate `BRIGHTDESK_PROJECT4_DISPATCH_TOKEN` secret only to notify `Brightdesk-Assets`. Payloads contain the approved repository name and activity category, not issue or pull-request text, commit messages, file paths, check output, artifacts or customer content.

This is maintainer-only automation, not a customer-facing feature or runtime dependency. Delivery remains inactive until the owner configures the dispatch secret and verifies an end-to-end event.
