# Hardware-free printer testing

Brightdesk Printing includes a deterministic virtual printer fixture for repeatable acceptance tests. It lets the shared adapter be exercised without a physical printer, a Bonjour service, a vendor driver, or changes to the host's printer settings.

## Run the focused test

Use the repository's required Node.js version (24.22.2), then run:

```sh
npm run test:virtual-printer
```

The fixture runs in memory. It exposes one configured queue named `Brightdesk_Virtual_Printer`, supplies representative colour, duplex, paper-size and resolution capabilities, and records submitted print options.

The acceptance test verifies that Brightdesk can:

1. List a configured system queue.
2. Read and normalize safe printer capabilities.
3. Submit a job to the selected queue using the visible system print dialog.
4. Refuse to submit if the selected queue disappears.
5. Report an operating-system spooler rejection without claiming that a page physically printed.

## What this proves

These tests verify the shared adapter contract and its handling of queue/capability/submission outcomes. They are deterministic and can run in CI without a printer being present.

## What this does not prove

The virtual queue is a test fixture, not a real CUPS queue, Windows spooler, macOS print server, USB device, Bonjour publisher or physical printer. It does not prove that a particular driver, network, cable, printer model or operating-system UI works. Platform-native helper builds, OS API contract tests and simulated integration checks are verified separately.

## Physical hardware is optional

No contributor, maintainer or product owner is required to own, borrow, visit or obtain access to a physical printer. Do not ask a contributor's family, household or contacts to supply printer access as a condition of completing this work.

Physical-printer spot checks are optional extended compatibility evidence. They are not required for the virtual-printer test, CI acceptance, source review or normal software release gate. When no device is available, record **Not physically verified**. Keep that limitation visible, but do not block software progress because a contributor has no printer.

Automated tests must continue to distinguish a simulated queue from an actual OS queue, and an OS-accepted submission from a page physically printed. Never claim a physical print or validate a specific printer model based only on a virtual fixture.

A successful simulated submission means only that the adapter handled the simulated operating-system acceptance callback correctly. It is never reported as a physical print. A virtual queue or simulated callback is not evidence that a physical page printed.
