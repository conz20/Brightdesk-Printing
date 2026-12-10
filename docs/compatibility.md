# Platform and printer compatibility

## Compatibility goal

Brightdesk aims to detect and use the widest practical range of printers exposed through the host operating system. Users must not need a Brightdesk-specific printer driver or printer package.

This does not mean every printer can work without a driver. A printer must expose a protocol supported by the operating system or have a compatible operating-system/manufacturer driver. Brightdesk must not promise universal compatibility.

## Platform discovery and fallback

| Platform | Discovery reference | Native fallback when no usable queue is found |
|---|---|---|
| Windows | Windows Print Spooler enumeration, including appropriate local and connected-printer scopes through `EnumPrinters` | Windows Settings → Bluetooth & devices → Printers & scanners → Add device; offer Add manually when automatic discovery fails |
| macOS | Core Printing printer list for the local print server | System Settings → Printers & Scanners → Add Printer |
| Linux | System print service, commonly CUPS; use supported destination and device discovery such as `lpstat -e` and CUPS backends | Desktop printer settings or the system's CUPS administration path |

These are platform integration references and target behaviour. They do not claim that the current Electron adapter already performs all of these discovery operations.

## Printer types

- **USB/local:** list configured queues exposed by the operating system. Modern IPP-over-USB devices can be discovered on Linux when the distribution supplies and runs `ipp-usb`; older USB-only devices depend on the distribution's CUPS/udev backend and any compatible system driver.
- **Network/wireless:** use the platform's supported printer discovery. The computer and printer may need to be on the same network or network segment.
- **Shared printers:** show queues and connections the current user is permitted to access.
- **Driverless printers:** use supported standards such as AirPrint and IPP/IPP Everywhere when the printer and operating system expose them.
- **Legacy/vendor-specific printers:** these may require an operating-system or manufacturer driver, utility, configuration profile or administrator permission.

## Required user experience

1. Show configured printers exposed by the operating system.
2. Where supported, use operating-system discovery to find additional nearby or network printers.
3. If no usable queue is available, offer a clearly labelled action to open the platform's native printer setup.
4. Do not install drivers, create printer queues or change system printer settings silently.
5. After the user completes setup, refresh the list and distinguish a found device from a usable print queue.
6. If discovery still fails, explain that the printer was not found through the available system facilities and give the user practical checks: power, cable, network, permissions, system setup and driver support.

## Detection states

- **Found:** reported by an operating-system discovery facility.
- **Available:** exposed as a configured queue that the desktop runtime can use.
- **Unavailable:** the operating system reports that the queue or device is not currently usable, or the discovery operation fails.
- **Unknown:** the platform does not provide enough information to establish the device's actual state.

Do not convert a missing status field into a positive readiness claim. A printer's presence in a list is not proof that it has paper, ink, toner, a working network connection or a functioning hardware path.

## Current implementation limits

The adapter calls Electron's `webContents.getPrintersAsync()` for configured queues and exposes a separate network discovery operation:

- macOS uses a bundled helper built with Apple's Network framework to find Bonjour-advertised IPP/IPPS and legacy LPD services. Product builds must compile and bundle the helper and declare `_ipp._tcp`, `_ipps._tcp`, `_printer._tcp` plus the local-network usage description in the app Info.plist. The helper records endpoint connection failures and ready connections without a resolved host as discovery errors when no usable services remain, rather than returning a misleading empty result.
- Linux uses CUPS `ippfind` for IPP/IPPS and legacy LPD DNS-SD discovery. If it is not installed, network discovery is unavailable but configured system queues remain available through Electron. Modern IPP-over-USB printers can use the distribution's `ipp-usb` service; legacy USB support remains the responsibility of the Linux distribution's CUPS/udev integration. The routine private quality workflow runs the Node.js adapter and contract suite on GitHub-hosted Ubuntu; it does not install or validate CUPS utilities. The owner-approved Brightdesk-Assets Ubuntu validation has also run the Printing Node.js suite on an earlier exact revision, but its recorded steps do not show CUPS utility installation or live queue integration. CUPS utility presence and actual system-queue integration therefore remain unverified until separately tested. Live network and physical-printer checks are not claimed.
- Windows uses WinDNS for IPP/IPPS/LPD DNS-SD services and the Windows `DeviceWatcher` API for present WSD endpoints categorised as printers. Pairing is a separate explicit operation and must be requested by the user; Windows handles any consent dialog and its WSDMON port monitor installs the queue. The product must refresh and verify the queue after pairing. Windows exposes the AEP `Printer` category and `IsPresent` property; Brightdesk uses those to exclude unrelated WSD devices and cached/offline endpoints. Build the combined helper with `npm run build:windows-discovery`; the owner-approved Brightdesk-Assets GitHub-hosted validation workflow runs this command on a Windows Server 2022 VM after `npm test` for an explicitly approved revision. The Windows native build is not considered verified for a new revision until that exact revision completes the hosted build and smoke test. Physical-printer validation is optional and must be recorded separately from software acceptance.

A discovered IPP/IPPS, LPD or IPP-over-USB service is not automatically a configured printer queue and remains unavailable for printing until the operating system exposes a usable queue. Legacy USB/vendor-only devices remain outside the confirmed support baseline. Physical hardware spot checks are optional evidence; the absence of a device does not block software acceptance. The shared capability API reports a basic, safe subset for installed queues; deeper platform-specific and vendor features remain incomplete. The adapter's native printer-settings hand-off is implemented but still requires platform UI verification. LPD is an older network printing protocol and may not provide transport security. Brightdesk only reports advertised LPD services as non-printable discovery results; users must configure any queue through the operating system. The current implementation does not promise universal detection.

## Printer capabilities

For installed queues, `getPrinterCapabilities(systemName)` returns only capabilities the operating system reports. Windows uses the installed driver's `DeviceCapabilitiesW` API; macOS and Linux use the selected CUPS queue's `lpoptions -p <queue> -l` output and safe queue metadata. A `null` field means unknown, not unsupported. The report does not expose raw driver options and does not prove that a printer is physically ready. Advanced Windows PrintCapabilities XML and vendor-specific finishing features remain outside the current shared baseline.

## Print completion

A successful submission callback means the desktop runtime reported that the operating system accepted the job. It is not a physical completion receipt.

## Platform references

- [Microsoft: EnumPrinters](https://learn.microsoft.com/en-us/windows/win32/printdocs/enumprinters)
- [Microsoft: DeviceCapabilitiesW](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-devicecapabilitiesw)
- [CUPS: lpoptions](https://openprinting.github.io/cups/doc/man-lpoptions.html)
- [Microsoft: Add or install a printer in Windows](https://support.microsoft.com/en-us/windows/hardware/printer/add-or-install-a-printer-in-windows)
- [Apple: Core Printing](https://developer.apple.com/documentation/applicationservices/core_printing)
- [Apple: Add and manage printers on Mac](https://support.apple.com/guide/mac-help/add-and-manage-printers-mh14004/mac)
- [CUPS: lpstat](https://openprinting.github.io/cups/doc/man-lpstat.html)
- [CUPS: Command-line printer administration](https://openprinting.github.io/cups/doc/admin.html)
- [CUPS: Using network printers](https://openprinting.github.io/cups/doc/network.html)
- [OpenPrinting: ipp-usb](https://openprinting.github.io/projects/03-ipp-usb)
