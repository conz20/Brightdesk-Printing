# Brightdesk Printing

Shared, local-first printing infrastructure for Brightdesk Suite and its ten products.

## Purpose

Brightdesk Printing gives Pages, Sheets, Decks, Notes, Database, Forms, Lists, Planner, To Do and Workspace one consistent printing contract.

It does not attempt to replace operating-system printer drivers or maintain a Brightdesk driver for every printer model. It discovers printers through the desktop runtime and submits jobs through the operating system's configured printing stack.

## Supported platform strategy

- **Windows:** use the Windows printing stack and installed printer drivers through the desktop runtime.
- **macOS:** use the macOS printing stack and printers configured in the system.
- **Linux:** use the system printing service, commonly CUPS with IPP.
- **Network printers:** support depends on the operating system and printer exposing a compatible driver or printing protocol. IPP Everywhere is a compatibility target, not a guarantee that every printer works.

## Current implementation

The first adapter targets Brightdesk's Electron desktop runtime:

- Discover installed system printers.
- Return a small, stable printer description without exposing driver internals.
- Validate print requests before they reach Electron.
- Use a visible system print dialog by default. Silent printing is not exposed by this initial API.
- Report whether the operating system accepted the job submission. This is not proof that paper physically emerged from the printer.

## Development

Requirements: Node.js **24.22.2**.

Run the test suite:

```sh
npm test
```

The package uses Node.js built-ins and has no runtime npm dependencies.

## Repository boundaries

- No printer driver binaries are bundled.
- No network service, cloud relay, telemetry, analytics, or remote document upload is included.
- Document content remains in the local Brightdesk application and is passed to the local desktop print path.
- Platform-specific capabilities must be detected and reported honestly; unsupported features must not be silently simulated.

See [architecture](docs/architecture.md), [compatibility](docs/compatibility.md), [product integration](docs/product-integration.md), and [security](docs/security.md).

## Local macOS CI runner

This private repository uses its dedicated Apple Silicon Mac runner to avoid relying on paid hosted runners.

The one-time setup script is:

`tools/runner-setup/macos/Start-Brightdesk-Printing-Mac-Runner.sh`

It verifies a pinned GitHub Actions runner archive, obtains a short-lived registration token through the GitHub CLI, registers the runner for this repository only, and starts it in the background. It requires an Apple Silicon Mac and an authenticated `gh` CLI session for `conz20`.
