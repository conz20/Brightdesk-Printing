# Brightdesk Office-style Print workspace — ten-product audit

**Status:** Source and documentation audit completed 8 December 2026. This is an evidence-based design and integration plan, not a claim that the Print workspace or product integrations are implemented.

**Update, 22 December 2026:** the plan below is carried out. All ten products use [the shared Print page](print-page.md). This document is kept as the record of 8 December.

**Tracking:** [Brightdesk-Printing issue #9](https://github.com/conz20/Brightdesk-Printing/issues/9)  
**Shared adapter work:** [Brightdesk-Printing PR #6](https://github.com/conz20/Brightdesk-Printing/pull/6)  
**Product scope:** Pages, Sheets, Decks, Notes, Database, Forms, Lists, Planner, To Do and Workspace.

## 1. Decision

Build one consistent Brightdesk Print workspace, inspired by the familiar File > Print workflow used by modern office applications, with a product-owned preview provider for each of the ten products.

Brightdesk-Printing remains the shared local printing adapter. It must not become a document editor, document renderer, PDF converter or printer-driver project. Each product owns its document model and supplies a faithful print representation. The shared workspace owns common navigation, settings presentation, preview controls, printer selection, accessibility and error handling.

Use familiar workflow patterns, not copied Microsoft branding, icons, assets, exact layouts or proprietary wording. Keep the Brightdesk visual system, names, iconography and implementation original.

**Important distinction:** creating a PDF file is not the same as sending a job to an installed printer. The current product repositories expose PDF export, but the audited `main` branches do not yet expose the Brightdesk-Printing adapter to their renderer processes.

## 2. Audit method and limits

The audit inspected the default `main` branch of all ten product repositories on 8 December 2026. It reviewed repository trees, `package.json`, `src/main.js`, `src/preload.js`, `src/index.html`, `src/app.js`, and product-specific model, workspace and print documents where present.

This was a static source/documentation audit. The applications were not launched, a physical printer was not used, and no application runtime behaviour is claimed as tested by this document. A future implementation must add automated tests and launch-level verification.

## 3. Findings across all ten products

### 3.1 Shared integration gap

The following pattern was found across the ten repositories:

- The Electron main process owns a `BrowserWindow` and a context-isolated preload bridge.
- The preload bridge exposes file open/export, project save/load and `exportPdf()` operations.
- The `file:pdf` main-process handler uses Electron `webContents.printToPDF()` and writes a PDF file selected through a native save dialog.
- The audited package manifests do not declare `@brightdesk/printing` as a dependency.
- The audited main/preload bridges do not expose printer listing, network discovery, printer capabilities, native printer settings or print submission through the shared Brightdesk-Printing adapter.
- The product UI does not yet expose a complete shared File > Print workspace with a product-owned paginated preview.

Therefore the current evidence supports **PDF export exists**. It does not support a claim that the ten products already have integrated printer selection and physical print submission.

Relevant audited files:
- [Pages main process](https://github.com/conz20/Brightdesk-Pages/blob/main/src/main.js) and [Pages preload](https://github.com/conz20/Brightdesk-Pages/blob/main/src/preload.js)
- [Sheets main process](https://github.com/conz20/Brightdesk-Sheets/blob/main/src/main.js) and [Sheets preload](https://github.com/conz20/Brightdesk-Sheets/blob/main/src/preload.js)
- [Decks main process](https://github.com/conz20/Brightdesk-Decks/blob/main/src/main.js) and [Decks preload](https://github.com/conz20/Brightdesk-Decks/blob/main/src/preload.js)
- [Notes main process](https://github.com/conz20/Brightdesk-Notes/blob/main/src/main.js) and [Notes preload](https://github.com/conz20/Brightdesk-Notes/blob/main/src/preload.js)
- [Database main process](https://github.com/conz20/Brightdesk-Database/blob/main/src/main.js) and [Database preload](https://github.com/conz20/Brightdesk-Database/blob/main/src/preload.js)
- [Forms main process](https://github.com/conz20/Brightdesk-Forms/blob/main/src/main.js) and [Forms preload](https://github.com/conz20/Brightdesk-Forms/blob/main/src/preload.js)
- [Lists main process](https://github.com/conz20/Brightdesk-Lists/blob/main/src/main.js) and [Lists preload](https://github.com/conz20/Brightdesk-Lists/blob/main/src/preload.js)
- [Planner main process](https://github.com/conz20/Brightdesk-Planner/blob/main/src/main.js) and [Planner preload](https://github.com/conz20/Brightdesk-Planner/blob/main/src/preload.js)
- [To Do main process](https://github.com/conz20/Brightdesk-To-Do/blob/main/src/main.js) and [To Do preload](https://github.com/conz20/Brightdesk-To-Do/blob/main/src/preload.js)
- [Workspace main process](https://github.com/conz20/Brightdesk-Workspace/blob/main/src/main.js) and [Workspace preload](https://github.com/conz20/Brightdesk-Workspace/blob/main/src/preload.js)

### 3.2 Product-by-product preview audit

| Product | Current model or workspace evidence | Required print representation |
|---|---|---|
| **Pages** | A document editor with page-size, orientation and margin settings. The repository has a target print specification and page-layout/page-pagination modules. The current pagination helper groups supplied block heights and explicit page breaks; it is not yet a complete word-processor layout engine. | True page-by-page document preview. The same deterministic layout must drive the editor page view, preview, PDF and physical print. Preserve document page settings, headers/footers and supported markup only when actually rendered. |
| **Sheets** | A workbook/cell-grid model with cell formatting, worksheet/table structures and filter state. Existing generic page-layout code is not a worksheet print engine. | Worksheet preview with selected print range, active sheet or selected sheets; row/column scaling; page breaks; optional gridlines/headings; and repeated title rows/columns only when implemented. Do not use Pages' text-flow pagination for a grid. |
| **Decks** | The current presentation model is simpler than a full presentation editor. The existing DeckCraft parity audit describes a title/body slide model and no complete notes/master/handout model. | One slide per printed page, plus separately supported notes pages and handout layouts. Do not claim speaker notes, slide masters, multi-slide handouts or other layouts until the corresponding data model and renderer exist. |
| **Notes** | The README describes a quick-note editor with title and text, saved locally; notebook hierarchies and linked pages are not claimed as complete. | A clean page-flow preview for the current note, preserving line breaks and supported text. Multi-note printing should be a later explicit selection workflow, not an assumed notebook feature. |
| **Database** | Structured database with tables, fields and records; the current workspace has a selected table, search/sort and CSV export. | A readable table/report preview for the selected table, with deliberate column selection, fit-to-page/landscape behaviour, repeatable column headings and predictable row splitting. Never print editor controls or hidden fields. |
| **Forms** | Form model contains title, description, typed questions, required flags, options and collected responses. The UI has Questions, Preview and Responses areas. | Separate outputs: a blank respondent-ready form and a response report (summary or individual response). Exclude submit controls from the printable form; avoid exposing other respondents' data when printing one response. |
| **Lists** | List model contains columns, typed values and items; the UI supports search, filters, sort and custom columns. | Print the current list or explicitly selected items. Preserve the current sort/filter state, allow column selection and repeat headings across pages. Make the output title and active filters visible. |
| **Planner** | Plan model contains buckets and tasks with priority, progress, due date, description, assignee and labels; the UI filters by bucket/progress/priority. | Print a plan overview or selected bucket/task view, grouped by bucket with useful status, priority and due-date labels. A timeline/calendar print view is a later feature unless a real date-positioned planner view is implemented. |
| **To Do** | Task model includes title, notes, due date, priority, important/My Day and completion state. | Print the current task list or selected tasks, with clear completion marks and optional notes/due dates. Preserve the chosen filter and sort; do not imply a calendar view that does not exist. |
| **Workspace** | Workspace pages are block-based. Current block types are paragraph, heading, bullet, callout, divider and checklist. | Print one selected page as a flowing document, preserving block order and supported hierarchy. Checklists and callouts need print-safe treatments. Do not silently print every page in every workspace. |

Product-specific source references:
- [Pages print/output target specification](https://github.com/conz20/Brightdesk-Pages/blob/main/docs/PAGES_PRINT_AND_OUTPUT_SPEC.md)
- [Sheets workbook model](https://github.com/conz20/Brightdesk-Sheets/blob/main/src/workbook-model.js)
- [Decks parity audit](https://github.com/conz20/Brightdesk-Decks/blob/main/docs/DECKCRAFT_PARITY_AUDIT.md)
- [Notes README and current feature boundary](https://github.com/conz20/Brightdesk-Notes/blob/main/README.md)
- [Database service](https://github.com/conz20/Brightdesk-Database/blob/main/src/database-service.js)
- [Forms service](https://github.com/conz20/Brightdesk-Forms/blob/main/src/forms-service.js)
- [Lists service](https://github.com/conz20/Brightdesk-Lists/blob/main/src/lists-service.js)
- [Planner service](https://github.com/conz20/Brightdesk-Planner/blob/main/src/planner-service.js)
- [To Do service](https://github.com/conz20/Brightdesk-To-Do/blob/main/src/todo-service.js)
- [Workspace service](https://github.com/conz20/Brightdesk-Workspace/blob/main/src/workspace-service.js)

### 3.3 Existing print documentation that needs reconciliation

Brightdesk To Do and Brightdesk Workspace each contain `docs/PRINTING_INTEGRATION.md` stating that the canonical Brightdesk-Printing adapter is already integrated and that the preload exposes its printing API.

That statement did not match the audited `main`-branch source: the inspected package manifests do not declare the adapter, and the inspected main/preload files expose PDF export but no printer-list/capability/settings/submission IPC.

Treat those two documents as **unverified/stale integration claims** until source, packaged helper files and tests demonstrate the described IPC bridge. Correct the documentation when the actual integration PR is prepared. Do not copy an integration claim into other product READMEs as proof.

## 4. Proposed shared Brightdesk Print workspace

### 4.1 Entry and navigation

- Add a real **File > Print** command in each product, with the conventional platform shortcut (`Ctrl+P` on Windows/Linux and `Cmd+P` on macOS).
- Opening Print prepares the current document snapshot and preview; it must never submit a job.
- Provide an obvious Back/Return to document action. Preserve the user's editing selection and workspace state.
- Print and Export to PDF remain distinct commands. A PDF save dialog must not be presented as printer selection.

### 4.2 Workspace structure

Use a consistent two-region desktop layout:

**Settings region**
- Intended printer/queue and default-printer indication.
- Printer availability and a clear Refresh action.
- Add printer / Open system printer settings.
- Copies, page range, orientation, paper size and margins where supported.
- Colour and duplex only when confirmed by the selected printer/driver.
- Product-specific settings in a clearly separated section (for example, worksheet range or slide handout layout).
- A primary Print action and a Back/Cancel action.

**Preview region**
- The rendered output pages, not a screenshot of the editor chrome.
- Previous/next page, current page and total page count only when pagination is current.
- Fit-page/fit-width and zoom controls.
- Optional page thumbnails for long documents.
- Clear loading, stale-preview, unsupported-layout and render-error states.
- A visible warning whenever a page is not included in a trustworthy current preview.

The layout should be recognisably familiar to office-suite users while using Brightdesk components, spacing, typography, icons and original labels.

### 4.3 Preview snapshot contract

Each product remains responsible for producing an immutable, product-aware print snapshot from its current local document state. The shared workspace should not inspect product-specific storage schemas or attempt to render all products as generic HTML.

Minimum conceptual snapshot fields:

- `productId` and `documentKind`
- document title
- stable document/version identifier for stale-preview detection
- selected output scope (whole document, sheet, slide, form, table, list, plan, task view or workspace page)
- ordered print pages or a deterministic page-layout input
- page geometry and the effective print settings used to create the preview
- warnings describing unsupported content or incomplete rendering

A preview is current only when it matches the latest document version and selected print settings. If the document changes, invalidate or refresh the preview before printing. The same product renderer and layout rules must be used for preview, PDF output and physical print; never show a preview that differs silently from the submitted output.

This is a product/UI contract proposal, not a new public API commitment for Brightdesk-Printing. Final types and function names should be agreed after the first product prototype.

## 5. Shared adapter contract and capability truth

The shared adapter should be invoked from the trusted Electron main process through sender-authorized IPC and a narrow context-isolated preload API. Do not expose raw Electron `webContents`, arbitrary shell commands, native helper paths or raw printer-driver metadata to the renderer.

The active [Brightdesk-Printing PR #6](https://github.com/conz20/Brightdesk-Printing/pull/6) defines the current intended adapter surface:

- `listPrinters()`
- `discoverNetworkPrinters()`
- `pairNetworkPrinter()` for an explicitly selected Windows WSD discovery
- `getPrinterCapabilities(systemName)`
- `openPrinterSettings()`
- `print(request)`

The current request model supports a selected queue name, orientation, colour, duplex mode, copies, background printing, paper size, page ranges and margins. The capability report can return colour, duplex modes, paper sizes, resolutions and maximum copies. Unknown capability values remain unknown (`null`); they must not be shown as supported or unsupported without evidence.

Do not add visible controls for collate, pages-per-sheet, paper tray/source, reverse order, odd/even pages, print markup, comments, section-specific settings or cancellation until both the product output pipeline and the installed adapter/platform implementation can prove them. The detailed Pages target specification is a long-term reference, not proof that those capabilities are ready in all products.

### Native dialog boundary

For the initial release, keep the visible operating-system print dialog as the final native confirmation step. A Brightdesk-selected queue is the intended target, not a guaranteed final destination: the user may select a different queue in the OS dialog. Do not report a particular final destination unless the platform actually confirms it.

Printer setup and WSD pairing remain explicit user actions. Discovery does not make a device a configured print queue. Submission success means the OS accepted the request; it does not prove a physical page printed.

### Platform-specific checks

- **Windows:** verify printer queue refresh after WSD pairing, queue disappearance, capability mapping and native dialog behaviour on GitHub-hosted Windows.
- **macOS:** verify native print dialog behaviour and the documented Electron page-range limitation. Do not send disjoint ranges when the installed Electron path only honours one range.
- **Linux:** verify CUPS queue enumeration, missing print-service behaviour, paper/duplex mapping and the system print dialog where available.
- Keep tests hardware-free by default. Physical-printer tests are optional additional compatibility evidence, not a completion requirement.

## 6. Product-specific first output

Use these initial output modes so each product prints what its users actually work with:

1. **Pages:** current document, then selected content/markup only after faithful selection and markup rendering is implemented.
2. **Sheets:** current worksheet and selected range first; multi-sheet workbooks later.
3. **Decks:** full-slide pages first; speaker notes and handouts only after those presentation models exist.
4. **Notes:** current note first; multi-note compilation only after a deliberate multi-select workflow exists.
5. **Database:** selected table, with user-controlled column visibility and row ordering.
6. **Forms:** blank form and individual/summary response report as distinct output modes.
7. **Lists:** current list view, respecting the selected filter, sort and visible columns.
8. **Planner:** selected plan/bucket report, respecting the visible filter.
9. **To Do:** selected task view/list, respecting completion and priority filters.
10. **Workspace:** current page, preserving supported block hierarchy and order.

No product should print navigation, ribbon buttons, sidebars, editing handles, filters as controls or other application chrome.

## 7. Recommended delivery sequence

### Stage A — Correctness baseline
- Reconcile the To Do and Workspace printing-integration documents with their actual source.
- Confirm the exact shared adapter revision and make its integration path explicit. Keep the active Printing PR #6 review/merge boundary intact.
- Align product toolchain pins with the portfolio-approved baseline before copying or building native helpers.

### Stage B — Shared bridge and shell
- Add a minimal, sender-authorized main-process bridge and typed preload surface in each product.
- Add the common File > Print entry point and the shared Brightdesk print workspace shell.
- Keep PDF export separate and preserve existing local-file/document compatibility.

### Stage C — Product preview providers
- Prototype Pages first because it has the clearest target print specification and existing page-layout work.
- Add a sheet-aware print provider to Sheets and a slide-aware provider to Decks.
- Add simple document/list/report providers to Notes, Database, Forms, Lists, Planner, To Do and Workspace using their current data models.
- Do not pretend that a planned feature (for example slide notes, notebook hierarchies or planner calendar view) already exists.

### Stage D — Print submission and regression
- Connect settings to the shared adapter only where the current API supports them.
- Add deterministic virtual-printer and per-product preview tests.
- Add tests for cancellation, stale previews, unavailable printers, invalid ranges, unknown capabilities and output/preview parity.
- Run exact-head hosted platform builds and tests on Windows, macOS and Linux where applicable.
- Keep physical hardware testing optional and separately labelled.

## 8. Acceptance checklist

- [ ] All ten products have a real File > Print command and the expected keyboard shortcut.
- [ ] The Print workspace is visually consistent and uses original Brightdesk design.
- [ ] Each product has a documented, tested output scope and preview provider.
- [ ] Preview and final output use the same layout and settings.
- [ ] The renderer cannot access raw Electron or native printer internals.
- [ ] Printer setup and WSD pairing require explicit user action.
- [ ] Unsupported/unknown printer capabilities are not advertised as available.
- [ ] The visible OS print dialog remains the final native confirmation for the initial release.
- [ ] PDF export remains separate from physical print submission.
- [ ] Empty queues, offline queues, render failures, stale previews, cancellation and OS submission errors are understandable and do not lose the document.
- [ ] The ten product repositories have no stale claims of printing integration.
- [ ] Hardware-free tests pass; no physical print is claimed without physical evidence.

## 9. Immediate audit conclusion

The current engineering priority is **integration and truthful output**, not adding more printer-discovery protocols. Brightdesk-Printing has a defined local adapter direction, but the ten product `main` branches audited here still show PDF export rather than a real shared printer workflow. The next implementation milestone should therefore be the common IPC/preload bridge and one faithful Pages prototype, followed by product-specific preview providers and a controlled rollout across all ten products.


## 10. Toolchain integration gate

The audited product manifests also show Brightdesk Notes and Brightdesk Lists still declaring Node.js **24.22.2**, while the other eight audited products declare **26.14.0**. This is a separate portfolio alignment item, but it must be resolved before the shared Printing adapter is copied, rebuilt or validated in those two products. Do not lower the shared adapter baseline to accommodate the older product pins; align the products through the approved compatible toolchain update process.


## 11. Verification addendum — capabilities, states and accessibility

This section makes the workspace proposal testable against the current adapter contract in PR #6. It does not claim that the product UI or ten integrations have been implemented.

### 11.1 Platform capability matrix

The adapter reports only a safe subset of data from the selected operating-system queue. The capability report's completeness value describes how many fields are known; it is not a printer-readiness or physical-print guarantee.

| Capability field | Windows | macOS | Linux | UI rule |
|---|---|---|---|---|
| Colour | Windows DeviceCapabilities helper may report true or false | CUPS-supported options and safe queue metadata may report true or false | CUPS-supported options and safe queue metadata may report true or false | A null value is Unknown. Do not label it colour-capable or monochrome-only. |
| Duplex support | DeviceCapabilities may report supported or unsupported; edge-binding modes are not currently identified | CUPS options may identify long-edge and/or short-edge; metadata alone may only identify support | CUPS options may identify long-edge and/or short-edge; metadata alone may only identify support | Show only confirmed modes. A known supported=true with modes=null is not proof of a particular binding direction. |
| Paper sizes | Driver-reported paper-size labels | CUPS-supported media labels | CUPS-supported media labels | Show only confirmed sizes that can be mapped safely to the adapter's accepted standard paper-size values. Do not guess from similar labels. |
| Resolution | Driver-reported DPI pairs | CUPS-supported DPI values | CUPS-supported DPI values | Optional advanced information; never imply a quality level the report does not contain. |
| Maximum copies | Driver-reported maximum, when available | Electron allowlisted copies-supported queue option, when available | Electron allowlisted copies-supported queue option, when available | Enforce a reported maximum when known. When null, do not claim a device-specific maximum. |
| Orientation | Not reported by the capability API | Not reported by the capability API | Not reported by the capability API | Portrait and landscape are request options, not discovered printer capabilities. Verify the rendered output and native dialog on each platform. |
| Page ranges | Not reported by the capability API | Not reported; Electron's documented macOS limitation applies | Not reported by the capability API | Validate ranges against the current product preview. On macOS, do not send disjoint ranges when the installed Electron path only honours one range. |
| Margins | Not reported by the capability API | Not reported by the capability API | Not reported by the capability API | The adapter accepts default, none, printable-area or custom pixel margins. Product rendering and native output parity must be tested; do not promise every driver honours custom margins identically. |

If the CUPS utility or Windows helper is unavailable, unsupported or returns incomplete data, preserve unknown fields as null. On macOS and Linux, safe Electron/CUPS metadata may still provide partial colour or duplex information when the deeper CUPS query is unavailable. Never fill missing values with assumptions.

### 11.2 Print request and control matrix

| Workspace control | Current adapter request | Current contract limit | Presentation rule |
|---|---|---|---|
| Selected printer | Exact opaque system queue key | The key is checked against the live OS queue list immediately before submission | Display the sanitized display name, never rewrite the system key, and require a deliberate user selection. |
| Copies | Whole number 1–999 | The OS may report a lower maximum; the request validator alone does not prove the printer can produce that many copies | Respect a reported maximum. Keep unknown device limits unknown and retain the native dialog as final confirmation. |
| Orientation | Portrait or landscape | No printer-capability field | Preview must reflect the selected orientation before submission. |
| Colour | Boolean | Actual support may be true, false or unknown | Do not advertise colour when unknown; preserve a clear way to use the native dialog's available controls. |
| Duplex | Simplex, long-edge or short-edge | Windows currently reports only support, not edge modes; CUPS may report modes | Do not offer an unconfirmed edge mode. |
| Paper size | A3, A4, A5, A6, Legal, Letter or Tabloid | Driver media labels may not map directly to these accepted values | Offer only an explicitly mapped size confirmed for the queue. |
| Page range | One or more zero-based inclusive ranges | 1–100 ranges are accepted by validation; product code must also check the current page count | Show user-facing one-based page numbers, validate against the current preview, and account for platform limitations. |
| Margins | Default, none, printable area or custom top/bottom/left/right pixel values | No printer capability field; custom values must be finite and non-negative | Product preview and final output must use the same page geometry. |
| Print backgrounds | Boolean; defaults to false | No printer capability field | Show only when the product renderer can faithfully include the background in both preview and output. |
| Collation, paper tray/source, pages per sheet, reverse order, comments/markup and print cancellation control | No current shared request field | Not part of the present adapter contract | Do not add these controls until the API, product renderer and platform behaviour are implemented and tested. |

The adapter passes the print request to Electron with the system dialog visible (silent=false). The requested queue is not a guarantee of the final destination because the user can change it in the native dialog. Keep PDF export separate.

### 11.3 Queue, preview and submission states

| State or event | Required Brightdesk behaviour | Must not claim |
|---|---|---|
| No configured queues | Show an empty state, offer Open system printer settings and Refresh, and explain that a queue must be configured first | That a discovered network service is ready to print |
| Network service discovered but not configured | Show it separately as Found / Setup required. Keep it non-printable until the OS exposes a configured queue. Windows WSD pairing requires an explicit user action followed by queue refresh | That discovery alone installed or paired a printer |
| Queue status is missing or unknown | Display Unknown and preserve the OS-provided status value where available | That the queue is ready merely because it appears in the list |
| Queue is reported unavailable/offline | Explain the OS-reported state, provide Refresh and Open system printer settings, and preserve the current document and settings | That Brightdesk can repair the driver, network or hardware automatically |
| Discovery permission is required or denied | Explain which OS permission or setup action is needed and let the user initiate it | That permission was granted or discovery succeeded |
| Discovery fails, times out or is unsupported | Show a recoverable status and the available system-settings route; keep configured queues distinct from discovery results | That an empty result proves no printer exists |
| Preview is loading, stale or has a render error | Mark the preview state clearly. Invalidate it when the document version or print settings change and regenerate before submission | That a stale or incomplete preview matches the submitted output |
| Requested page range is invalid for the current preview | Identify the invalid range, retain the user's other choices and require correction | That a request rejected by validation was submitted |
| Selected queue disappears before submission | Handle PRINTER_NOT_FOUND, refresh the list and ask the user to choose again without silently selecting another queue | That the job was redirected to a different printer |
| User closes/cancels the native print dialog | Keep the preview available and report that submission was not confirmed. The current shared error model has no dedicated cancellation result, so do not infer cancellation from a generic failure string | That a job was submitted or a page printed |
| OS rejects or cannot accept the print request | Show a recoverable submission error, preserve the document and preview, and allow a deliberate retry after the user reviews the state | That the printer hardware failed unless the OS actually reported that fact |
| OS accepts the request | Report that the job was submitted/accepted by the OS | That a physical page finished printing |

A successful adapter result means only that the desktop runtime reported OS acceptance. It is not a completion receipt. The current adapter does not expose a physical-job completion monitor.

### 11.4 Keyboard and accessibility requirements

The workspace must be operable without a mouse and understandable without relying on colour, position or visual status alone.

- File > Print must be reachable from the product menu and the standard platform shortcut: Ctrl+P on Windows/Linux and Cmd+P on macOS. The command opens the workspace; it never submits a job.
- Every printer, settings, preview and navigation control must have a visible label and an accessible name. Associate validation and error messages with the relevant controls.
- Use a predictable keyboard order: workspace heading/return action, printer selection and refresh/setup actions, supported settings, preview navigation/zoom, then Print and Cancel/Back. Shift+Tab must reverse the sequence.
- Provide a clearly visible focus indicator. Keyboard focus must not be hidden behind the preview, thumbnails or settings panel.
- Page navigation, printer refresh, preview loading/completion, stale-preview warnings and submission outcomes must be announced to assistive technology without forcing focus to jump unexpectedly.
- Queue state must include text such as Available, Unavailable or Unknown; colour and icons may reinforce the message but must not carry it alone.
- On return to the document, restore the prior editing selection and return focus to the command that opened Print where that command still exists.
- The native operating-system print dialog remains responsible for its own platform accessibility behaviour; Brightdesk must not claim that the dialog has been verified without platform testing.

Minimum acceptance tests for the implemented workspace:

1. Open File > Print with the keyboard on Windows, macOS and Linux; verify that the dialog/workspace opens without submitting.
2. Complete the printer/settings/preview/Print/Back workflow using only Tab, Shift+Tab, arrow keys, Enter and Escape where the control's native interaction supports them.
3. Verify that each control has a meaningful accessible name and each validation error is programmatically associated with its control.
4. Verify that screen-reader announcements occur for printer refresh, preview page changes, loading/error/stale states and submission results without unexpectedly moving focus.
5. Verify visible focus, readable status text without colour alone, and usable layout at supported window sizes and display scaling.
6. Verify that returning to the document restores the prior selection and usable keyboard focus.

### 11.5 Issue #9 acceptance-criteria trace

| Issue #9 criterion | Current evidence in this PR | Remaining gate |
|---|---|---|
| Written workspace and product-specific preview specification | Proposed workspace, ten-product audit and output responsibilities are documented | Owner review of the design before implementation |
| Capability matrix mapped to adapter/platform support | Added in sections 11.1–11.2 using PR #6 types and implementation | Re-check against the exact adapter revision selected for product integration |
| Empty/offline/discovery/permission/preview/submission states | Added in section 11.3 | Implement and test these states in the product shell |
| Keyboard and accessibility requirements | Added in section 11.4 | Run automated and manual keyboard/screen-reader checks on supported platforms |
| Ten-product integration checklist | Product-by-product audit and staged rollout are documented | Complete per-product bridge, preview provider and test evidence |
| Automated preview/settings/selection/error tests | Test requirements are specified; this documentation PR does not implement product UI tests | Add product-level tests with each integration |
| Adapter API changes separately justified | No adapter API change is proposed by this audit | Keep any future API expansion in a separately reviewed change |

This addendum improves the design and test plan only. It does not change the adapter, product repositories, dependencies, repository settings, runners or release state, and it does not close issue #9.


### 11.6 Follow-up verification of the two stale product documents — 8 December 2026

A fresh read of the current product `main` branches confirmed the mismatch and produced documentation-only correction pull requests.

| Product | Current source evidence | Existing document disposition |
|---|---|---|
| To Do | `package.json` has no `@brightdesk/printing` dependency. `src/main.js` handles `file:pdf` with Electron `webContents.printToPDF()`; `src/preload.js` exposes `exportPdf()` only. | The previous `docs/PRINTING_INTEGRATION.md` described queue/discovery/capability/settings/submission IPC as integrated. That claim did not match the reviewed source and has been corrected in [To Do PR #42](https://github.com/conz20/Brightdesk-To-Do/pull/42). |
| Workspace | `package.json` has no `@brightdesk/printing` dependency. `src/main.js` handles `file:pdf` with Electron `webContents.printToPDF()`; `src/preload.js` exposes `exportPdf()` only. | The previous `docs/PRINTING_INTEGRATION.md` described the shared adapter bridge as integrated. That claim did not match the reviewed source and has been corrected in [Workspace PR #42](https://github.com/conz20/Brightdesk-Workspace/pull/42). |

The correction PRs update one documentation file each, target their respective `main` branches, and remain draft. No product source or dependency has been added by this work.

The toolchain gate was also rechecked: Notes and Lists still report Node.js `24.22.2` in both `.node-version` and `package.json`; To Do and Workspace report Node.js `26.14.0` in `package.json`. Notes and Lists therefore remain the two known product toolchain alignment blockers for a future adapter integration. No toolchain files were changed.

These findings remain static source/documentation evidence. They do not constitute an application launch, integration test, accessible-workflow test or physical-printer test.
