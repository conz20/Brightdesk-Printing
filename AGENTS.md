# Brightdesk Printing contributor instructions

## Repository purpose

Brightdesk Printing is shared, local-first printing infrastructure for Brightdesk Office Suite and the ten approved customer products. It is an engineering capability, not a separate customer product.

The exact customer product list is Pages, Sheets, Decks, Notes, Database, Forms, Lists, Planner, To Do and Workspace. Brightdesk Office Suite is their shared desktop experience, not an eleventh product. Brightdesk-AI is private engineering tooling. Do not add Outlook, OneDrive, Teams or other unapproved products.

## Toolchains

Brightdesk-wide stable baselines checked against official upstream releases on 7 December 2026:

- Node.js **26.14.0 LTS**
- Rust **1.100.1 stable**
- Electron **45.6.1 stable**
- electron-builder **26.18.1**
- Swift **6.4.3 stable**
- PowerShell **7.7.0 stable**

Use only the tools this repository actually needs. Printing uses Node.js for the shared adapter, tests and helper orchestration, plus the platform-native toolchains required to build each helper: Swift/Xcode on macOS and Visual Studio C++ Build Tools/Windows SDK on Windows. It does not use Rust or electron-builder. Do not add unrelated tools solely to match the wider portfolio.

Keep `.node-version`, `package.json`, `.swift-version`, `.powershell-version`, tests and the quality workflow aligned to Node.js 26.15.1, Swift 6.4.3 and PowerShell 7.7.0. Before future updates, verify the latest official stable upstream release. Use stable versions only; exclude Alpha, Beta, Release Candidate, Nightly and other prereleases. Update affected selectors, metadata, tests, build scripts, CI and documentation together. Do not downgrade or introduce compatibility workarounds that contradict the approved baseline.

## Printing architecture

- Use the host operating system's printer queues, APIs and driver support. Do not install Brightdesk printer drivers or vendor packages.
- Keep printer discovery separate from print readiness. A discovered device is not a usable printer until the OS exposes a valid queue and the platform reports it as usable.
- Present the operating system's native setup flow when user action or a driver is required. Never silently create queues, install drivers, pair devices or elevate privileges.
- Keep each native helper platform-specific, narrowly scoped and independently validated. A macOS build does not prove Windows or Linux acceptance.
- Preserve the package API and declarations when changing native behaviour. Add focused synthetic tests for new cases.

## Privacy and local data

- Keep customer documents, filenames, print content and spool data on the customer's device.
- Never upload print jobs or customer content to Brightdesk-Services, third-party providers or remote processing services.
- Do not introduce telemetry, analytics, advertising, crash reporting, cloud sync, customer accounts, sign-in, subscriptions or activation/licence servers.
- Use synthetic files and printer fixtures in tests. Do not commit real print jobs, personal information, device secrets, access tokens or private system logs.
- Temporary files must be created with restrictive permissions, in a controlled temporary directory, and removed on success and failure. Avoid predictable names and unsafe path reuse.

## Customer and service boundaries

Brightdesk is free forever. Customer products remain desktop-only for Windows, macOS and Linux and must remain useful offline. Permitted customer-facing internet activity is limited to official Brightdesk product updates and Brightdesk-controlled language-resource discovery, download and update.

Brightdesk-Services is optional, owner-operated experimental infrastructure and is not a printing dependency. Printing must continue to discover local queues and print through the host operating system without any Brightdesk-Services connection.

## Brand and third-party boundaries

Use original Brightdesk code, product names, artwork and documentation. Microsoft may be used as a capability/workflow reference, not as a source of copied code, logos or proprietary assets. Adobe is a capability reference only: never install, bundle, depend on or integrate with Adobe applications or services.

Preserve licence notices and third-party attributions. Do not assume free-to-download code or assets may be redistributed.

## Development and verification

- Start from current `main` and make changes on a dedicated feature branch.
- Read the README and the relevant architecture, compatibility, platform-discovery and security documentation before editing.
- Keep changes focused. Inspect consumers of a shared API before changing it.
- Add regression coverage for behavioural changes and for security-sensitive path, permission, process and temporary-file handling.
- Run the full relevant test suite on the exact Node.js baseline and record the exact commit and workflow evidence.
- Run native builds only on their supported operating systems/toolchains. Never call a skipped platform job a pass.
- Routine quality checks must use GitHub-hosted Ubuntu only. Do not introduce a personal/self-hosted runner or a third-party runner service.
- Native macOS and Windows checks must use the owner-approved Brightdesk-Assets hosted validation workflow on the exact commit. The routine private workflow does not build native helpers.
- `platform-print-check.yml` and `installed-print-check.yml` are the exceptions: on 1 January 2027 the owner approved printing checks of the shared Print page and of the installed products on GitHub-hosted Windows and macOS runners in this repository. They do not build the native helpers.
- The Windows native workflow is limited to its explicitly approved historical commit. A different commit requires separate owner approval before any hosted Windows run.
- Do not modify runner billing, Actions spending limits, repository visibility, secrets, branch protection or access permissions.
- Keep README, API declarations, tests and documentation aligned with current behaviour.
- Do not publish releases, alter product installer workflows or claim product integration/native parity without exact evidence and owner approval.

## Security

Treat printer advertisements, service names, IPP responses, queue metadata, filenames and native-helper output as untrusted input. Validate sizes, encodings, formats and paths. Use bounded subprocess execution without a shell, check exit status, parse only expected output, and fail safely without exposing document contents or credentials.


## Mandatory Brightdesk portfolio isolation

This repository belongs only to the Brightdesk portfolio. The complete cross-repository allowlist is this exact set of 29 repositories owned by `conz20`:

- `conz20/Brightdesk-suite`
- `conz20/Brightdesk-Pages`
- `conz20/Brightdesk-Sheets`
- `conz20/Brightdesk-Decks`
- `conz20/Brightdesk-Notes`
- `conz20/Brightdesk-Database`
- `conz20/Brightdesk-Forms`
- `conz20/Brightdesk-AI`
- `conz20/Brightdesk-Lists`
- `conz20/Brightdesk-Planner`
- `conz20/Brightdesk-To-Do`
- `conz20/Brightdesk-Workspace`
- `conz20/Brightdesk-Fonts`
- `conz20/Brightdesk-Localization`
- `conz20/Brightdesk-Engine`
- `conz20/Brightdesk-Design-System`
- `conz20/Brightdesk-Common-Libs`
- `conz20/Brightdesk-Common-Actions`
- `conz20/Brightdesk-Developer-Tools`
- `conz20/Brightdesk-Extensions`
- `conz20/Brightdesk-Wiki`
- `conz20/Brightdesk-Release-Tools`
- `conz20/Brightdesk-Services`
- `conz20/Brightdesk-Type-Preview`
- `conz20/Brightdesk-Assets`
- `conz20/Brightdesk-Printing`
- `conz20/Brightdesk-Voice`
- `conz20/Brightdesk-Archives`
- `conz20/Brightdesk-Resource-Delivery`

Rules for every contributor, AI agent, workflow, scheduled job, event forwarder, audit, backup, restore, scan, report and Project #4 operation:

1. Treat the list above as a strict allowlist, not a naming convention. A `Brightdesk-` prefix, search result, installed-app entry or repository-owner match is not sufficient.
2. Validate the exact owner and full repository name against the allowlist before reading repository contents or processing issues, pull requests, branches, commits, workflow runs or metadata.
3. Never clone, fetch, inspect, back up, restore, scan, build, report on, dispatch events for, or track a repository outside this allowlist.
4. Project #4 may contain and reconcile work only from these 29 repositories. Never create a Project #4 card from an unapproved source or an unverified source marker.
5. Scope GitHub App tokens, checkouts, API calls and automation fan-out to the exact allowed repositories. Do not use owner-wide or prefix-based fallbacks.
6. If an inventory is incomplete or a source cannot be matched exactly, fail closed and make no board changes. Do not silently widen the scope.
7. Adding a repository to the allowlist requires a separate, explicit owner instruction and coordinated updates to the monitor, event receiver, token scopes, tests and repository instructions.

No unrelated repository or project is part of Brightdesk. Keep all Brightdesk work, automation, credentials, tracking, documentation and artifacts inside the allowlist above. Read this rule together with `.github/skills/brightdesk-portfolio-boundaries/SKILL.md` where that skill exists.
