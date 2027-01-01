"use strict";

// The same names that every Brightdesk product gives the shared Print page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("brightdesk", {
  listPrinters: () => ipcRenderer.invoke("print:printers"),
  printerAbilities: (name) => ipcRenderer.invoke("print:abilities", name),
  addPrinter: () => ipcRenderer.invoke("print:add-printer"),
  printPreview: (choices) => ipcRenderer.invoke("print:preview", choices),
  printDocument: (choices, pages, count) =>
    ipcRenderer.invoke("print:send", choices, pages, count),
  printWithSystem: (choices, pages, count) =>
    ipcRenderer.invoke("print:system", choices, pages, count),
  savePrintedPdf: (choices, pages, count, title) =>
    ipcRenderer.invoke("print:save-pdf", choices, pages, count, title),
});
