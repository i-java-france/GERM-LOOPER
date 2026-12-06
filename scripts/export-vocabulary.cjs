const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "words.js"), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context, { filename: "words.js" });

const vocabulary = context.window.WORT_DUELL_WORDS?.vocabulary;
if (!Array.isArray(vocabulary) || vocabulary.length < 200) {
  throw new Error("Expected at least 200 vocabulary entries from words.js");
}

const normalized = vocabulary.map(({ id, level, topic, de, en, example }) => ({
  id,
  level,
  topic,
  german: de,
  english: en,
  example,
}));

const output = path.join(root, "backend", "data", "vocabulary.json");
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, `${JSON.stringify(normalized, null, 2)}\n`);
process.stdout.write(`Exported ${normalized.length} words to ${path.relative(root, output)}\n`);
