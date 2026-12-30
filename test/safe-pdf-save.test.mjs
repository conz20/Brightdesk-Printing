// Saving a PDF from the Print page must leave the last saved PDF whole when the save stops part way
// (Brightdesk OF-005). Each test stops the save at one step on the way to the disk.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const { writeFileSafely } = require("../desktop/safe-save.js");
const { createPrintService } = require("../desktop/print-service.js");
const settings = require("../desktop/print-settings.js");

const GOOD = "%PDF-1.7 the last saved pages\n";

async function folderWithSavedFile(name = "plan.pdf") {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "brightdesk-safe-pdf-"));
  const filePath = path.join(directory, name);
  await fs.writeFile(filePath, GOOD);
  return { directory, filePath };
}

// The real file system, with one step made to fail like a full disk or a stopped program.
function stopAt(step) {
  const stopped = Object.assign(new Error(`stopped at ${step}`), { code: "EIO" });
  return {
    ...fs,
    async open(target, flags, mode) {
      if (step === "open" && flags === "wx") throw stopped;
      const handle = await fs.open(target, flags, mode);
      if (flags !== "wx") return handle;
      let written = 0;
      return {
        async write(buffer, offset, length, position) {
          if (step === "write" && written > 0) throw stopped;
          const part = step === "write" ? Math.max(1, Math.floor(length / 2)) : length;
          const result = await handle.write(buffer, offset, part, position);
          written += result.bytesWritten;
          return result;
        },
        async sync() {
          if (step === "sync") throw stopped;
          return handle.sync();
        },
        close: () => handle.close(),
      };
    },
    async rename(from, to) {
      if (step === "rename") throw stopped;
      return fs.rename(from, to);
    },
  };
}

for (const step of ["open", "write", "sync", "rename"]) {
  test(`a save stopped at ${step} keeps the last saved file whole and leaves nothing behind`, async () => {
    const { directory, filePath } = await folderWithSavedFile();
    try {
      await assert.rejects(writeFileSafely(filePath, "%PDF new pages that never finished ".repeat(500), stopAt(step)), /stopped at/);
      assert.equal(await fs.readFile(filePath, "utf8"), GOOD);
      assert.deepEqual(await fs.readdir(directory), ["plan.pdf"]);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
}

test("a large file is written whole, even when the disk takes it in pieces", async () => {
  const { directory, filePath } = await folderWithSavedFile();
  const big = Buffer.alloc(3 * 1024 * 1024, 7);
  const pieces = {
    ...fs,
    async open(target, flags, mode) {
      const handle = await fs.open(target, flags, mode);
      if (flags !== "wx") return handle;
      return {
        write: (buffer, offset, length, position) => handle.write(buffer, offset, Math.min(length, 4096), position),
        sync: () => handle.sync(),
        close: () => handle.close(),
      };
    },
  };
  try {
    await writeFileSafely(filePath, big, pieces);
    assert.ok((await fs.readFile(filePath)).equals(big));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("a save still works where a folder cannot be flushed, as on Windows", async () => {
  const { directory, filePath } = await folderWithSavedFile();
  const noFolderFlush = {
    ...fs,
    async open(target, flags, mode) {
      if (flags === "r") throw Object.assign(new Error("EISDIR"), { code: "EISDIR" });
      return fs.open(target, flags, mode);
    },
  };
  try {
    await writeFileSafely(filePath, "%PDF saved\n", noFolderFlush);
    assert.equal(await fs.readFile(filePath, "utf8"), "%PDF saved\n");
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("a save only goes to a full path, and only text or bytes are saved", async () => {
  await assert.rejects(writeFileSafely("plan.pdf", "x"), /full path/);
  await assert.rejects(writeFileSafely(path.join(os.tmpdir(), "x.pdf"), { pages: 1 }), /text or bytes/);
});

function service(filePath, pdf) {
  const handlers = {};
  const remembered = [];
  createPrintService({
    handle: (channel, action) => {
      handlers[channel] = action;
    },
    getWindow: () => ({ webContents: { getPrintersAsync: async () => [{ name: "Office" }], printToPDF: pdf } }),
    showSaveDialog: async () => ({ canceled: false, filePath }),
    rememberPdf: (file) => remembered.push(file),
    platform: "linux",
    readStates: async () => ({ defaultName: "Office", printers: new Map() }),
  });
  return { handlers, remembered };
}

test("Save as PDF on the Print page uses the safe save by itself", async () => {
  const { directory, filePath } = await folderWithSavedFile();
  const usual = { ...settings.DEFAULTS, printer: "Office" };
  try {
    // A second name for the same old file shows whether the old file was written over in place:
    // a safe save gives the name to a new file, so the second name still holds the old pages.
    const witness = path.join(directory, "witness.pdf");
    await fs.link(filePath, witness);
    const { handlers, remembered } = service(filePath, async () => Buffer.from("%PDF new pages\n"));
    assert.deepEqual(await handlers["print:save-pdf"](usual, [1], 1, "Plan"), { canceled: false });
    assert.equal(await fs.readFile(filePath, "utf8"), "%PDF new pages\n");
    assert.equal(await fs.readFile(witness, "utf8"), GOOD);
    assert.deepEqual(remembered, [filePath]);
    await fs.rm(witness);
    assert.deepEqual(await fs.readdir(directory), ["plan.pdf"]);

    // A folder in the way of the chosen name makes the last step fail on every system.
    const blocked = path.join(directory, "blocked.pdf");
    await fs.mkdir(blocked);
    await fs.writeFile(path.join(blocked, "inside.txt"), "keep");
    const second = service(blocked, async () => Buffer.from("%PDF other\n"));
    await assert.rejects(second.handlers["print:save-pdf"](usual, [1], 1, "Blocked"));
    assert.equal(await fs.readFile(path.join(blocked, "inside.txt"), "utf8"), "keep");
    assert.deepEqual(second.remembered, []);
    assert.deepEqual((await fs.readdir(directory)).sort(), ["blocked.pdf", "plan.pdf"]);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
