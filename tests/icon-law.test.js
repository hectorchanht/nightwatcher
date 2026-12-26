#!/usr/bin/env node
/* Game icon law (conv-1771) — static half, runs in CI without a browser (tests/qc.js is the rendered half).
 * Fails if: a removed word comes back on the battle face or the menu; a diamond stands for jade again; an icon
 * button loses its aria-label; or the page uses a glyph id the shared Dawn Glyph lib does not have (a blank button).
 * Run: node tests/icon-law.test.js
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const check = (good, m) => { if (!good) fails++; console.log((good ? "ok   " : "FAIL ") + m); };
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); if (i < 0 || j < 0) throw new Error("marker gone: " + a); return html.slice(i, j); };

const face = cut('<div class="wrap">', '<div class="overlay" id="menuOv">');
check(!/data-i="/.test(face), "battle face markup carries no text key");
const menu = cut('<div class="overlay" id="menuOv">', '<div class="overlay" id="waveOv">');
const keys = [...menu.matchAll(/<(\w+)[^>]*data-i="(\w+)"[^>]*>/g)].filter(m => m[1] !== "h2" && !/data-design-lint="skip"/.test(m[0])).map(m => m[2]);
check(keys.length === 0, "menu markup carries no text key outside its title and the consent line" + (keys.length ? ": " + keys : ""));
check((menu.match(/data-design-lint="skip"/g) || []).length === 1, "exactly one text on record as an exception (analytics consent)");
check(!/[◆◇♦💎]/u.test(html), "no diamond stands for jade");
const texts = [...html.matchAll(/addText\((?:[^()]|\([^()]*\))*\)/g)].map(m => m[0]).filter(m => /\bt\("/.test(m));
check(texts.length === 0, "no translated words painted on the canvas" + (texts.length ? ": " + texts[0] : ""));
for (const id of ["pauseBtn", "speedBtn", "undoBtn", "infoBtn", "closeSheetBtn", "sagaClose", "restartBtn", "menuCloseBtn", "mapBtn", "menuBtn", "startBtn", "upBtn", "sellBtn", "cardInfoBtn"])
  check(new RegExp(`\\$\\("${id}"\\)\\.setAttribute\\("aria-label"|\\["${id}","\\w+"\\]`).test(html), `${id} keeps its words as aria-label`);

(async () => {
  const src = (html.match(/https:\/\/dawnstudio\.app\/lib\/dawn-glyph\/[^"]+/) || [])[0];
  const code = process.env.DAWN_LIB_DIR ? fs.readFileSync(path.join(process.env.DAWN_LIB_DIR, "dawn-glyph/v1/dawn-glyph.js"), "utf8") : await (await fetch(src)).text();
  const module = { exports: {} }; vm.runInNewContext(code, { module, exports: module.exports });
  const used = new Set([...html.matchAll(/data-g="([\w-]+)"/g), ...html.matchAll(/\b(?:svg|glyph)\("([\w-]+)"/g), ...html.matchAll(/V\.paused\?"(\w+)":"(\w+)"/g)].flatMap(m => m.slice(1)).filter(id => id && !id.endsWith("-") && id !== "true" && id !== "false"));
  const gone = [...used].filter(id => !module.exports.has(id));
  check(used.size > 15 && gone.length === 0, `${used.size} glyph ids used by the page exist in the shared lib` + (gone.length ? " — missing: " + gone : ""));
  if (fails) { console.log(`icon law: ${fails} failure(s)`); process.exit(1); }
  console.log("icon law ok");
})().catch(e => { console.log("FAIL " + e.message); process.exit(1); });
