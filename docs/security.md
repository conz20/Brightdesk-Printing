# Security and privacy

## Data handling

- Print content remains local to the Brightdesk desktop product and the operating system's print subsystem.
- This package does not upload, synchronize, index or persist document content.
- This package does not send telemetry, analytics, advertisements or crash reports.
- Printer discovery uses supported operating-system facilities and resolves only advertised printer-service endpoints. Brightdesk does not perform broad network-port scans, probe unrelated devices or send print jobs during discovery.

## User control

- The initial API always requests a visible system print dialog (`silent: false`).
- The user chooses the printer and confirms settings through the operating system.
- If no usable printer is available, Brightdesk may offer a clearly labelled action to open the platform's native printer setup. The user must choose to open it.
- Brightdesk must not silently create printer queues, change system printer settings, download vendor software or install printer drivers.
- Any driver or printer setup that the operating system requires remains visible to the user and subject to the operating system's normal permission prompts.
- WSD pairing is only initiated after the user selects a WSD printer. The native helper rechecks that the opaque identifier still belongs to a present WSD printer endpoint before calling Windows basic pairing. Windows controls any required consent dialog. Discovery is restricted to present association endpoints categorised by Windows as printers; scanners and offline cached WSD endpoints are not shown as available discoveries.
- No hidden or automatic print operation is exposed by the initial contract.

## Trust boundary

- Call the adapter only from the trusted desktop main process.
- Do not expose raw Electron `webContents` or arbitrary print options to an untrusted renderer.
- Validate renderer-provided settings at the IPC boundary and in this package.
- Treat printer names, descriptions, status strings and network discovery results as untrusted external data; validate and safely render them. Discovered LPD services are legacy, non-printable suggestions only; Brightdesk must not create an LPD queue or submit a job directly to a discovered service.
- Avoid logging document contents, print payloads or private printer configuration.

## Dependency boundary

The package has no runtime npm dependencies and does not bundle printer drivers, vendor utilities, cloud services or third-party print relays.
