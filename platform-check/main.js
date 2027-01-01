"use strict";

// Prints with the shared Print page through the real print system of this computer, then opens the paper that came out.
// The printer is a queue that writes its paper to a folder: see printer-cups.sh and printer-windows.ps1.
// This proves the software path. It is not proof that a physical printer put ink on paper.
const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const { execFile } = require("node:child_process");
const assert = require("node:assert/strict");
const { mkdtempSync } = require("node:fs");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");
const { createPrintService } = require("../desktop/print-service");
const { alike, lookCode, recognise } = require("./paper");

const run = promisify(execFile);
const isWindows = process.platform === "win32";
const PRINTER = process.env.BRIGHTDESK_CHECK_PRINTER || "Brightdesk_Check";
const PAPER = path.resolve(
  process.env.BRIGHTDESK_CHECK_PAPER || path.join(__dirname, "paper"),
);
const RESULTS = path.resolve(
  process.env.BRIGHTDESK_CHECK_RESULTS || path.join(__dirname, "results"),
);
const ANSWER_WITHIN = 90_000;
const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));

async function until(what, look, within = ANSWER_WITHIN) {
  const end = Date.now() + within;
  while (Date.now() < end) {
    const found = await look();
    if (found) return found;
    await wait(250);
  }
  throw new Error(`Waited too long for ${what}.`);
}

/* the print system of this computer */
const powershell = (command) =>
  run("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    `$ErrorActionPreference = 'Stop'; ${command}`,
  ]);
const cups = (command, ...args) =>
  process.getuid?.() === 0
    ? run(command, args)
    : run("sudo", ["-n", command, ...args]);
const onQueue = (method) =>
  powershell(
    `Get-CimInstance Win32_Printer -Filter "Name='${PRINTER}'" | Invoke-CimMethod -MethodName ${method} | Out-Null`,
  );
const system = isWindows
  ? {
      jobs: async () =>
        (await powershell(`@(Get-PrintJob -PrinterName '${PRINTER}').Count`))
          .stdout.trim() !== "0",
      pause: () => onQueue("Pause"),
      resume: () => onQueue("Resume"),
      remove: () => powershell(`Remove-Printer -Name '${PRINTER}'`),
    }
  : {
      jobs: async () =>
        (await run("lpstat", ["-o", PRINTER])).stdout.trim() !== "",
      pause: () => cups("cupsdisable", PRINTER),
      resume: () => cups("cupsenable", PRINTER),
      remove: () => cups("lpadmin", "-x", PRINTER),
    };

/* the paper that came out */
async function whole(file) {
  try {
    const bytes = await fs.readFile(file);
    return bytes.subarray(0, 5).toString() === "%PDF-" &&
      bytes.subarray(-64).toString("latin1").includes("%%EOF")
      ? bytes
      : null;
  } catch {
    // The printer is still writing it.
    return null;
  }
}

async function paperNow() {
  for (const name of await fs.readdir(PAPER)) {
    const bytes = await whole(path.join(PAPER, name));
    if (bytes) return { name, bytes };
  }
  return null;
}

async function takePaper(called) {
  const { name, bytes } = await until(`the paper "${called}"`, paperNow);
  await fs.writeFile(path.join(RESULTS, `${called}.pdf`), bytes);
  // Windows keeps the file for a moment after the last byte.
  await until("the printer to let go of the paper", () =>
    fs.rm(path.join(PAPER, name)).then(
      () => true,
      () => false,
    ),
  );
  // A job that is still being finished would be printed again after a pause.
  await until(
    "the print system to finish the job",
    async () => !(await system.jobs()),
  );
  return bytes;
}

const readPaper = (bytes, rotation) => inPage(lookCode(bytes, rotation));
const plain = (pages) => pages.map(({ width, height, left }) => ({ width, height, left }));

const near = (found, wanted, allowed, what) =>
  assert.ok(
    Math.abs(found - wanted) <= allowed,
    `${what} is ${found}, not about ${wanted}`,
  );
// The paper must look like these pages of the preview, in this order.
const NORMAL = { landscape: false, paper: "A4", margins: "normal" };
async function assertSheets(called, bytes, wanted, choices = NORMAL) {
  const preview = await readPaper(
    await inPage(
      `return window.brightdesk.printPreview({ ...window.BrightdeskPrintSettings.DEFAULTS, ...${JSON.stringify(choices)} });`,
    ),
  );
  assert.equal(preview.length, 4, "The preview does not have four pages");
  let pages = await readPaper(bytes);
  let found = recognise(pages, preview);
  // Many printers take the paper upright and get the picture turned, to one side or the other.
  if (choices.landscape && pages[0].width < pages[0].height) {
    for (const rotation of [90, 270]) {
      pages = await readPaper(bytes, rotation);
      found = recognise(pages, preview);
      if (found[0] !== null) break;
    }
  }
  facts.paper[called] = {
    pages: plain(pages),
    shows: found,
    likeness: pages.map((page) =>
      Math.max(...preview.map((shown) => Number(alike(page, shown).toFixed(2)))),
    ),
  };
  // CUPS prints the last page first when paper lands face up, so that the stack is in order. "lp" does the same.
  if (!isWindows && found.length > 1 && found[0] === wanted.at(-1))
    found.reverse();
  assert.deepEqual(
    found,
    wanted,
    `Pages ${found.map((page) => page ?? "unknown")} came out, not ${wanted}`,
  );
  return pages;
}

/* the Print page, used the way a person does */
let window = null;
const inPage = (code) =>
  window.webContents.executeJavaScript(
    `(async () => { const wait = time => new Promise(resolve => setTimeout(resolve, time)); ${code} })()`,
    true,
  );
const ready = () =>
  until("the preview", () =>
    inPage(
      `const desk = document.querySelector('.bd-print-desk'); return !desk.hasAttribute('aria-busy') && Boolean(desk.querySelector('canvas')) && !document.querySelector('.bd-print-go').disabled;`,
    ),
  );
const said = () =>
  inPage(`return document.querySelector('.bd-print-said').textContent;`);
const box = (label) =>
  inPage(
    `return document.querySelector('[data-choice="${label}"]').textContent;`,
  );

async function choose(label, caption) {
  const found = await inPage(`
    document.querySelector('[data-choice="${label}"]').click();
    await wait(250);
    const entry = [...document.querySelectorAll('.bd-print-menu button')].find(button => button.querySelector('b').textContent === ${JSON.stringify(caption)});
    entry?.click();
    await wait(400);
    return Boolean(entry);`);
  assert.ok(found, `"${caption}" is not offered in ${label}`);
  await ready();
}

async function pressPrint() {
  await ready();
  await inPage(`document.querySelector('.bd-print-go').click();`);
  await wait(200);
  return until("an answer", async () => {
    const answer = await said();
    return answer && !answer.startsWith("Sending") ? answer : null;
  });
}

async function picture(name) {
  const image = await window.webContents.capturePage();
  await fs.writeFile(path.join(RESULTS, `${name}.png`), image.toPNG());
}

/* what is checked */
let savePdfTo = null;
let slowBy = 0;
const facts = {
  system: `${os.type()} ${os.release()} ${process.arch}`,
  electron: process.versions.electron,
  printer: PRINTER,
  paper: {},
};
const checks = [
  [
    "While a slow computer looks for its printers, nothing is chosen for the person",
    async () => {
      const look = () =>
        inPage(
          `const go = document.querySelector('.bd-print-go'); const printer = document.querySelector('[data-choice="Printer"]'); return { button: go.textContent, waits: go.disabled, printer: printer.textContent, closed: printer.disabled, preview: Boolean(document.querySelector('.bd-print-desk canvas')) };`,
        );
      slowBy = 6000;
      await inPage(`void window.printPage.open();`);
      const early = await until("the preview", async () => {
        const now = await look();
        return now.preview && now;
      });
      assert.deepEqual(early, {
        button: "Print",
        waits: true,
        printer: "…",
        closed: true,
        preview: true,
      });
      // Another menu is open when the answer comes, and is closed afterwards.
      await inPage(
        `document.querySelector('[data-choice="Orientation"]').click();`,
      );
      await wait(slowBy);
      // Nobody can see the printer yet, so Print still waits.
      assert.equal((await look()).waits, true);
      await inPage(`document.querySelector('.bd-print-menu').hidePopover();`);
      await until("the printer", async () => {
        const now = await look();
        return now.printer.startsWith(PRINTER) && !now.waits;
      });
      slowBy = 0;
      await inPage(`window.printPage.close();`);
    },
  ],
  [
    "The printer is in the list and ready",
    async () => {
      await inPage(`await window.printPage.open();`);
      await ready();
      facts.printers = await inPage(`return window.brightdesk.listPrinters();`);
      const mine = facts.printers.find((printer) => printer.name === PRINTER);
      assert.ok(mine, "The printer is not in the list");
      assert.equal(mine.state, "ready");
      assert.equal(mine.isDefault, true);
      assert.match(await box("Printer"), /Ready, default printer/);
      facts.abilities = await inPage(
        `return window.brightdesk.printerAbilities(${JSON.stringify(PRINTER)});`,
      );
      // The CUPS test printer does colour and both sides. The Windows PDF driver does colour only, and may not say so.
      if (isWindows) assert.notEqual(facts.abilities.colour, false);
      else assert.deepEqual(facts.abilities, { colour: true, twoSided: true });
      await picture("print-page");
    },
  ],
  [
    "Every page comes out, on A4, with its margins",
    async () => {
      assert.equal(await pressPrint(), "Sent to the printer.");
      const pages = await assertSheets(
        "every-page",
        await takePaper("every-page"),
        [1, 2, 3, 4],
      );
      for (const page of pages) {
        near(page.width, 595, 4, "The width");
        near(page.height, 842, 4, "The height");
        near(page.left, 72, 8, "The left margin");
      }
    },
  ],
  [
    "A quick click prints once, and the answer stays on the page",
    async () => {
      await inPage(`window.printPage.close();`);
      slowBy = 5000;
      await inPage(`void window.printPage.open();`);
      assert.equal(await pressPrint(), "Sent to the printer.");
      // The printers of this slow computer arrive after the answer.
      await wait(slowBy + 2000);
      slowBy = 0;
      assert.equal(await said(), "Sent to the printer.");
      await assertSheets(
        "a-quick-click",
        await takePaper("a-quick-click"),
        [1, 2, 3, 4],
      );
      assert.equal(await paperNow(), null, "It was printed twice");
    },
  ],
  [
    "Only the chosen pages come out",
    async () => {
      await inPage(
        `const pages = document.querySelector('.bd-print-pages input'); pages.value = '2, 4'; pages.dispatchEvent(new Event('input', { bubbles: true }));`,
      );
      assert.equal(await pressPrint(), "Sent to the printer.");
      await assertSheets("chosen-pages", await takePaper("chosen-pages"), [2, 4]);
    },
  ],
  [
    "Paper on its side, in another size and with narrow margins",
    async () => {
      await inPage(
        `const pages = document.querySelector('.bd-print-pages input'); pages.value = '1'; pages.dispatchEvent(new Event('input', { bubbles: true }));`,
      );
      await choose("Orientation", "Landscape orientation");
      await choose("Paper size", "Letter");
      await choose("Margins", "Narrow margins");
      assert.equal(await pressPrint(), "Sent to the printer.");
      const pages = await assertSheets(
        "letter-on-its-side",
        await takePaper("letter-on-its-side"),
        [1],
        { landscape: true, paper: "Letter", margins: "narrow" },
      );
      near(pages[0].left, 36, 8, "The left margin");
      near(pages[0].width, 792, 4, "The width");
      near(pages[0].height, 612, 4, "The height");
      await choose("Orientation", "Portrait orientation");
      await choose("Paper size", "A4");
      await choose("Margins", "Normal margins");
    },
  ],
  [
    "A paused printer keeps the job, and the person is told",
    async () => {
      await system.pause();
      try {
        const answer = await pressPrint();
        assert.match(answer, /^Sent, but the printer is paused/);
        await wait(3000);
        assert.equal(
          await paperNow(),
          null,
          "Paper came out of a paused printer",
        );
      } finally {
        await system.resume();
      }
      await assertSheets("after-a-pause", await takePaper("after-a-pause"), [1]);
    },
  ],
  [
    "A PDF is saved, also over an older one",
    async () => {
      savePdfTo = path.join(RESULTS, "saved.pdf");
      await fs.writeFile(savePdfTo, "an older file");
      await choose("Printer", "Save as PDF");
      for (let time = 0; time < 2; time += 1)
        assert.equal(await pressPrint(), "PDF saved.");
      await assertSheets("saved", await fs.readFile(savePdfTo), [1]);
      const left = (await fs.readdir(RESULTS)).filter(
        (name) => name.includes("saved") && name !== "saved.pdf",
      );
      assert.deepEqual(left, [], "An unfinished copy was left behind");
    },
  ],
  [
    "A printer that is gone gets no job, and no other printer gets it either",
    async () => {
      const choices = await inPage(
        `return { ...window.BrightdeskPrintSettings.DEFAULTS, printer: ${JSON.stringify(PRINTER)} };`,
      );
      await system.remove();
      await until(
        "the printer to leave the list",
        async () =>
          !(await inPage(`return window.brightdesk.listPrinters();`)).some(
            (printer) => printer.name === PRINTER,
          ),
      );
      const answer = await inPage(
        `return window.brightdesk.printDocument(${JSON.stringify(choices)}, [1], 4);`,
      );
      assert.equal(answer.printed, false);
      assert.match(answer.reason, /no longer on this computer/);
      await wait(3000);
      assert.equal(await paperNow(), null, "Paper came out");
    },
  ],
  [
    "No copy of the document is left in the temporary folder",
    async () => {
      const left = (await fs.readdir(os.tmpdir())).filter((name) =>
        name.startsWith("brightdesk-print-"),
      );
      assert.deepEqual(left, []);
    },
  ],
];

async function start() {
  await fs.mkdir(PAPER, { recursive: true });
  await fs.mkdir(RESULTS, { recursive: true });
  // The Print page opens the PDF reader from this place in every product.
  const reader = path.join(__dirname, "frame", "pdfjs");
  await fs.mkdir(reader, { recursive: true });
  for (const name of ["pdf.min.mjs", "pdf.worker.min.mjs"])
    await fs.copyFile(
      path.join(__dirname, "node_modules", "pdfjs-dist", "build", name),
      path.join(reader, name),
    );

  window = new BrowserWindow({
    width: 1280,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  window.webContents.on("console-message", (event) =>
    console.log(`  [window] ${event.message}`),
  );
  createPrintService({
    shell,
    handle: (channel, action) =>
      ipcMain.handle(channel, async (event, ...args) => {
        if (channel === "print:printers") await wait(slowBy);
        return action(...args);
      }),
    getWindow: () => window,
    showSaveDialog: async () =>
      savePdfTo
        ? { canceled: false, filePath: savePdfTo }
        : dialog.showSaveDialog(window, {}),
  });
  await window.loadFile(path.join(__dirname, "index.html"));

  const results = [];
  for (const [name, check] of checks) {
    const from = Date.now();
    try {
      await check();
      results.push({ name, passed: true });
    } catch (error) {
      results.push({ name, passed: false, problem: error.message });
      await picture(`problem-${results.length}`).catch(() => {});
    }
    const { passed, problem } = results.at(-1);
    console.log(
      `${passed ? "PASS" : "FAIL"}  ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)${problem ? `\n      ${problem}` : ""}`,
    );
  }
  await fs.writeFile(
    path.join(RESULTS, "results.json"),
    `${JSON.stringify({ ...facts, results }, null, 2)}\n`,
  );
  return results.every((result) => result.passed);
}

// The Print page remembers the last printer, so every run starts as a new person.
app.setPath(
  "userData",
  mkdtempSync(path.join(os.tmpdir(), "brightdesk-check-")),
);
app.on("window-all-closed", () => {});
app
  .whenReady()
  .then(start)
  .then(
    (passed) => app.exit(passed ? 0 : 1),
    (error) => {
      console.error(error);
      app.exit(1);
    },
  );
