#!/usr/bin/env node
/* Night Watcher loader resilience gate (GOAT batch 1, 2026-12-23).
 * A shared-lib hiccup must never fully block the game:
 *  - any lib missing -> exactly one automatic reload (sessionStorage loop guard);
 *  - DawnGlyph / DawnFocusLock missing after retry -> local fallbacks, game plays;
 *  - only DawnMap / NWEngine missing -> libErr overlay.
 * Run: node tests/loader.test.js
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const fail = m => { fails++; console.log("FAIL " + m); };
const ok = m => console.log("ok   " + m);
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

// 1. Guard order: retry logic runs before the libErr overlay can show.
const retryAt = html.indexOf("nwLibRetry");
const libErrAt = html.indexOf('$("libErr").classList.add("show")');
if (retryAt > -1 && libErrAt > retryAt) ok("loader retry precedes libErr");
else fail("loader retry must precede libErr overlay");

// 2. libErr blocks only on core libs (map/engine), never glyph/focus-lock.
const guard = html.match(/if\(!window\.DawnMap\|\|!window\.NWEngine\)\{[^}]*libErr/);
if (guard) ok("libErr only for DawnMap/NWEngine");
else fail("libErr guard must check only DawnMap/NWEngine");

// 3. Fallbacks actually work (extract marked block, run it).
const block = html.match(/\/\* nw-fallbacks:start \*\/([\s\S]*?)\/\* nw-fallbacks:end \*\//);
if (!block) { fail("nw-fallbacks block missing"); process.exit(1); }
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(block[1], ctx);
const fb = ctx.window.__nwFallbacks;
if (!fb) { fail("__nwFallbacks not defined"); process.exit(1); }

const glyph = fb.glyph();
if (glyph.get("beast").element) ok("glyph fallback get().element");
else fail("glyph fallback get() must carry element");
if (glyph.name("beast") === "beast") ok("glyph fallback name()");
else fail("glyph fallback name()");
if (/<svg/.test(glyph.svg("beast", { size: 20 }))) ok("glyph fallback svg()");
else fail("glyph fallback svg()");
let drew = false;
const fakeCtx = { save(){}, restore(){}, beginPath(){}, arc(){ drew = true; },
  fill(){}, fillText(){}, set fillStyle(v){}, set font(v){},
  set textAlign(v){}, set textBaseline(v){}, set globalAlpha(v){} };
glyph.draw(fakeCtx, "beast", 10, 10, 40, { color: "#fff", alpha: 0.5 });
if (drew) ok("glyph fallback draw()");
else fail("glyph fallback draw() must paint");

const lock = fb.focusLock().mount(null, {});
lock.roundStart();
if (lock.locked() === true) ok("focus-lock fallback roundStart locks");
else fail("focus-lock fallback roundStart");
lock.roundEnd();
if (lock.locked() === false) ok("focus-lock fallback roundEnd unlocks");
else fail("focus-lock fallback roundEnd");
lock.toggle(); lock.relabel(); lock.destroy();
ok("focus-lock fallback toggle/relabel/destroy no-throw");

// 4. Degraded installs happen before core guard (glyph/focus never reach libErr).
const installAt = html.indexOf("window.__nwFallbacks.glyph()");
if (installAt > -1 && installAt < libErrAt) ok("fallbacks installed before libErr guard");
else fail("fallback install must precede libErr guard");

console.log(fails ? `\n${fails} FAIL` : "\nloader gate green");
process.exit(fails ? 1 : 0);
