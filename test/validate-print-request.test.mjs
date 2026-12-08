import test from "node:test";
import assert from "node:assert/strict";
import { normalizePrintRequest } from "../src/validate-print-request.mjs";

test("applies safe defaults to a print request", () => {
  assert.deepEqual(normalizePrintRequest({}), {
    orientation: "portrait",
    color: true,
    duplex: "simplex",
    copies: 1,
    printBackground: false,
  });
});

test("preserves the exact printer queue key and supported options", () => {
  assert.deepEqual(normalizePrintRequest({
    printerName: "  OFFICE_PRINTER  ",
    orientation: "landscape",
    color: false,
    duplex: "longEdge",
    copies: 2,
    printBackground: true,
    pageSize: "A4",
    pageRanges: [{ from: 0, to: 2 }],
    margins: { marginType: "custom", top: 10, bottom: 10, left: 8, right: 8 },
  }), {
    printerName: "  OFFICE_PRINTER  ",
    orientation: "landscape",
    color: false,
    duplex: "longEdge",
    copies: 2,
    printBackground: true,
    pageSize: "A4",
    pageRanges: [{ from: 0, to: 2 }],
    margins: { marginType: "custom", top: 10, bottom: 10, left: 8, right: 8 },
  });
});

test("rejects invalid copy counts", () => {
  assert.throws(
    () => normalizePrintRequest({ copies: 0 }),
    { code: "INVALID_PRINT_REQUEST" },
  );
});

test("rejects invalid duplex modes", () => {
  assert.throws(
    () => normalizePrintRequest({ duplex: "automatic" }),
    { code: "INVALID_PRINT_REQUEST" },
  );
});

test("rejects page ranges that run backwards", () => {
  assert.throws(
    () => normalizePrintRequest({ pageRanges: [{ from: 5, to: 2 }] }),
    { code: "INVALID_PRINT_REQUEST" },
  );
});

test("rejects negative custom margins", () => {
  assert.throws(
    () => normalizePrintRequest({
      margins: { marginType: "custom", top: -1, bottom: 0, left: 0, right: 0 },
    }),
    { code: "INVALID_PRINT_REQUEST" },
  );
});


test("preserves an exact operating-system queue key including boundary whitespace", () => {
  assert.deepEqual(normalizePrintRequest({
    printerName: "  Office_Printer  ",
  }), {
    printerName: "  Office_Printer  ",
    orientation: "portrait",
    color: true,
    duplex: "simplex",
    copies: 1,
    printBackground: false,
  });
});
