import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readCupsStates, readPrinterStates, readWindowsStates } from "../src/printer-states.mjs";

const require = createRequire(import.meta.url);
const settings = require("../desktop/print-settings.js");
const { createPrintService } = require("../desktop/print-service.js");
const { printPaper } = require("../desktop/print-paper.js");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const usual = { ...settings.DEFAULTS, printer: "Office" };

const CUPS = `system default destination: Office
printer Basement disabled since Tue Dec 22 08:46:21 2026 -
\tPaused
\tAlerts: none
printer Hall is idle.  enabled since Tue Dec 22 08:46:21 2026
\tAlerts: offline-report
printer Office is idle.  enabled since Thu Jan  1 10:00:00 1970
\tAlerts: none
printer Shed now printing Shed-3.  enabled since Tue Dec 22 08:46:21 2026
`;

test("the default printer and the state of each printer are read from CUPS", () => {
  const { defaultName, printers } = readCupsStates(CUPS);
  assert.equal(defaultName, "Office");
  assert.deepEqual(
    [...printers].map(([name, { state }]) => [name, state]),
    [
      ["Basement", "paused"],
      ["Hall", "offline"],
      ["Office", "ready"],
      ["Shed", "printing"],
    ],
  );
});

test("the default printer, state and abilities are read from Windows", () => {
  const answer = readWindowsStates(
    JSON.stringify([
      { Name: "Büro", Default: true, WorkOffline: false, PrinterStatus: 3, Capabilities: [2, 3, 4] },
      { Name: "Old", Default: false, WorkOffline: true, PrinterStatus: 3, Capabilities: null },
    ]),
  );
  assert.equal(answer.defaultName, "Büro");
  assert.deepEqual(answer.printers.get("Büro"), { state: "ready", colour: true, twoSided: true });
  assert.deepEqual(answer.printers.get("Old"), { state: "offline", colour: null, twoSided: null });
  const stateOf = (marks) => readWindowsStates(JSON.stringify({ Name: "P", ...marks })).printers.get("P").state;
  assert.equal(stateOf({ PrinterStatus: 3, PrinterState: 0 }), "ready");
  assert.equal(stateOf({ PrinterStatus: 3, PrinterState: 1 }), "paused");
  assert.equal(stateOf({ PrinterStatus: 1, ExtendedPrinterStatus: 8 }), "paused");
  assert.equal(stateOf({ PrinterStatus: 3, PrinterState: 0x80 }), "offline");
  assert.equal(readWindowsStates("not json").defaultName, null);
  assert.equal(readWindowsStates('{"Name":"Only","Default":true}').defaultName, "Only");
});

test("a computer without a print system still gets an answer", async () => {
  const answer = await readPrinterStates({
    platform: "linux",
    runCommand: async () => {
      throw new Error("ENOENT");
    },
  });
  assert.equal(answer.defaultName, null);
  assert.equal(answer.printers.size, 0);
});

test("the question to the computer has a time limit and never uses a shell", async () => {
  const asked = [];
  const runCommand = async (...call) => {
    asked.push(call);
    return { stdout: "[]" };
  };
  await readPrinterStates({ platform: "win32", env: { SystemRoot: "C:\\Windows" }, runCommand });
  await readPrinterStates({ platform: "darwin", env: {}, runCommand });
  assert.match(asked[0][0], /^C:\\Windows\\System32\\WindowsPowerShell/);
  assert.equal(asked[1][0], "lpstat");
  assert.equal(asked[1][2].env.LC_ALL, "C");
  for (const [, , options] of asked) {
    assert.ok(options.timeout > 0);
    assert.ok(!options.shell);
  }
});

function service({ printers = [{ name: "Office" }], answer = [true], ...extra } = {}) {
  const handlers = {};
  const jobs = [];
  createPrintService({
    handle: (channel, action) => {
      handlers[channel] = action;
    },
    getWindow: () => ({
      webContents: {
        getPrintersAsync: async () => printers,
        printToPDF: async (options) => Buffer.from(JSON.stringify(options)),
      },
    }),
    platform: "linux",
    readStates: async () => readCupsStates(CUPS),
    sendPaper: async (pdf, count, options) => {
      jobs.push({ ...options, count, paper: JSON.parse(pdf) });
      return { printed: answer[0], reason: answer[1] ?? "" };
    },
    ...extra,
  });
  return { handlers, jobs };
}

test("the window is told which printer is the default one, and nothing else about the queue", async () => {
  const { handlers } = service({
    printers: [
      { name: "Basement", displayName: "Basement", options: { secret: "x", "printer-info": "Basement\u0007 mono" } },
      { name: "Office", displayName: "Office upstairs" },
    ],
  });
  assert.deepEqual(await handlers["print:printers"](), [
    { name: "Basement", displayName: "Basement mono", isDefault: false, state: "paused" },
    { name: "Office", displayName: "Office upstairs", isDefault: true, state: "ready" },
  ]);
});

test("a job never goes to another printer when the chosen one has gone", async () => {
  const { handlers, jobs } = service({ printers: [{ name: "Basement" }] });
  assert.equal((await handlers["print:send"](usual, [1], 1)).printed, false);
  assert.equal(jobs.length, 0);
  const still = service();
  assert.equal((await still.handlers["print:send"](usual, [1], 1)).printed, true);
  assert.equal(still.jobs[0].deviceName, "Office");
});

test("a printer that refuses jobs gets none, and the person is told", async () => {
  const states = `${CUPS}Basement accepting requests since Tue Dec 22 08:46:21 2026
Office not accepting requests since Thu Dec 24 07:46:29 2026 -
\tRejecting Jobs
`;
  assert.equal(readCupsStates(states).printers.get("Office").state, "refusing");
  assert.equal(readCupsStates(states).printers.get("Basement").state, "paused");
  const { handlers, jobs } = service({ readStates: async () => readCupsStates(states) });
  const answer = await handlers["print:send"](usual, [1], 1);
  assert.equal(answer.printed, false);
  assert.match(answer.reason, /not taking jobs/);
  assert.equal(jobs.length, 0);
});

test("a job for a paused or offline printer is sent, and the person is told that it waits", async () => {
  for (const state of ["paused", "offline"]) {
    const readStates = async () => ({ defaultName: null, printers: new Map([["Office", { state }]]) });
    assert.deepEqual(await service({ readStates }).handlers["print:send"](usual, [1], 1), { printed: true, cancelled: false, reason: "", waiting: state });
  }
  const unknown = async () => ({ defaultName: null, printers: new Map() });
  assert.equal((await service({ readStates: unknown }).handlers["print:send"](usual, [1], 1)).waiting, undefined);
});

test("abilities are only read for a printer of this computer", async () => {
  const readAbilities = async () => ({ capabilities: { color: false, duplex: { supported: null } } });
  const { handlers } = service({ readAbilities });
  assert.deepEqual(await handlers["print:abilities"]("Office"), { colour: false, twoSided: null });
  await assert.rejects(() => handlers["print:abilities"]("Nowhere"), /no longer/);
  await assert.rejects(() => handlers["print:abilities"](7), /printer/);
});

test("the printer settings of the computer open only when asked", async () => {
  const opened = [];
  const shell = {};
  const { handlers } = service({
    shell,
    openSettings: async (options) => {
      opened.push(options);
    },
  });
  assert.equal(opened.length, 0);
  await handlers["print:add-printer"]();
  assert.deepEqual(opened, [{ platform: "linux", shell }]);
});

test("margins of your own reach the paper", () => {
  const choices = settings.readChoices({ ...usual, margins: "custom", ownMargins: { top: 0.5, bottom: 1, left: 0.25, right: 2, more: 1 } });
  assert.deepEqual(choices.ownMargins, { top: 0.5, bottom: 1, left: 0.25, right: 2 });
  assert.deepEqual(settings.pdfOptions(choices).margins, { top: 0.5, bottom: 1, left: 0.25, right: 2 });
});

test("margins that leave no room, or are not numbers, are refused", () => {
  for (const ownMargins of [
    null,
    {},
    { top: -1, bottom: 0, left: 0, right: 0 },
    { top: 6, bottom: 6, left: 0, right: 0 },
    { top: 0, bottom: 0, left: "1", right: 0 },
    { top: NaN, bottom: 0, left: 0, right: 0 },
  ])
    assert.throws(() => settings.readChoices({ ...usual, margins: "custom", ownMargins }), /print settings/);
  // The same margins can fit one way up only.
  const wide = { top: 0, bottom: 0, left: 4, right: 4 };
  assert.equal(settings.areMargins(wide, "A4", false), false);
  assert.equal(settings.areMargins(wide, "A4", true), true);
});

test("a product whose pages hold their own margins keeps them", () => {
  assert.equal(settings.pdfOptions({ ...usual, ownPages: true }).margins.top, 0);
});

test("every language has every new word of the Print page", () => {
  const folder = path.join(ROOT, "desktop", "words");
  const files = fs.readdirSync(folder);
  // The copy tool stops at a product language that has no file here.
  assert.equal(files.length, 51);
  const page = fs.readFileSync(path.join(ROOT, "desktop", "print-page.js"), "utf8");
  const expected = Object.keys(JSON.parse(fs.readFileSync(path.join(folder, "fr-FR.json"), "utf8")));
  for (const file of files) {
    const words = JSON.parse(fs.readFileSync(path.join(folder, file), "utf8"));
    assert.deepEqual(Object.keys(words), expected, file);
    assert.ok(
      Object.values(words).every((word) => word.trim()),
      file,
    );
  }
  for (const word of ["Ready, default printer", "Add a printer…", "Custom margins", "This printer prints on one side only", "Not found"]) {
    assert.ok(expected.includes(word) && page.includes(word), word);
  }
});

test("the help of the Print page is there, in every language", () => {
  const page = fs.readFileSync(path.join(ROOT, "desktop", "print-page.js"), "utf8");
  const parts = page.slice(page.indexOf("const helpParts"), page.indexOf("const NOT_KNOWN"));
  const sentences = [...parts.matchAll(/, '([^']+[.])'\]/g)].map((match) => match[1]);
  assert.equal(sentences.length, 7);
  const words = JSON.parse(fs.readFileSync(path.join(ROOT, "desktop", "words", "fr-FR.json"), "utf8"));
  for (const sentence of ["Help with printing", ...sentences]) assert.ok(Object.hasOwn(words, sentence), sentence);
  // The example is typed into the box, so it is the same in every language.
  for (const file of fs.readdirSync(path.join(ROOT, "desktop", "words"))) {
    const { "Type the numbers you want, such as 1, 3-5. Leave it empty to print everything.": shown } = JSON.parse(
      fs.readFileSync(path.join(ROOT, "desktop", "words", file), "utf8"),
    );
    assert.match(shown, /1, 3-5/, file);
  }
});

test("the shared files are copied into a product, and a changed copy is noticed", (t) => {
  const product = fs.mkdtempSync(path.join(os.tmpdir(), "brightdesk-printing-"));
  t.after(() => fs.rmSync(product, { recursive: true, force: true }));
  fs.mkdirSync(path.join(product, "src", "window-words"), { recursive: true });
  const words = path.join(product, "src", "window-words", "fr-FR.json");
  fs.writeFileSync(words, '{ "Ready": "Tout est prêt" }');
  // The page is written in English, so a variant of English keeps exactly the words that the product gave it.
  const american = path.join(product, "src", "window-words", "en-US.json");
  fs.writeFileSync(american, '{ "Colour": "Color" }');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const sync = (...more) => execFileSync(process.execPath, [path.join(ROOT, "scripts", "sync-to-product.mjs"), product, ...more], { env, stdio: "pipe" });
  sync();
  sync("--check");
  const own = JSON.parse(fs.readFileSync(words, "utf8"));
  assert.equal(own.Ready, "Tout est prêt");
  assert.equal(own.Offline, "Hors connexion");
  assert.equal(fs.readFileSync(american, "utf8"), '{ "Colour": "Color" }');
  fs.appendFileSync(path.join(product, "src", "vendor", "brightdesk-printing", "desktop", "print-page.js"), "// changed\n");
  assert.throws(() => sync("--check"));
});

test("page numbers are read the way people write them", () => {
  assert.deepEqual(settings.readPages("", 4), [1, 2, 3, 4]);
  assert.deepEqual(settings.readPages("2", 4), [2]);
  assert.deepEqual(settings.readPages("1, 3-4", 4), [1, 3, 4]);
  assert.deepEqual(settings.readPages("3-", 5), [3, 4, 5]);
  assert.deepEqual(settings.readPages("4-2", 5), [2, 3, 4]);
  assert.deepEqual(settings.readPages("1,1,9", 3), [1]);
});

test("page numbers that make no sense are refused", () => {
  for (const words of ["two", "1;2", "0", "-", "9", "1-2-3"]) assert.equal(settings.readPages(words, 4), null, words);
});

test("odd and even pages can be chosen", () => {
  assert.deepEqual(settings.choosePages({ range: "all" }, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(settings.choosePages({ range: "odd" }, 5), [1, 3, 5]);
  assert.deepEqual(settings.choosePages({ range: "even" }, 5), [2, 4]);
  assert.deepEqual(settings.choosePages({ range: "current", current: 3 }, 5), [3]);
  assert.deepEqual(settings.choosePages({ range: "custom", pages: "2-3" }, 5), [2, 3]);
});

test("several pages share a sheet of paper", () => {
  assert.deepEqual(settings.makeSheets([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(settings.makeSheets([], 2), []);
});

test("choices from the window are checked before they reach the printer", () => {
  assert.equal(settings.readChoices(usual).paper, "A4");
  for (const wrong of [
    { paper: "Wallpaper" },
    { copies: 0 },
    { copies: 1000 },
    { copies: 1.5 },
    { margins: "huge" },
    { sides: "three" },
    { perSheet: 5 },
    { printer: 7 },
    { landscape: "yes" },
  ])
    assert.throws(() => settings.readChoices({ ...settings.DEFAULTS, ...wrong }), /print/i, JSON.stringify(wrong));
});

test("a PDF is made with the same paper, direction and margins as the preview", () => {
  const options = settings.pdfOptions({ ...usual, paper: "Letter", landscape: true, margins: "narrow" }, [1, 2, 4]);
  assert.equal(options.pageSize, "Letter");
  assert.equal(options.landscape, true);
  assert.equal(options.margins.left, 0.5);
  assert.equal(options.pageRanges, "1-2,4");
  assert.equal("pageRanges" in settings.pdfOptions(usual), false);
});

test("one print job carries every choice, and the paper carries the pages and margins", async () => {
  const { handlers, jobs } = service();
  const choices = { ...usual, copies: 3, sides: "long", colour: false, perSheet: 2, landscape: true };
  assert.equal((await handlers["print:send"](choices, [1, 2, 3, 6], 6)).printed, true);
  const [{ paper, count, ...job }] = jobs;
  assert.deepEqual(job, {
    silent: true,
    printBackground: true,
    deviceName: "Office",
    color: false,
    margins: { marginType: "none" },
    landscape: true,
    pagesPerSheet: 2,
    collate: true,
    copies: 3,
    duplexMode: "longEdge",
    pageSize: "A4",
  });
  assert.equal(count, 4);
  assert.equal(paper.pageRanges, "1-3,6");
  assert.equal(paper.margins.top, 1);
});

test("the print window of the computer gets the same paper", async () => {
  const { handlers, jobs } = service();
  await handlers["print:system"]({ ...usual, printer: "" }, [2], 3);
  assert.equal(jobs[0].silent, false);
  assert.equal("deviceName" in jobs[0], false);
  assert.equal(jobs[0].paper.pageRanges, "2");
});

test("a problem from the printer is passed on, and a cancelled job is not called a problem", async () => {
  const broken = service({ answer: [false, "Invalid printer settings"] });
  assert.deepEqual(await broken.handlers["print:send"](usual, [1], 1), { printed: false, cancelled: false, reason: "Invalid printer settings" });
  const stopped = service({ answer: [false, "Print job canceled"] });
  assert.equal((await stopped.handlers["print:send"](usual, [1], 1)).cancelled, true);
});

test("printing needs a printer and at least one page", async () => {
  const { handlers } = service();
  await assert.rejects(() => handlers["print:send"]({ ...usual, printer: "" }, [1], 1), /printer/i);
  await assert.rejects(() => handlers["print:send"](usual, [], 1), /page/i);
  await assert.rejects(() => handlers["print:send"](usual, [2], 1), /page/i);
});

function paperWindow({ ready, answer = [true, ""] }) {
  const seen = { file: null, printed: 0, destroyed: false };
  let asked = 0;
  return {
    seen,
    loadFile: async (file) => {
      seen.file = file;
      seen.text = fs.readFileSync(file, "utf8");
      seen.mode = fs.statSync(file).mode & 0o777;
    },
    once: () => {},
    isDestroyed: () => seen.destroyed,
    destroy: () => {
      seen.destroyed = true;
    },
    webContents: {
      isDestroyed: () => seen.destroyed,
      mainFrame: {
        framesInSubtree: [
          { url: "file:///paper.pdf" },
          { url: "chrome-extension://reader/", executeJavaScript: async () => ready[Math.min(asked++, ready.length - 1)] },
        ],
      },
      print: (_options, done) => {
        seen.printed += 1;
        seen.askedBefore = asked;
        done(...answer);
      },
    },
  };
}

test("paper is printed only when every page is ready, and its file is private and removed", async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "brightdesk-paper-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const window = paperWindow({ ready: [0, 0, 3] });
  assert.deepEqual(await printPaper(Buffer.from("%PDF"), 3, {}, { openWindow: () => window, folder }), { printed: true, reason: "" });
  assert.equal(window.seen.askedBefore, 3);
  assert.equal(window.seen.text, "%PDF");
  if (process.platform !== "win32") assert.equal(window.seen.mode, 0o600);
  assert.equal(window.seen.destroyed, true);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test("paper that never becomes ready is an error, never a blank page", async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "brightdesk-paper-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const window = paperWindow({ ready: [0] });
  await assert.rejects(() => printPaper(Buffer.from("%PDF"), 3, {}, { openWindow: () => window, folder, readyWithin: 150 }), /could not be made ready/);
  assert.equal(window.seen.printed, 0);
  assert.equal(window.seen.destroyed, true);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test("saving as a PDF writes the chosen pages and remembers the file for email", async () => {
  const written = [];
  let remembered = null;
  let paper = null;
  const { handlers } = service({
    showSaveDialog: async () => ({
      canceled: false,
      filePath: "/somewhere/Plan",
    }),
    writeFile: async (file, data) => {
      written.push(file);
      paper = JSON.parse(data);
    },
    rememberPdf: (file) => {
      remembered = file;
    },
  });
  assert.deepEqual(await handlers["print:save-pdf"](usual, [2], 3, "Plan"), {
    canceled: false,
  });
  assert.deepEqual(written, ["/somewhere/Plan.pdf"]);
  assert.equal(remembered, "/somewhere/Plan.pdf");
  assert.equal(paper.pageRanges, "2");
});
