# Brightdesk Security Policy

**Repository:** Brightdesk-Printing  
**Purpose:** Supporting print integration and platform-specific output  
**Owner model:** Owner-controlled; repository access requires explicit approval for this repository and task.

## Supported versions

The Brightdesk 0.1.0 release is in preparation. Security fixes are assessed against the default `main` branch and exact affected commit. Platform-specific print integrations must record their supported operating-system and driver assumptions.

## Reporting a vulnerability

Do not publish vulnerability details, exploit steps, credentials, private data or unreleased security information in public issues, pull requests, discussions or commits.

- **Public repositories:** Use GitHub's **Security → Report a vulnerability** option only when it is visible and enabled. A `SECURITY.md` file alone does not enable private vulnerability reporting.
- **If private reporting is unavailable:** Request a private reporting route without technical details, exploit code, secrets or sensitive material.
- **Private repositories:** Use an owner-approved private channel. Do not copy private source, print jobs, documents or system logs to an unapproved external service.

No bug bounty or fixed response-time commitment is offered. Use synthetic files and never attach customer documents, personal information, tokens, signing keys or recovery codes.

## Scope and print-data safety

This policy covers print rendering, document conversion, temporary files, spooler integration, printer discovery, platform APIs, dependencies and packaging.

- Keep customer documents and print content on the customer's device.
- Do not upload print jobs, document text, filenames or personal data to external services.
- Validate file paths, output formats, embedded resources and temporary-file handling.
- Use the operating system's native permission boundaries; do not silently elevate privileges.
- Do not introduce telemetry, advertising, cloud sync or remote AI processing.

## Response and handling

- Treat reports as confidential and share details only with people explicitly approved by the project owner.
- Preserve only the minimum non-sensitive evidence needed to reproduce the issue.
- Revoke or rotate exposed credentials; removing them from a later commit is not sufficient.
- Record the affected platform, file/output path, fix commit and verification.
- Coordinate public disclosure only after the issue and fix have been assessed.

## Repository access

A report, issue, pull request, fork or contribution does not grant repository access. CODEOWNERS requests review but does not enforce it unless a matching branch rule requires code-owner approval.

## Release security

Do not claim a print workflow is verified until it has been tested with the supported platform integration and synthetic documents. Keep signing keys, certificates and release credentials outside Git.
