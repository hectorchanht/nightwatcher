#!/usr/bin/env node
/* Night Watcher phone QC in headless Chrome (CDP, touch input). Exit 1 on failure.
 *   node tests/qc.js [url] [--shots <dir>]
 * url defaults to a local static server on this folder (shared libs still load from dawnstudio.app).
 * Checks the v2 acceptance list at 360x740 and 390x844:
 *   board >= 55% of viewport height, >= 16x11 cells, no redeem form / multiplier on the battle face,
 *   monsters drawn as glyphs (no text labels), 3 towers + a wave = zero upgrade sheets,
 *   an explicit tap on a placed tower opens it as a bottom sheet clear of the board centre,
 *   first wave playable from load with no blocking pop-up, saga map + ?stage= gate.
 */
"use strict";
const { spawn } = require("child_process"), http = require("http"), fs = require("fs"), path = require("path"), os = require("os");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const args = process.argv.slice(2), shotDir = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null;
let url = args.find(a => /^https?:/.test(a));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const INJECTED = [];
let fails = 0; const fail = m => { fails++; console.log("FAIL " + m); }, ok = m => console.log("ok   " + m);

function serve() {
  const root = path.join(__dirname, "..");
  const types = { ".html": "text/html", ".js": "application/javascript", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
  const srv = http.createServer((q, s) => {
    const p = path.join(root, decodeURIComponent(q.url.split("?")[0]).replace(/^\/$/, "/index.html"));
    if (!p.startsWith(root) || !fs.existsSync(p)) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(s);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv)));
}

async function cdp(port) {
  let list; for (let i = 0; i < 50; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.find(t => t.type === "page")) break; } catch (e) {} await sleep(200); }
  const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener("open", r, { once: true }));
  let id = 0; const pend = new Map(), logs = [];
  ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") logs.push("exception: " + m.params.exceptionDetails.text + " " + ((m.params.exceptionDetails.exception || {}).description || "")); else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") logs.push("console.error: " + m.params.args.map(a => a.value || a.description).join(" ")); });
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; const tm = setTimeout(() => rej(new Error("timeout " + method)), 15000); pend.set(n, m => { clearTimeout(tm); m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(expr.slice(0, 60) + " -> " + (r.exceptionDetails.exception || {}).description); return r.result.value; };
  return { send, ev, logs, close: () => ws.close() };
}

async function tap(c, x, y) {
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await sleep(40);
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(80);
}

async function run(c, base, vw, vh) {
  const tag = `${vw}x${vh}`;
  await c.send("Emulation.setDeviceMetricsOverride", { width: vw, height: vh, deviceScaleFactor: 2, mobile: true });
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  // fresh player; record every string the board canvas draws
  const added = await c.send("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.removeItem('nightwatcher-saga-v1')}catch(e){};window.__drawn=new Set();(function(f){CanvasRenderingContext2D.prototype.fillText=function(s){window.__drawn.add(String(s));return f.apply(this,arguments)}})(CanvasRenderingContext2D.prototype.fillText);" });
  INJECTED.push(added.identifier);
  await c.send("Page.navigate", { url: base });
  for (let i = 0; i < 60; i++) { await sleep(200); if (await c.ev("!!(window.__nw&&(window.__nw.libError||window.__nw.game&&window.__nw.game()))")) break; }
  if (await c.ev("!!(window.__nw&&window.__nw.libError)")) { fail(`${tag}: shared libs failed to load`); return; }
  await sleep(2400); // title banner fades

  const L = await c.ev(`(()=>{const f=document.getElementById('boardFrame').getBoundingClientRect(),G=__nw.game();
    const vis=id=>{const e=document.getElementById(id);if(!e)return false;const r=e.getBoundingClientRect();return !!(e.offsetParent)&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight};
    return {fh:f.height,fw:f.width,ft:f.top,fb:f.bottom,vh:innerHeight,vw:innerWidth,cols:G.cols,rows:G.rows,cell:__nw.cell,redeem:vis('dawnRedeem'),redeemExists:!!document.getElementById('dawnRedeem'),
      redeemInMenu:!!(document.getElementById('dawnRedeem')&&document.getElementById('menuSheet').contains(document.getElementById('dawnRedeem'))),
      mult:/倍率|HP ×|体力 ×|체력 ×/.test(document.body.innerText),scrollW:document.documentElement.scrollWidth,overlays:[...document.querySelectorAll('.overlay.show')].map(o=>o.id)}})()`);
  const ratio = L.fh / L.vh;
  (ratio >= 0.55 ? ok : fail)(`${tag}: board ${Math.round(L.fw)}x${Math.round(L.fh)}px = ${(ratio * 100).toFixed(1)}% of viewport height (>=55%), ${L.cols}x${L.rows} cells @${L.cell}px`);
  if (L.cols * L.rows < 16 * 11) fail(`${tag}: board only ${L.cols}x${L.rows}`);
  if (Math.abs(L.fw - (L.cell * L.cols + 4)) > 1 || Math.abs(L.fh - (L.cell * L.rows + 4)) > 1) fail(`${tag}: board box not whole square cells (stretch)`);
  if (L.scrollW > L.vw + 1) fail(`${tag}: horizontal scroll ${L.scrollW} > ${L.vw}`);
  if (!L.redeemExists) fail(`${tag}: redeem block missing entirely`); else if (L.redeem) fail(`${tag}: redeem form visible on the battle face`); else if (!L.redeemInMenu) fail(`${tag}: redeem block not inside the menu`); else ok(`${tag}: redeem code lives in the menu, not on the battle face`);
  if (L.mult) fail(`${tag}: HP multiplier shown on the main screen`);
  if (L.overlays.length) fail(`${tag}: overlay open at start: ${L.overlays}`);
  if (shotDir) { const s = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(shotDir, `battle-${tag}.png`), Buffer.from(s.data, "base64")); }

  // place 3 towers with taps (placement mode stays on between them)
  const spots = await c.ev(`(()=>{const G=__nw.game(),r=document.getElementById('game').getBoundingClientRect(),cs=__nw.cell,out=[];
    for(let i=0;i<G.cells.length&&out.length<3;i+=4){const p=G.cells[i];for(const [dc,dr] of [[0,1],[1,0],[0,-1],[-1,0]]){const c=p[0]+dc,rr=p[1]+dr;if(G.canBuild(c,rr)&&!out.some(o=>o.c===c&&o.r===rr)){out.push({c,r:rr,x:r.left+(c+.5)*cs,y:r.top+(rr+.5)*cs});break;}}}return out})()`);
  for (const s of spots) await tap(c, s.x, s.y);
  const after3 = await c.ev("({n:__nw.game().towers.length,opens:__nw.cardOpens,sheet:!document.getElementById('towerSheet').hidden,place:__nw.view.placeMode})");
  (after3.n === 3 ? ok : fail)(`${tag}: 3 towers placed by consecutive taps (${after3.n}), placement mode still on: ${after3.place}`);
  // start wave: one tap on the start button (load -> wave = 1 tap)
  const sb = await c.ev("(()=>{const r=document.getElementById('startBtn').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
  await tap(c, sb.x, sb.y);
  await sleep(4500);
  const mid = await c.ev("({opens:__nw.cardOpens,sheet:!document.getElementById('towerSheet').hidden,phase:__nw.game().phase,mons:__nw.game().mons.map(m=>m.type),overlays:[...document.querySelectorAll('.overlay.show')].map(o=>o.id)})");
  if (mid.phase !== "wave" && mid.phase !== "build") fail(`${tag}: wave did not start (${mid.phase})`);
  (mid.opens === 0 && !mid.sheet ? ok : fail)(`${tag}: 3 towers + start wave -> upgrade sheet auto-opened ${mid.opens} times (must be 0)`);
  if (mid.overlays.length) fail(`${tag}: pop-up during wave 1: ${mid.overlays}`);
  if (shotDir) { const s = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(shotDir, `wave-${tag}.png`), Buffer.from(s.data, "base64")); }
  const drawn = await c.ev("[...window.__drawn]");
  const names = await c.ev("Object.keys(NWEngine.MONS).flatMap(m=>Object.values(DawnGlyph.get(m).names)).concat(['貓','河','狗','鬼','狐','蛇','獣','門','矢','焰','泉'])");
  const bad = drawn.filter(s => names.includes(s) || names.some(n => n.length > 1 && s.includes(n)));
  (bad.length ? fail : ok)(`${tag}: board canvas draws no monster/tower text labels${bad.length ? " — found " + bad.join(",") : ""} (drew ${mid.mons.length} glyph walkers)`);

  // explicit tap on a placed tower -> sheet; it sits below the board centre
  await tap(c, spots[0].x, spots[0].y);
  const open = await c.ev(`(()=>{const sh=document.getElementById('towerSheet'),r=sh.getBoundingClientRect(),f=document.getElementById('boardFrame').getBoundingClientRect();return {opens:__nw.cardOpens,src:__nw.lastCardSource,vis:!sh.hidden,top:r.top,centre:f.top+f.height/2}})()`);
  (open.vis && open.opens === 1 && open.src === "tap" ? ok : fail)(`${tag}: explicit tap on a placed tower opens its sheet (opens=${open.opens}, source=${open.src})`);
  if (open.vis && open.top < open.centre) fail(`${tag}: sheet top ${open.top} covers the board centre ${open.centre}`);
  // tap empty ground -> sheet tucks away, no new sheet
  const empty = await c.ev(`(()=>{const G=__nw.game(),r=document.getElementById('game').getBoundingClientRect(),cs=__nw.cell;for(let c=0;c<G.cols;c++)for(let rr=0;rr<G.rows;rr++)if(G.canBuild(c,rr))return {x:r.left+(c+.5)*cs,y:r.top+(rr+.5)*cs};})()`);
  await tap(c, empty.x, empty.y);
  const closed = await c.ev("({opens:__nw.cardOpens,vis:!document.getElementById('towerSheet').hidden,towers:__nw.game().towers.length})");
  (!closed.vis && closed.opens === 1 && closed.towers === 3 ? ok : fail)(`${tag}: tapping empty ground closes the sheet without building or reopening (towers ${closed.towers})`);

  // play wave 1 out at x2 — nothing may block it
  await c.ev("__nw.view.speed=2");
  for (let i = 0; i < 90; i++) { await sleep(500); const s = await c.ev("({p:__nw.game().phase,w:__nw.game().wave})"); if (s.p !== "wave") break; }
  const w1 = await c.ev("({p:__nw.game().phase,w:__nw.game().wave,gate:__nw.game().gate,opens:__nw.cardOpens,overlays:[...document.querySelectorAll('.overlay.show')].map(o=>o.id)})");
  (w1.p === "build" && w1.w === 1 ? ok : fail)(`${tag}: wave 1 played through (phase ${w1.p}, gate ${w1.gate}), sheets opened ${w1.opens} (only the explicit one)`);
  if (w1.opens !== 1) fail(`${tag}: sheet opened by something other than the explicit tap`);
}

(async () => {
  let srv = null;
  if (!url) { srv = await serve(); url = `http://127.0.0.1:${srv.address().port}/`; }
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const port = 9300 + Math.floor(Math.random() * 500), dir = fs.mkdtempSync(path.join(os.tmpdir(), "nwqc-"));
  const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
  let c;
  try {
    c = await cdp(port);
    await c.send("Page.enable"); await c.send("Runtime.enable");
    for (const [w, h] of [[360, 740], [390, 844]]) await run(c, url, w, h);
    // saga + ?stage= gate (stage 5 locked for a fresh player)
    await c.send("Page.navigate", { url: url + (url.includes("?") ? "&" : "?") + "stage=5" }); await sleep(2500);
    const g = await c.ev("({n:__nw.stage(),q:location.search})");
    (g.n === 1 ? ok : fail)(`?stage=5 for a fresh player stays on stage ${g.n} (locked stages need the saga)`);
    await c.ev("document.getElementById('mapBtn').click()"); await sleep(300);
    const s = await c.ev("({nodes:document.querySelectorAll('#sagaTrack .node').length,locked:document.querySelectorAll('#sagaTrack .node.locked').length,cur:document.querySelectorAll('#sagaTrack .node.cur').length})");
    (s.nodes === 20 && s.cur === 1 && s.locked === 19 ? ok : fail)(`saga map: ${s.nodes} nodes, ${s.cur} current, ${s.locked} locked`);
    if (shotDir) { const sh = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(shotDir, "saga.png"), Buffer.from(sh.data, "base64")); }
    for (const idf of INJECTED) await c.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: idf });
    await c.ev("localStorage.setItem('nightwatcher-saga-v1',JSON.stringify({v:1,unlocked:6,stars:{1:3,2:2,3:3,4:1,5:2}}))");
    await c.send("Page.navigate", { url: url.split("?")[0] + "?stage=4" }); await sleep(2500);
    const g2 = await c.ev("({n:__nw.stage(),cols:__nw.game().cols})");
    (g2.n === 4 ? ok : fail)(`?stage=4 opens stage ${g2.n} when unlocked`);
    if (c.logs.length) fail("page errors: " + c.logs.slice(0, 5).join(" | "));
  } catch (e) { fail(e.stack || String(e)); }
  finally { try { c && c.close(); } catch (e) {} chrome.kill(); srv && srv.close(); }
  if (fails) { console.log(`qc: ${fails} failure(s)`); process.exit(1); }
  console.log("qc ok");
})();
