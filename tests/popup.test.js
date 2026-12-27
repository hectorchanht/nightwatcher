#!/usr/bin/env node
/* Popups close on a press outside them (conv-679) — runs in CI without a browser (tests/qc.js --pop presses the real page).
 * Fails if: an overlay in the markup is neither dismissable nor marked data-must-answer, or the one handler closes on
 * a press that did not both start and end outside the box, or closes past the popup's own close button.
 * Run: node tests/popup.test.js
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const check = (good, m) => { if (!good) fails++; console.log((good ? "ok   " : "FAIL ") + m); };
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const MUST = ["overlay", "libErr"]; // the stage result and the dead-libs screen: nothing behind them to go back to

const block = (html.match(/\/\* nw-light-dismiss:start[\s\S]*?\*\/([\s\S]*?)\/\* nw-light-dismiss:end \*\//) || [])[1];
check(!!block, "the light-dismiss block is in the page");
// a tiny page: every overlay, its box, its close button; `under` is what sits below the pointer
const on = {}, els = {};
const $ = id => els[id] || (els[id] = { id, clicks: 0, click() { this.clicks++; } });
let under = null;
const ctx = { $, document: { addEventListener: (t, f) => { (on[t] = on[t] || []).push(f); }, elementFromPoint: () => under } };
if (block) vm.runInNewContext(block + "\n;this.CLOSE_BTN=CLOSE_BTN;", ctx);
const map = ctx.CLOSE_BTN || {};
const press = (down, up, target) => { under = up; for (const f of on.pointerdown || []) f({ target: down }); for (const f of on.click || []) f({ target, clientX: 5, clientY: 5 }); };

const tags = [...html.matchAll(/<div class="overlay[^"]*" id="(\w+)"[^>]*>/g)];
check(tags.length >= 6, `${tags.length} overlays in the markup`);
for (const [tag, id] of tags) {
  const why = (tag.match(/data-must-answer="([^"]*)"/) || [])[1];
  const ov = $(id), box = { id: id + " box" };
  if (MUST.includes(id)) {
    check((why || "").split(/\s+/).length >= 3 && !map[id], `#${id} must be answered: "${why || ""}"`);
    press(ov, ov, ov);
    continue;
  }
  const btn = map[id] && $(map[id]);
  check(!why && !!btn && html.includes(`id="${map[id]}"`) && html.includes(`$("${map[id]}").addEventListener("click"`), `#${id} closes through its own button #${map[id]}`);
  if (!btn) continue;
  press(box, box, box); check(btn.clicks === 0, `#${id}: a press inside keeps it open`);
  press(box, ov, ov); check(btn.clicks === 0, `#${id}: a drag from inside to outside keeps it open`);
  press(ov, box, ov); check(btn.clicks === 0, `#${id}: a drag from outside to inside keeps it open`);
  press({ id: "card" }, ov, ov); check(btn.clicks === 0, `#${id}: the press that opened it does not close it`);
  press(ov, ov, ov); check(btn.clicks === 1, `#${id}: a press outside closes it`);
}
if (fails) { console.log(`popup: ${fails} failure(s)`); process.exit(1); }
console.log("popup ok");
