# The check on Windows, macOS and Linux

The folder `platform-check/` holds a very small desktop program. It shows the shared Print page with the same Electron version as the products, uses it the way a person does, and prints through the real print system of the computer. Then it opens the paper that came out and compares every page with the preview. Pages are compared by how they look, because Windows draws letters as shapes. The program is only for checking and is never copied into a product.

## The printer

| System | Printer |
|---|---|
| Windows | The PDF driver that comes with Windows, on a port that is a file |
| macOS and Linux | `ippeveprinter`, the IPP Everywhere test printer that comes with CUPS |

Both are ordinary queues of the print system, and both keep the paper in a folder. No physical printer is used.

## What is checked

1. While a slow computer still looks for its printers, the page waits and does not choose Save as PDF.
1. The printer is in the list, ready, and the default. On macOS and Linux the page also knows that it does colour and both sides.
2. Four pages come out on A4, in order, with their margins.
3. A quick click prints once, and the answer stays on the page.
3. Only the chosen pages come out.
4. A page on its side comes out on Letter paper.
5. A paused printer keeps the job, the person is told, and the page comes out afterwards.
6. A PDF is saved, also over an older one, with nothing left behind.
7. A printer that is gone gets no job, and no other printer gets it.
8. No copy of the document is left in the temporary folder.

CUPS prints the last page first when paper lands face up, so that the stack ends in order. The check accepts that on macOS and Linux.

## Running it

On GitHub: **Actions**, **Printing on Windows, macOS and Linux**, **Run workflow**. The paper and the pictures are kept with the run for 14 days.

On a computer of your own, the scripts add a printer named `Brightdesk_Check`, make it the default, and the check removes it at the end. They are meant for checking computers.

## The installed products

**Printing from the installed products** does the same for each of the ten products, one at a time:

1. Fetch the newest installer that the product's own build finished on its main branch.
2. Install it the way a customer does, on a clean Windows and a clean macOS computer.
3. Accept the terms, open the first template, open the Print page and print.
4. Save the same document as a PDF, and compare every printed page with it.
5. Uninstall it.

It runs by hand, and when the check itself changes. The result names the commit of the installer, which can be older than the newest change of the product.

## What this does not show

- That a physical printer puts ink on paper, or that a certain model or driver works.
- The print window of the computer itself, which needs a person.
- An installed product, in the first check. It uses the shared files directly. The second check does show that.
