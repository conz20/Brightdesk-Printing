# Brightdesk Printing

Shared, local-first printing infrastructure for Brightdesk Suite and its ten products.

## Purpose

Brightdesk Printing gives Pages, Sheets, Decks, Notes, Database, Forms, Lists, Planner, To Do and Workspace one consistent printing contract.

Brightdesk must aim for the widest practical printer compatibility without requiring a Brightdesk-specific printer driver, printer package, cloud service or vendor utility merely to detect a printer. It uses the printer discovery and printing facilities provided by the host operating system.

Brightdesk does not write a separate driver for every printer model. A legacy printer may still require a compatible driver supplied by the operating system or its manufacturer before it can print. Brightdesk must never describe a detected device as ready to print until the host operating system exposes a usable print queue.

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

The adapter uses Electron's `webContents.getPrintersAsync()` to read configured system queues, validates print requests and submits through the visible operating-system print dialog. It also exposes a separate `discoverNetworkPrinters()` operation:

- **macOS:** Apple Network framework Bonjour helper for advertised IPP/IPPS and legacy LPD network printers. `npm run build:macos-discovery` compiles separate Apple Silicon (`arm64`) and Intel (`x86_64`) binaries, combines them with `xcrun lipo`, verifies both architectures, and smoke-tests the universal helper. The build requires Xcode Command Line Tools providing both `swiftc` and `xcrun`/`lipo`. Bundle the generated helper with each macOS product. The product app's Info.plist must declare `_ipp._tcp`, `_ipps._tcp`, `_printer._tcp` and `NSLocalNetworkUsageDescription`.
- **Linux:** CUPS `ippfind` for advertised IPP/IPPS and legacy LPD printers. If `ippfind` is missing, Brightdesk still lists configured system queues and offers the native printer settings route; it does not ask users to rebuild Brightdesk. Modern USB printers that support IPP-over-USB can also be exposed locally by the Linux distribution's `ipp-usb` service. Older USB/vendor-specific devices depend on the distribution's CUPS/udev support and compatible system drivers. Brightdesk does not install these packages.
- **Windows:** the native helper uses WinDNS for IPP/IPPS/LPD discovery and the Windows `DeviceWatcher` API for present WSD printer endpoints. It identifies WSD printers using Windows' printer category, exposes whether Windows allows pairing, and only pairs a freshly re-discovered WSD printer after the user selects it. The native helper is compiled and smoke-tested by the Windows CI workflow on a standard Windows Server 2022 image with Visual Studio C++ Build Tools and the Windows SDK preinstalled.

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

**Still outstanding:** broader USB and vendor-specific discovery; Windows native helper build and smoke test; macOS helper packaging and platform integration checks; Linux CUPS integration checks; and deeper platform-specific capability reporting. Physical-printer spot checks are optional extended compatibility evidence. When no device is available, record **Not physically verified**; this does not block software acceptance or the normal release gate. The basic shared capability report is implemented, but it is not a promise that every printer or driver exposes every setting.

## Package interface

The package root is exported through `index.mjs` and includes TypeScript declarations in `index.d.ts`. Products should import only from `@brightdesk/printing`; internal files under `src/` are not the public interface. The declarations cover the shared adapter, print requests, discovery results, capability reports and error codes without requiring Electron type imports in product code.

## Development

Requirements: Node.js **24.22.2**.

Run the test suite:

```sh
npm test
```

Run the hardware-free virtual printer acceptance tests:

```sh
npm run test:virtual-printer
```

These tests exercise configured-queue listing, capability reporting, print submission and failure handling with an in-memory virtual queue. They do not require or claim access to physical printer hardware. See [hardware-free printer testing](docs/virtual-printer-testing.md) for the exact coverage and limits.

For a Windows product build, compile the combined WinDNS and WSD printer discovery helper on Windows with Visual Studio C++ Build Tools and the Windows SDK:

```sh
npm run build:windows-discovery
```

For a macOS product build, compile the native Bonjour helper:

```sh
npm run build:macos-discovery
```

The macOS build step requires Xcode Command Line Tools (`swiftc` and `xcrun`/`lipo`) and produces a universal Apple Silicon/Intel helper; bundle it with the product and include the Bonjour/local-network declarations in the product app's Info.plist. The Windows build step requires the Visual Studio C++ Build Tools and Windows SDK. The script initializes the x64 compiler environment from the installed Visual Studio toolchain, including when invoked by automated CI. It links to the Windows DNS API and Windows Runtime libraries already supplied by Windows. Bundle the generated helper with the Windows product. The WSD discovery and pairing APIs are available from Windows 10 onward and are also supported by Windows 11; the native helper still needs a native Windows build and smoke test; its automated source-contract checks are part of the shared test suite. Physical-printer spot checks are optional extended compatibility evidence, not a requirement for normal software acceptance. The package uses Node.js built-ins and has no runtime npm dependencies.

## Linux CI verification

The Linux job uses CircleCI's Free-plan x86 Docker `small` resource class (5 credits per minute). It pins Node.js to `24.22.2`, installs Ubuntu's `cups-client` and `cups-ipp-utils` packages, and verifies that `lpoptions`, `lpstat` and `ippfind` are available. It then runs the complete hardware-free test suite on Linux.

This checks the real Linux runtime and CUPS command-line tools without requiring a physical printer, starting or reconfiguring a CUPS server, changing host printer settings, or performing a live network scan. Discovery results, error handling and virtual-printer flows remain covered by the automated test suite. A passing CI job is not proof of physical printer compatibility or live network discovery. The job is configured but is not marked passed until CircleCI has run it successfully.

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

## Local macOS CI runner

This private repository uses its dedicated Apple Silicon Mac runner to avoid relying on paid hosted runners.

The one-time setup script is:

`tools/runner-setup/macos/Start-Brightdesk-Printing-Mac-Runner.sh`

It verifies a pinned GitHub Actions runner archive, obtains a short-lived registration token through the GitHub CLI, registers the runner for this repository only, and starts it in the background. It requires an Apple Silicon Mac and an authenticated `gh` CLI session for `conz20`. Before requesting a new token, it checks the repository's registered runners and confirms the dedicated `brightdesk-printing-ci` label. It reuses only a matching local configuration; an existing remote registration without local configuration, or a mismatched local registration, stops setup safely. It never uses `--replace` or overwrites another runner.

## Windows CI verification

The native Windows printer helper is compiled and smoke-tested through CircleCI on a Windows Server 2022 virtual machine. This does not require access to a Windows PC. The pinned image includes Visual Studio 2022 Build Tools; the build script independently checks the compiler, Windows SDK headers and import libraries before compiling.

The CircleCI setup uses path filtering so documentation-only changes do not consume platform build credits. Relevant source and test changes run the applicable platform checks. Windows selects the exact Node.js version in `.node-version`, runs `npm test`, and compiles and smoke-tests `npm run build:windows-discovery`. Linux uses the exact `cimg/node:24.22.2` image, installs the system CUPS client and IPP utilities, verifies `ippfind`, `lpoptions` and `lpstat`, and runs the full `npm test` suite.

**Free-plan cost limit:** CircleCI's Free plan provides 30,000 credits per month and does not require a credit card. The standard `windows.medium` machine uses 40 credits per minute (up to 750 Windows VM minutes from the monthly allowance). The Linux job uses the x86 Docker `small` class at 5 credits per minute (up to 6,000 small-class minutes from the same monthly allowance before other usage). When the monthly credits reach zero, personal builds are blocked until the next monthly refill rather than billed as overage. Network and storage beyond the included Free-plan allowances also draw from the credit balance.

A one-time CircleCI account connection is required. Sign in to CircleCI with GitHub, install and authorise the CircleCI GitHub App for the private `Brightdesk-Printing` repository only, then set up the project using the checked-in `.circleci/config.yml`. For the first setup, choose branch `fix/windows-helper-smoke-message-2026-11-13`, where the configuration is committed. If CircleCI does not automatically start the first pipeline, start one for that branch from the CircleCI project page; the path filter will detect the existing code changes against `main` and run the applicable Linux and Windows checks. No Windows or Linux PC, local platform service, paid runner, larger machine or repository secret is needed.

## Repository boundaries
