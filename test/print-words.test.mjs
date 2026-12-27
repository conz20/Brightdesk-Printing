import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const folder = new URL("../desktop/words/", import.meta.url);
const files = fs.readdirSync(folder).sort();
const wordsOf = (file) => JSON.parse(fs.readFileSync(new URL(file, folder), "utf8"));

// A product language without a file here stops scripts/sync-to-product.mjs.
test("the Print page has its words in the 33 languages of the products", () => {
  assert.equal(files.length, 33);
  const expected = Object.keys(wordsOf("fr-FR.json"));
  for (const file of files) {
    const words = wordsOf(file);
    assert.deepEqual(Object.keys(words), expected, file);
    for (const [english, shown] of Object.entries(words)) assert.ok(shown.trim(), `${file}: ${english}`);
  }
});
