"use strict";

// Looks at paper the way a person does: by what can be seen on it. Windows draws letters as shapes, so its paper has no words to read.
const CELL = 6;

// Runs in the window, which has the PDF reader. Answers the size of each page in points, where its ink begins, and how much ink each small square has.
const lookCode = (bytes, rotation = 0) => `
  const tools = await import(new URL('frame/pdfjs/pdf.min.mjs', document.baseURI).href);
  tools.GlobalWorkerOptions.workerSrc = new URL('frame/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
  const data = Uint8Array.from(atob(${JSON.stringify(Buffer.from(bytes).toString("base64"))}), letter => letter.charCodeAt(0));
  const file = await tools.getDocument({ data, isEvalSupported: false }).promise;
  const pages = [];
  for (let number = 1; number <= file.numPages; number += 1) {
    const page = await file.getPage(number);
    const viewport = page.getViewport({ scale: 1, rotation: ${rotation} });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const { width, height } = canvas;
    const dots = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    const across = Math.ceil(width / ${CELL});
    const ink = Array(across * Math.ceil(height / ${CELL})).fill(0);
    let left = null;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const dark = 255 - dots[(y * width + x) * 4 + 1];
        if (dark < 40) continue;
        ink[Math.floor(y / ${CELL}) * across + Math.floor(x / ${CELL})] += dark;
        if (left === null || x < left) left = x;
      }
    }
    pages.push({ width, height, left, ink });
  }
  await file.loadingTask.destroy();
  return pages;`;

// 1 is the same picture, 0 has nothing in common. Pages without ink are never alike.
function alike(one, two) {
  if (one.ink.length !== two.ink.length) return 0;
  let shared = 0;
  let all = 0;
  one.ink.forEach((dark, index) => {
    shared += Math.min(dark, two.ink[index]);
    all += Math.max(dark, two.ink[index]);
  });
  return all ? shared / all : 0;
}

// Spreads the ink of each small square over its neighbours. A printer driver can move a thin line by a hair's width, into the next square.
function soften(page) {
  const across = Math.ceil(page.width / CELL);
  const down = page.ink.length / across;
  const ink = page.ink.map((_, index) => {
    const [x, y] = [index % across, Math.floor(index / across)];
    let sum = 0;
    for (let row = Math.max(0, y - 1); row <= Math.min(down - 1, y + 1); row += 1)
      for (let column = Math.max(0, x - 1); column <= Math.min(across - 1, x + 1); column += 1) sum += page.ink[row * across + column];
    return sum;
  });
  return { ...page, ink };
}

// Which page of the preview each printed page shows. Null when it looks like none of them.
function recognise(printed, preview) {
  return printed.map((page) => {
    const scores = preview.map((shown) => alike(page, shown));
    const best = Math.max(...scores);
    return best >= 0.75 ? scores.indexOf(best) + 1 : null;
  });
}

module.exports = { alike, lookCode, recognise, soften };
