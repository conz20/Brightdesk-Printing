# Security and privacy

## Data handling

- Print content remains local to the Brightdesk desktop product and the operating system's print subsystem.
- This package does not upload, synchronize, index, or persist document content.
- This package does not send telemetry, analytics, advertisements or crash reports.
- This package does not discover devices by scanning networks or opening direct printer connections.

## User control

- The initial API always requests a visible system print dialog (`silent: false`).
- The user chooses the printer and confirms settings through the operating system.
- No hidden or automatic print operation is exposed by this initial contract.

## Trust boundary

- Call the adapter only from the trusted desktop main process.
- Do not expose raw Electron `webContents` or arbitrary print options to an untrusted renderer.
- Validate renderer-provided settings at the IPC boundary and in this package.
- Avoid logging document contents, print payloads or private printer configuration.

## Dependency boundary

The package has no runtime npm dependencies and does not bundle printer drivers, vendor utilities, cloud services, or third-party print relays.
