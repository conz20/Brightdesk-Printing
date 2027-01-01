"use strict";

// Installs a finished Brightdesk product the way a customer does, opens a template in it, prints it, and compares the paper with
// the PDF that the same product saves. Meant for a clean checking computer with the printer of printer-cups.sh or printer-windows.ps1.
//
// usage: node installed.js <folder with the installers>
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { alike, lookCode, soften } = require("./paper");

const folder = path.resolve(process.argv[2] || "installers");
const PRINTER = process.env.BRIGHTDESK_CHECK_PRINTER || "Brightdesk_Check";
const PAPER = path.resolve(
  process.env.BRIGHTDESK_CHECK_PAPER || path.join(__dirname, "paper"),
);
const RESULTS = path.resolve(
  process.env.BRIGHTDESK_CHECK_RESULTS || path.join(__dirname, "results"),
);
const isWindows = process.platform === "win32";
const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));
const run = (command, args, options = {}) =>
  execFileSync(command, args, { stdio: "inherit", ...options });
const admin = (command, ...args) =>
  process.getuid() === 0
    ? run(command, args)
    : run("sudo", ["-n", command, ...args]);

async function until(what, look, seconds = 60) {
  const end = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < end) {
    try {
      last = await look();
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await wait(250);
  }
  throw new Error(
    `Waited too long for ${what}. Last answer: ${JSON.stringify(last)}`,
  );
}

/* the installer */
function installer(ending) {
  const found = fs.readdirSync(folder).filter((name) => name.endsWith(ending));
  assert.equal(
    found.length,
    1,
    `Expected one ${ending} installer, found ${found.length}`,
  );
  return path.join(folder, found[0]);
}

const ways = {
  win32() {
    const home = path.join(process.env.RUNNER_TEMP || os.tmpdir(), "BrightdeskInstalled");
    // Windows reads everything after /D= as the folder, so it comes last and without quote marks.
    run(installer(".exe"), ["/S", "/currentuser", `/D=${home}`], {
      windowsVerbatimArguments: true,
    });
    const programs = fs
      .readdirSync(home)
      .filter((name) => name.endsWith(".exe"));
    const remover = programs.find((name) => /^Uninstall /i.test(name));
    const program = programs.find((name) => /^Brightdesk /i.test(name));
    assert.ok(
      program && remover,
      `The installer put this in place: ${programs}`,
    );
    return {
      program: path.join(home, program),
      uninstall: () => run(path.join(home, remover), ["/S", "/currentuser"]),
    };
  },
  darwin() {
    const mount = fs.mkdtempSync(path.join(os.tmpdir(), "brightdesk-disk-"));
    run(
      "hdiutil",
      [
        "attach",
        "-nobrowse",
        "-readonly",
        "-mountpoint",
        mount,
        installer(".dmg"),
      ],
      {
        input: "Y\n",
        env: { ...process.env, PAGER: "cat" },
        stdio: ["pipe", "ignore", "inherit"],
      },
    );
    const name = fs.readdirSync(mount).find((item) => item.endsWith(".app"));
    const bundle = path.join("/Applications", name);
    admin("ditto", path.join(mount, name), bundle);
    run("hdiutil", ["detach", mount, "-force"], { stdio: "ignore" });
    return {
      program: path.join(bundle, "Contents", "MacOS", name.slice(0, -4)),
      uninstall: () => admin("rm", "-rf", bundle),
    };
  },
  linux() {
    const deb = installer(".deb");
    const name = execFileSync("dpkg-deb", ["-f", deb, "Package"], {
      encoding: "utf8",
    }).trim();
    admin("apt-get", "install", "-y", "-qq", deb);
    const entry = execFileSync("dpkg", ["-L", name], { encoding: "utf8" })
      .split("\n")
      .find((item) => /\/usr\/share\/applications\/.+\.desktop$/.test(item));
    const start = fs
      .readFileSync(entry, "utf8")
      .match(/^Exec=(?:"([^"]+)"|(\S+))/m);
    return {
      program: start[1] || start[2],
      uninstall: () => admin("apt-get", "remove", "-y", "-qq", name),
    };
  },
};

/* the window of the product */
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

const targets = async (port) =>
  (await fetch(`http://127.0.0.1:${port}/json/list`)).json();

async function connect(port, type, match) {
  const target = await until(`the ${type} ${match}`, async () =>
    (await targets(port)).find(
      (item) => item.type === type && match.test(item.url),
    ),
  );
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const waiting = new Map();
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("The program does not answer"));
  });
  socket.onmessage = ({ data }) => {
    const answer = JSON.parse(data);
    waiting.get(answer.id)?.(answer);
    waiting.delete(answer.id);
  };
  let count = 0;
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = (count += 1);
      const timer = setTimeout(
        () => reject(new Error(`${method} had no answer`)),
        90_000,
      );
      waiting.set(id, (answer) => {
        clearTimeout(timer);
        resolve(answer.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (code) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression: `(async () => { const wait = time => new Promise(resolve => setTimeout(resolve, time)); ${code} })()`,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (exceptionDetails)
      throw new Error(
        exceptionDetails.exception?.description || exceptionDetails.text,
      );
    return result.value;
  };
  return { send, evaluate, close: () => socket.close() };
}

/* the paper */
function wholePdf(file) {
  try {
    const bytes = fs.readFileSync(file);
    return bytes.subarray(0, 5).toString() === "%PDF-" &&
      bytes.subarray(-64).toString("latin1").includes("%%EOF")
      ? bytes
      : null;
  } catch {
    // It is still being written.
    return null;
  }
}

const paperNow = () =>
  fs
    .readdirSync(PAPER)
    .map((name) => wholePdf(path.join(PAPER, name)))
    .find(Boolean);

async function comparePaper(look, printed, saved) {
  const wanted = (await look(saved)).map(soften);
  let best = null;
  // Many printers take the paper upright and get the picture turned, to one side or the other.
  for (const rotation of [0, 90, 270]) {
    const pages = (await look(printed, rotation)).map(soften);
    // CUPS prints the last page first when paper lands face up, so that the stack is in order.
    for (const order of isWindows ? [pages] : [pages, pages.toReversed()]) {
      const likeness = wanted.map((page, index) =>
        order[index] ? Number(alike(order[index], page).toFixed(2)) : 0,
      );
      const lowest = Math.min(...likeness);
      if (!best || lowest > best.lowest)
        best = {
          rotation,
          reversed: order !== pages,
          pages: pages.length,
          wanted: wanted.length,
          lowest,
          likeness,
        };
    }
  }
  return best;
}

async function use(program, facts) {
  const profile = fs.mkdtempSync(
    path.join(os.tmpdir(), "brightdesk-customer-"),
  );
  const [view, node] = [await freePort(), await freePort()];
  const env = { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  const log = fs.openSync(path.join(RESULTS, "program.log"), "w");
  const child = spawn(
    program,
    [
      `--remote-debugging-port=${view}`,
      `--inspect=127.0.0.1:${node}`,
      `--user-data-dir=${profile}`,
      ...(process.env.BRIGHTDESK_CHECK_MORE || "").split(" ").filter(Boolean),
    ],
    { env, stdio: ["ignore", log, log] },
  );
  try {
    const main = await connect(node, "node", /./);
    // A computer can be slow, and the program answers before it has read its own first file.
    await until("the program to start", () =>
      main.evaluate(
        "return Boolean(process.mainModule?.require('electron').app.isReady());",
      ),
    );
    facts.product = await main.evaluate(
      "const { app } = process.mainModule.require('electron'); return { name: app.getName(), version: app.getVersion(), installed: app.isPackaged };",
    );
    assert.equal(facts.product.installed, true);

    const first = await until("the first window", async () =>
      (await targets(view)).find(
        (item) => item.type === "page" && /(terms|index)\.html/.test(item.url),
      ),
    );
    if (/terms\.html/.test(first.url)) {
      const terms = await connect(view, "page", /terms\.html/);
      await wait(1500);
      await terms.evaluate(`
        for (const part of document.querySelectorAll('*')) if (part.scrollHeight > part.clientHeight) { part.scrollTop = part.scrollHeight; part.dispatchEvent(new Event('scroll')); }
        const tick = document.querySelector('input[type=checkbox]');
        if (tick && !tick.checked) tick.click();
        await wait(300);
        setTimeout(() => document.getElementById('accept').click(), 100);`);
      terms.close();
    }

    const window = await connect(view, "page", /index\.html/);
    const picture = async (name) =>
      fs.writeFileSync(
        path.join(RESULTS, `${name}.png`),
        Buffer.from(
          (await window.send("Page.captureScreenshot", { format: "png" })).data,
          "base64",
        ),
      );
    try {
      await until("the templates", () =>
        window.evaluate(
          "return document.querySelectorAll('.bd-tpl-card').length > 0;",
        ),
      );
      await wait(2500);
      facts.template = await window.evaluate(`
        const seen = part => part.getBoundingClientRect().height > 0;
        const more = [...document.querySelectorAll('.bd-tpl-more')].find(seen);
        if (more) { more.click(); await wait(1000); }
        const card = [...document.querySelectorAll('.bd-tpl-card')].find(part => seen(part) && !part.closest('.bd-tpl-new'));
        card.click();
        await wait(900);
        const tick = document.querySelector('.bd-tpl-words input[type=checkbox]');
        if (tick && !tick.checked) tick.click();
        document.querySelector('.bd-tpl-go').click();
        await wait(3000);
        return card.querySelector('b')?.textContent;`);

      const modifiers = process.platform === "darwin" ? 4 : 2;
      const pressP = async () => {
        for (const type of ["rawKeyDown", "keyUp"])
          await window.send("Input.dispatchKeyEvent", {
            type,
            key: "p",
            code: "KeyP",
            windowsVirtualKeyCode: 80,
            modifiers,
          });
        await wait(1500);
        return window.evaluate(
          "return Boolean(document.querySelector('.bd-print-go'));",
        );
      };
      await until("the Print page", pressP, 20);
      const ready = () =>
        until("the preview", () =>
          window.evaluate(
            "const desk = document.querySelector('.bd-print-desk'); return !desk.hasAttribute('aria-busy') && Boolean(desk.querySelector('canvas')) && !document.querySelector('.bd-print-go').disabled;",
          ),
        );
      const print = async () => {
        await ready();
        await window.evaluate(
          "document.querySelector('.bd-print-go').click(); await wait(300);",
        );
        return until("an answer", async () => {
          const said = await window.evaluate(
            "return document.querySelector('.bd-print-said').textContent;",
          );
          return said && !said.startsWith("Sending") ? said : null;
        });
      };

      await ready();
      // The page opens before the computer has told which printers it has. How long that takes is part of the answer.
      const opened = Date.now();
      const shown = () =>
        window.evaluate(
          "return document.querySelector('[data-choice=Printer]').textContent;",
        );
      facts.printerAtFirst = await shown();
      await until(
        "the printer on the Print page",
        async () => (facts.printer = await shown()).includes(PRINTER),
      ).catch(() => {});
      facts.printerAfter = `${((Date.now() - opened) / 1000).toFixed(1)} s`;
      await ready();
      await picture("print-page");
      assert.ok(
        facts.printer.includes(PRINTER),
        `The Print page shows ${facts.printer}`,
      );
      assert.equal(await print(), "Sent to the printer.");
      const printed = await until("the paper", paperNow, 120);
      fs.writeFileSync(path.join(RESULTS, "printed.pdf"), printed);

      const savedAs = path.join(RESULTS, "saved.pdf");
      await main.evaluate(
        `process.mainModule.require('electron').dialog.showSaveDialog = async () => ({ canceled: false, filePath: ${JSON.stringify(savedAs)} });`,
      );
      await window.evaluate(`
        document.querySelector('[data-choice="Printer"]').click();
        await wait(400);
        [...document.querySelectorAll('.bd-print-menu button')].find(button => button.textContent.includes('Save as PDF')).click();
        await wait(1000);`);
      assert.equal(await print(), "PDF saved.");

      facts.paper = await comparePaper(
        (bytes, rotation) => window.evaluate(lookCode(bytes, rotation)),
        printed,
        fs.readFileSync(savedAs),
      );
      assert.equal(
        facts.paper.pages,
        facts.paper.wanted,
        `${facts.paper.pages} pages came out, not ${facts.paper.wanted}`,
      );
      // Tried with the ten products on Linux: the right document gives 0.6 or more, another document less than 0.3.
      assert.ok(
        facts.paper.lowest >= 0.45,
        `The paper does not look like the document: ${facts.paper.likeness}`,
      );
    } catch (error) {
      await picture("problem").catch(() => {});
      throw error;
    }
  } finally {
    // On Windows the helpers of a program go on without it, and then its files cannot be removed.
    if (isWindows) spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"]);
    else child.kill();
    await wait(3000);
  }
}

(async () => {
  fs.mkdirSync(PAPER, { recursive: true });
  fs.mkdirSync(RESULTS, { recursive: true });
  const facts = {
    system: `${os.type()} ${os.release()} ${process.arch}`,
    printer: PRINTER,
  };
  let uninstall = null;
  try {
    const installed = ways[process.platform]();
    uninstall = installed.uninstall;
    await use(installed.program, facts);
    uninstall();
    await until(
      "the program to be gone",
      () => !fs.existsSync(installed.program),
    );
    facts.passed = true;
  } catch (error) {
    facts.problem = error.message;
  }
  fs.writeFileSync(
    path.join(RESULTS, "installed.json"),
    `${JSON.stringify(facts, null, 2)}\n`,
  );
  console.log(`${facts.passed ? "PASS" : "FAIL"}  ${JSON.stringify(facts)}`);
  process.exit(facts.passed ? 0 : 1);
})();
