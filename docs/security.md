# Security and privacy

## Data handling

- Print content remains local to the Brightdesk desktop product and the operating system's print subsystem.
- This package does not upload, synchronize, index or persist document content.
- This package does not send telemetry, analytics, advertisements or crash reports.
- Printer discovery uses supported operating-system facilities and resolves only advertised printer-service endpoints. Brightdesk does not perform broad network-port scans, probe unrelated devices or send print jobs during discovery.
- Capability inspection reads only the currently selected installed queue. CUPS option queries use `lpoptions -l` (list-only); the Windows helper uses read-only driver capability queries. Neither path creates queues, changes defaults or alters printer settings.
- Only normalized printer summaries and the capability allowlist are returned. DNS-SD service URIs and network addresses stay inside the trusted main process; discovery returns a keyed, process-local HMAC service identifier and a safe display label; the random HMAC key never leaves the trusted process. Raw Electron printer options, private queue URIs and vendor-private metadata are not exposed to products or renderers.

## User control

- `print()` of the shared adapter always requests a visible system print dialog (`silent: false`). The shared Print page is itself the visible confirmation: it prints only after the person presses Print there.
- The finished paper is a PDF in a private temporary folder, opened in a sandboxed hidden window with its own session, and removed as soon as the printer has it.
- The user chooses the printer and confirms settings through the operating system.
- If no usable printer is available, Brightdesk may offer a clearly labelled action to open the platform's native printer setup. The user must choose to open it.
- Brightdesk must not silently create printer queues, change system printer settings, download vendor software or install printer drivers.
- Any driver or printer setup that the operating system requires remains visible to the user and subject to the operating system's normal permission prompts.
- WSD pairing is only initiated after the user selects a WSD printer. The `canPair` and `isPaired` discovery fields are snapshots, not authorisation decisions. The trusted main process maps a keyed, process-local selector to the underlying Windows device ID; it never returns the raw ID to the product. The mapping is bounded in memory and cleared when the process exits. The native helper rechecks that the selected device still belongs to a present WSD printer endpoint and reads the live pairing state before calling Windows basic pairing. Windows controls any required consent dialog. Discovery is restricted to present association endpoints categorised by Windows as printers; scanners and offline cached WSD endpoints are not shown as available discoveries.
- No hidden or automatic print operation is exposed by the initial contract.

## Trust boundary

- Call the adapter only from the trusted desktop main process.
- Do not expose raw Electron `webContents` or arbitrary print options to an untrusted renderer.
- Validate renderer-provided settings at the IPC boundary and in this package.
- Treat printer names, descriptions, status strings, capability display names and network discovery results as untrusted external data. Reject Unicode control (`Cc`), format (`Cf`), line-separator (`Zl`) and paragraph-separator (`Zp`) characters in WSD identities/display names and decoded DNS-SD hostnames; clean the same characters from installed-queue display text. Collapse whitespace and cap public printer display names and print-error text at 512 characters. The Windows native capability helper applies the adapter's 255-character queue-name limit after UTF-8 decoding, measured in Windows UTF-16 code units. Preserve the exact OS queue name only as an opaque key for print operations; display normalized `displayName` values instead. Apply the same cleaning and 512-character limit to capability display names and operating-system print failure messages before returning them to product code. Discovered LPD services are legacy, non-printable suggestions only; Brightdesk must not create an LPD queue or submit a job directly to a discovered service.
- Avoid logging document contents, print payloads or private printer configuration.
- Capability reports may reveal ordinary supported media or print features, but must not include queue URIs, network addresses, driver-private data or the raw platform options object.

## Dependency boundary

The package has no runtime npm dependencies and does not bundle printer drivers, vendor utilities, cloud services or third-party print relays.
