#!/usr/bin/env node
/* Saga progress: the player's save survives a win, a loss, a reload and a broken record.
 * Boots the page's own game script (index.html + engine.js) on a stub DOM, with the shared Dawn Save the page loads
 * (live, or from DAWN_LIB_DIR=<dawn-studio>/lib). The record of the old game (nightwatcher-saga-v1) must move over and stay as it was.
 * The route comes from a stub Dawn Map, because progress does not depend on it (tests/check.js plays the real one).
 * Run: node tests/progress.test.js
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const check = (good, m) => { if (!good) fails++; console.log((good ? "ok   " : "FAIL ") + m); };
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
let saveLib = "";
const engine = read("engine.js"), KEY = "nightwatcher.save", OLD = "nightwatcher-saga-v1", DIFF = "nightwatcher-difficulty";
const page = [...read("index.html").matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("var STORE="));
if (!page) { console.log("FAIL the game script is not in index.html"); process.exit(1); }

const DawnMap = {
  TERRAIN: Object.fromEntries(["water", "highland", "rock"].map(k => [k, { build: k === "highland", palette: ["#000", "#111"], names: { en: k } }])),
  rng: seed => { let s = (seed >>> 0) % 2147483646 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; },
  route: (_t, cols, rows) => [[0, rows >> 1], [cols - 1, rows >> 1]],
  cells: ([a, b]) => { const out = []; for (let c = a[0]; c <= b[0]; c++) for (let r = a[1]; r <= b[1]; r++) out.push([c, r]); return out; },
  onUnit: () => ({ speedMul: 1 }), groundsOf: () => [], name: k => k, pill: () => "", legend: () => "", preview: () => "" // the drawing half: qc.js looks at the real one
};
// a stub element: remembers what the page sets, answers every other call with nothing
function element(id) {
  const cls = new Set(), on = {}, own = {
    id, style: {}, dataset: {}, hidden: false, innerHTML: "", textContent: "", clientWidth: 640, clientHeight: 440, scrollTop: 0, children: [], on,
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)) },
    addEventListener: (t, f) => { (on[t] = on[t] || []).push(f); }, setAttribute() {}, removeAttribute() {}, appendChild() {}, focus() {},
    getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], closest: () => null, getContext: () => ({}),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 440 })
  };
  return own;
}
/** One page load. `store` is the phone's localStorage and outlives it. */
function boot(store, query = "") {
  const els = {}, timers = [], $ = id => els[id] || (els[id] = element(id));
  const storage = o => ({ getItem: k => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: k => { delete o[k]; } });
  const w = {
    DawnMap, URL, performance, innerWidth: 640, innerHeight: 900, devicePixelRatio: 1,
    console: { log() {}, warn() {}, error: console.error }, localStorage: storage(store), sessionStorage: storage({ nwLibRetry: "1" }),
    location: { href: "https://nightwatcher.test/" + query, reload() { throw new Error("the page reloaded itself"); } }, history: { replaceState() {} },
    setTimeout: f => timers.push(f), clearTimeout() {}, setInterval() {}, clearInterval() {}, requestAnimationFrame() {}, addEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    document: { documentElement: element("html"), body: element("body"), getElementById: $, querySelector: s => $("q:" + s), querySelectorAll: () => [], createElement: () => element(""), addEventListener() {} }
  };
  w.window = w.self = w;
  vm.createContext(w); vm.runInContext(saveLib, w); vm.runInContext(engine, w); vm.runInContext(page, w);
  const game = () => w.__nw.game();
  return {
    game, stage: () => w.__nw.stage(), mode: () => w.__nw.mode(), $,
    nodes: () => { $("mapBtn").on.click.forEach(f => f({})); return [...$("sagaTrack").innerHTML.matchAll(/class="node([^"]*)" data-n="(\d+)"/g)].map(m => ({ n: +m[2], locked: / locked/.test(m[1]), done: / done/.test(m[1]) })); },
    // the engine's own end event, with the gate the round finished on; the page answers on a timer
    end(win, gate) { const G = game(); timers.length = 0; G.over = true; G.phase = win ? "won" : "lost"; G.gate = gate === undefined ? G.gateMax : gate; G.fx.end(win); timers.splice(0).forEach(f => f()); },
    act(a) { const b = { dataset: { act: a } }; $("endBtns").on.click.forEach(f => f({ target: { closest: () => b } })); }
  };
}
const save = s => JSON.parse(s[KEY] || '{"data":null}').data;
const seeded = (unlocked, stars) => ({ [OLD]: JSON.stringify({ v: 1, unlocked, stars }) });

(async () => {
const SAVE_URL = (read("index.html").match(/https:\/\/dawnstudio\.app\/lib\/(dawn-save\/[^"?]+)/) || [])[1];
saveLib = process.env.DAWN_LIB_DIR ? fs.readFileSync(path.join(process.env.DAWN_LIB_DIR, SAVE_URL), "utf8") : await (await fetch("https://dawnstudio.app/lib/" + SAVE_URL)).text();

// a new player, then a win
let store = {}, p = boot(store);
check(p.stage() === 1 && p.nodes().filter(n => !n.locked).length === 1, "a new player starts on stage 1 with only stage 1 open");
p.end(true, 1);
check(save(store).unlocked === 2 && save(store).stars[1] === 1, "a narrow win saves 1 star and opens stage 2");
p.act("next"); check(p.stage() === 2, "the next button goes to stage 2");
p = boot(store); check(p.stage() === 2, "after a reload the player is on stage 2");
const nodes = p.nodes(); check(nodes.length === 20 && nodes[0].done && !nodes[1].locked && nodes[2].locked, "the map shows stage 1 done, 2 open, 3 locked");

// a loss, and a replay
const before = store[KEY]; p.end(false, 0); check(store[KEY] === before, "a loss changes nothing in the save");
p.act("retry"); check(p.stage() === 2 && p.game().wave === 0 && !p.game().over, "retry deals the same stage again");
store = seeded(6, { 1: 3, 2: 1 });
p = boot(store, "?stage=1"); p.end(true, 1); check(save(store).stars[1] === 3, "a worse replay keeps the best stars");
check(save(store).unlocked === 6, "a replay of an old stage does not lock later ones");
p = boot(store, "?stage=2"); p.end(true); check(save(store).stars[2] === 3, "a better replay raises the stars");

// the ?stage= gate and the end of the chapter
check(boot(seeded(6, {}), "?stage=7").stage() === 6, "?stage= cannot open a locked stage");
check(boot(seeded(6, {}), "?stage=4").stage() === 4, "?stage= opens an unlocked stage");
store = seeded(20, { 19: 2 }); p = boot(store); p.end(true);
check(save(store).stars[20] === 3 && !/data-act="next"/.test(p.$("endBtns").innerHTML), "winning stage 20 saves and offers no next stage");
check(boot(store).stage() === 20, "a finished chapter reopens on stage 20, not on an unbuilt one");

// a record the page cannot use starts a new save instead of a dead page
for (const [what, bad] of [["broken JSON", "{oops"], ["another version", '{"v":2,"unlocked":9,"stars":{}}'], ["no stars", '{"v":1,"unlocked":9}'], ["null", "null"]])
  for (const k of [KEY, OLD]) check(boot({ [k]: bad }).stage() === 1, `${k} with ${what}: starts on stage 1`);

// the shared save: the old record moves over untouched, a damaged save comes back from its backup
store = seeded(6, { 1: 3, 2: 1 }); const was = store[OLD]; p = boot(store, "?stage=6"); p.end(true, 1);
check(save(store).unlocked === 7 && save(store).stars[1] === 3 && save(store).stars[6] === 1 && store[OLD] === was, "the old record moves into the shared save; the old key is not changed");
p = boot(store, "?stage=7"); p.end(true, 1); store[KEY] = "{oops";
check(boot(store).stage() === 7, "a damaged save is restored from its backup");

// difficulty is remembered, an unknown one falls back
check(boot({ [DIFF]: "hell" }).game().gateMax === 10, "the saved difficulty deals the stage");
check(boot({ [DIFF]: "nightmare" }).mode() === "watch", "an unknown difficulty falls back to the standard one");

if (fails) { console.log(`progress: ${fails} failure(s)`); process.exit(1); }
console.log("progress ok");
})().catch(e => { console.error(e); process.exit(1); });
