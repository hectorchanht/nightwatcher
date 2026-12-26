#!/usr/bin/env node
/* Visible affordance (conv-676 / conv-677) — static, runs in CI without a browser (tests/qc.js taps the real thing).
 * Fails if: a button gets a look of its own outside the one source (.btn and its variants), or an action behind a
 * long press / right click has no visible button that does the same.
 * Run: node tests/affordance.test.js
 */
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const check = (good, m) => { if (!good) fails++; console.log((good ? "ok   " : "FAIL ") + m); };
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

// components with a shape of their own, not buttons in the .btn sense: a tower card, a saga map node
const OWN = ["tcard", "node"];
const worn = [...html.matchAll(/<button\b[^>]*?\bclass="([^"]*)"/g)].map(m => m[1].split(/\s+/)[0].replace(/^'\+cls\+'$/, "node")); // renderSaga builds its nodes' class in `cls`
const bare = (html.match(/<button\b(?![^>]*\bclass=)[^>]*>/g) || []);
const made = [...html.matchAll(/createElement\("button"\)[^\n]*?\.className="([\w-]+)/g)].map(m => m[1]);
check(worn.length >= 15 && !bare.length, `${worn.length} buttons in the markup, every one has a class` + (bare.length ? ": " + bare[0] : ""));
const odd = [...new Set([...worn, ...made])].filter(c => c !== "btn" && !OWN.includes(c));
check(!odd.length, "every button wears .btn (or is a tower card / map node)" + (odd.length ? " — bespoke: " + odd.join(", ") : ""));
const extra = new Set([...html.matchAll(/<button\b[^>]*?\bclass="btn ([^"']*)"/g)].flatMap(m => m[1].split(/\s+/)));
const painted = [...extra].filter(c => new RegExp(`(^|[\\s,}])\\.${c}(\\[[^\\]]*\\])?\\{[^}]*\\b(background|border(-color)?|box-shadow):`, "m").test(html));
check(!painted.length, "variants are painted as .btn.<name>, not as a class alone" + (painted.length ? ": " + painted.join(", ") : ""));

const at = (re, from = 0) => { const i = html.slice(from).search(re); return i < 0 ? -1 : from + i; };
const held = [...html.matchAll(/(?<!function )longPress\(\w+,function\(\)\{(\w+)\(/g)].map(m => m[1]);
check(held.length > 0, `long-press actions found: ${held.join(", ")}`);
for (const fn of new Set(held)) {
  const ids = [...html.matchAll(/\$\("(\w+)"\)\.addEventListener\("click",function\(\w*\)\{([^\n]*)/g)].filter(m => m[2].includes(fn + "(")).map(m => m[1]);
  const shown = ids.filter(id => { const i = at(new RegExp(`<button\\b[^>]*\\bid="${id}"`)); return i > 0 && !/\bhidden\b/.test(html.slice(i, html.indexOf(">", i))) && html.slice(i, html.indexOf("</button>", i)).includes("data-g="); });
  check(shown.length > 0, `${fn} (long press) also has a visible icon button${shown.length ? ": #" + shown.join(", #") : ""}`);
}
if (fails) { console.log(`affordance: ${fails} failure(s)`); process.exit(1); }
console.log("affordance ok");
