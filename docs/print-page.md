# The shared Print page

One Print page for Pages, Sheets, Decks, Notes, Database, Forms, Lists, Planner, To Do and Workspace. It works the way people know from Word and Excel: File, Print (or Ctrl+P), the choices on the left, the real paper on the right, and Enter prints. The drawing, the words and the code are Brightdesk's own, and each product shows it in its own colours.

## Files

| File | What it does |
|---|---|
| `desktop/print-page.js` | The page itself, in the window of the product |
| `desktop/print-settings.js` | What can be chosen, and what it means for the paper and the printer |
| `desktop/print-service.js` | The desktop side: printers, preview, printing, PDF |
| `desktop/safe-save.js` | Saves a PDF so that a save stopped part way keeps the last saved file whole |
| `desktop/print-paper.js` | Sends the finished paper to the printer |
| `desktop/words/` | The words of the page in 51 languages |
| `src/printer-states.mjs` | The default printer, and which printers are ready, paused or offline |
| `src/printer-capabilities.mjs`, `src/printer-settings.mjs` | What a printer can do, and the printer settings of the computer |

## Copying it into a product

```sh
node scripts/sync-to-product.mjs <product folder>
node scripts/sync-to-product.mjs <product folder> --check
```

Commit here first: only committed files are copied. The products keep the copy in `src/vendor/brightdesk-printing/`, so they print offline and need nothing extra in their installers. Never edit the copy. Each product has a test that fails when a copied file differs.

## What a product supplies

The File area calls `BrightdeskPrintPage.create(product, { make, icon, twoLines })`. Everything in `product` is optional except `subject`.

| Name | Meaning |
|---|---|
| `subject()` | The name for a PDF |
| `pageWord` | `'slide'` in Decks |
| `scopes`, `chooseScope(id)` | What to print, such as the active sheet or the selection. A list, or a function that gives the list for what is open now. An entry with `landscape` says how its paper lies best |
| `layouts` | Print layouts, such as the handouts of Decks |
| `scalings`, `chooseScaling(id, choices)` | Print scaling in Sheets |
| `paper` | For a product whose pages hold their own paper and margins, such as Pages |
| `paperChoices()`, `keepPaperChoices(choices)` | Paper that belongs to the document, with its `scaling` when the product has scalings |

## The paper is the preview

The preview is a PDF of the document. The same PDF goes to the printer. This matters: Electron 45.8.0 leaves out custom margins and page ranges when it prints a window directly without the print window of the computer. Pages came out edge to edge, and every page was printed when only some were chosen. This was measured on Linux on 22 December 2026 with a real print queue.

The PDF is opened in a hidden window with Electron's own PDF reader. Printing before the reader is ready gives a blank page and reports success, so `print-paper.js` waits until the reader has every page. If that does not happen, the person sees an error and nothing is printed. The file is in a private temporary folder and is removed straight afterwards.

**Save as PDF** writes the new PDF beside the old one, flushes it to the disk and only then gives it the chosen name (`desktop/safe-save.js`). A save stopped part way, by a full disk or a closed program, leaves the last saved PDF whole and no unfinished copy behind. `test/safe-pdf-save.test.mjs` stops a save at each step. Before 30 December 2026 the PDF was written straight over the old file.

**When Electron is updated,** print a document of several pages to a real queue again. The page count is read from Electron's PDF reader, which can change.

## Help

**Help with printing**, next to the Print button, explains the preview, page numbers, Save as PDF and the state of a printer. It opens on the page itself, so it works offline and in every language of the page. It is one of the menus of the page: Escape or a click beside it closes the help and leaves the Print page open. The translations have not been checked by native speakers.

## Honest limits

- A printer's abilities are only limited when the printer has said what it can do. On Windows a missing answer stays "not known", and every choice stays available.
- "Sent to the printer" means that the computer accepted the job, not that paper came out.
- Checked with real jobs through CUPS on Linux in all ten products. The Windows and macOS paths have automated tests for their answers, but have not been run on those systems. No physical printer was used.

## While the printers are being found

The computer is asked for its printers each time the page opens. Windows can need a few seconds, the first time. Until the answer is there, the printer box shows "…" and **Print** waits, so that nobody saves a PDF or prints to another printer by accident. The preview does not wait.
