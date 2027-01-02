#!/usr/bin/env node
/* Night Watcher phone QC in headless Chrome (CDP, touch input). Exit 1 on failure.
 *   node tests/qc.js [url] [--shots <dir>] [--law | --play | --pop | --lesson]   (--lesson = the first lesson only, --law = icon law only, --pop = popups only, --play = everything else)
 * url defaults to a local static server on this folder (shared libs still load from dawnstudio.app).
 * Checks the v2 acceptance list at 360x740 and 390x844:
 *   board >= 55% of viewport height, >= 16x11 cells, no redeem form / multiplier on the battle face,
 *   monsters drawn as glyphs (no text labels), 3 towers + a wave = zero upgrade sheets,
 *   an explicit tap on a placed tower opens it as a bottom sheet clear of the board centre,
 *   first wave playable from load with no blocking pop-up, saga map + ?stage= gate.
 * GAME FOCUS LOCK + difficulty doctrine (2026-12-07):
 *   (i) the shared lock toggle sits in a top corner of the board, >=44px hit / >=22px icon, and its icon swaps on tap;
 *   (ii) while locked, touch drags / wheel / scroll calls do not move the page or shift the board;
 *   (iii) a round (wave) start sets it locked; nothing (banner, toast) appears over the board mid-round and the
 *        board does not move between load and the first wave (late-injected blocks stay off the battle face);
 *   (iv) picking 地獄 (top difficulty) changes the live stage's numbers (campfire HP, opening jade, monster HP).
 * GAME ICON LAW (conv-1771, 2026-12-25), at 320x640: board, tower cards and menu show icon + number, no words; every
 *   tower card, its info button (conv-677: same detail view as the long press), the HUD and the tower sheet fit the screen; the board covers >=70% of it mid-round and does not move
 *   when the tower sheet opens; a long press on a card opens the detail view that names the tower and builds nothing;
 *   an open sheet holds the round.
 * DAWN_LIB_DIR=<dawn-studio>/lib serves https://dawnstudio.app/lib/* from a local checkout (test a lib before it ships).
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
  const hooks = {};
  ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.method && hooks[m.method]) hooks[m.method](m.params); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") logs.push("exception: " + m.params.exceptionDetails.text + " " + ((m.params.exceptionDetails.exception || {}).description || "")); else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") logs.push("console.error: " + m.params.args.map(a => a.value || a.description).join(" ")); });
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; const tm = setTimeout(() => rej(new Error("timeout " + method)), 15000); pend.set(n, m => { clearTimeout(tm); m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(expr.slice(0, 60) + " -> " + (r.exceptionDetails.exception || {}).description); return r.result.value; };
  return { send, ev, logs, hooks, close: () => ws.close() };
}

async function tap(c, x, y) {
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await sleep(40);
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(80);
}

async function swipe(c, x, y, dy) {
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 6; i++) { await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + dy * i / 6 }] }); await sleep(16); }
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(80);
}
const RECT = "(()=>{const f=document.getElementById('boardFrame').getBoundingClientRect();return {t:Math.round(f.top*10)/10,l:Math.round(f.left*10)/10,w:Math.round(f.width),h:Math.round(f.height),sy:scrollY,sx:scrollX,vv:(window.visualViewport||{}).offsetTop||0,st:document.scrollingElement.scrollTop}})()";
const LOCKQ = "(()=>{const b=document.querySelector('#boardFrame > .dawn-lock-toggle');if(!b)return null;const r=b.getBoundingClientRect(),f=document.getElementById('boardFrame').getBoundingClientRect(),i=b.querySelector('svg').getBoundingClientRect();return {w:r.width,h:r.height,iw:i.width,ih:i.height,state:b.getAttribute('data-state'),pressed:b.getAttribute('aria-pressed'),icon:b.querySelector('svg').getAttribute('data-state'),label:b.getAttribute('aria-label'),dTop:r.top-f.top,dRight:f.right-r.right,x:r.left+r.width/2,y:r.top+r.height/2,api:__nw.lock.locked()}})()";

async function run(c, base, vw, vh) {
  const tag = `${vw}x${vh}`;
  await c.send("Emulation.setDeviceMetricsOverride", { width: vw, height: vh, deviceScaleFactor: 2, mobile: true });
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  // fresh player; record every string the board canvas draws
  const added = await c.send("Page.addScriptToEvaluateOnNewDocument", { source: "try{['','.bak'].forEach(x=>localStorage.removeItem('nightwatcher.save'+x));localStorage.removeItem('nightwatcher-saga-v1')}catch(e){};window.__drawn=new Set();(function(f){CanvasRenderingContext2D.prototype.fillText=function(s){window.__drawn.add(String(s));return f.apply(this,arguments)}})(CanvasRenderingContext2D.prototype.fillText);" });
  INJECTED.push(added.identifier);
  await c.send("Page.navigate", { url: base });
  for (let i = 0; i < 60; i++) { await sleep(200); if (await c.ev("!!(window.__nw&&(window.__nw.libError||window.__nw.game&&window.__nw.game()))")) break; }
  if (await c.ev("!!(window.__nw&&window.__nw.libError)")) { fail(`${tag}: shared libs failed to load`); return; }
  const r0 = await c.ev(RECT);
  await sleep(2400); // title banner fades
  const r1 = await c.ev(RECT);
  (JSON.stringify(r0) === JSON.stringify(r1) ? ok : fail)(`${tag}: board did not move between load and 2.4s (late-injected blocks stay off the battle face) ${JSON.stringify(r0)} -> ${JSON.stringify(r1)}`);

  // (i) the lock toggle: top corner of the board, >=44px hit, >=22px icon, icon swaps on tap
  const k0 = await c.ev(LOCKQ);
  if (!k0) fail(`${tag}: GAME FOCUS LOCK toggle missing on the board`);
  else {
    (k0.w >= 44 && k0.h >= 44 && k0.iw >= 22 && k0.ih >= 22 ? ok : fail)(`${tag}: lock toggle ${k0.w}x${k0.h}px hit, icon ${k0.iw}x${k0.ih}px (>=44 / >=22)`);
    (k0.dTop <= 8 && k0.dRight <= 8 ? ok : fail)(`${tag}: lock toggle in the board's top-right corner (top +${k0.dTop}, right +${k0.dRight})`);
    if (k0.state !== "unlocked" || k0.icon !== "unlocked" || k0.pressed !== "false" || k0.api) fail(`${tag}: before the first wave the lock should read unlocked (${JSON.stringify(k0)})`);
    await tap(c, k0.x, k0.y);
    const k1 = await c.ev(LOCKQ);
    (k1.state === "locked" && k1.icon === "locked" && k1.pressed === "true" && k1.api && k1.label !== k0.label ? ok : fail)(`${tag}: one tap locks — icon ${k0.icon} -> ${k1.icon}, aria-pressed ${k1.pressed}, label "${k1.label}"`);
    if (await c.ev("__nw.game().towers.length")) fail(`${tag}: tapping the lock built a tower underneath it`);
    // (ii) while locked the surface does not scroll / shift (placement off so a drag aims nothing)
    await c.ev("__nw.view.placeMode=false;1");
    const before = await c.ev(RECT);
    await swipe(c, k0.x - 80, before.t + before.h / 2, -220);
    await swipe(c, k0.x - 80, before.t + 40, 260);
    await c.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: k0.x - 80, y: before.t + before.h / 2, deltaX: 0, deltaY: 600 });
    await c.ev("window.scrollTo(0,300);document.scrollingElement.scrollTop=300;document.body.scrollTop=300;1"); await sleep(150);
    const afterL = await c.ev(RECT);
    (JSON.stringify(before) === JSON.stringify(afterL) && afterL.sy === 0 && afterL.st === 0 ? ok : fail)(`${tag}: locked — drags, wheel and scroll calls leave the board put ${JSON.stringify(before)} -> ${JSON.stringify(afterL)}`);
    const pinned = await c.ev("({cls:document.documentElement.classList.contains('dawn-focus-locked'),ov:getComputedStyle(document.body).overscrollBehaviorY})");
    if (!pinned.cls || pinned.ov !== "none") fail(`${tag}: locked page not pinned (${JSON.stringify(pinned)})`);
    await c.ev("__nw.view.placeMode=true;1");
    await tap(c, k0.x, k0.y);
    const k2 = await c.ev(LOCKQ);
    (k2.state === "unlocked" && k2.icon === "unlocked" && !k2.api ? ok : fail)(`${tag}: second tap unlocks — icon back to ${k2.icon}`);
    if (await c.ev("__nw.game().towers.length")) fail(`${tag}: drags or lock taps built a tower`);
  }

  const L = await c.ev(`(()=>{const f=document.getElementById('boardFrame').getBoundingClientRect(),G=__nw.game();
    const vis=id=>{const e=document.getElementById(id);if(!e)return false;const r=e.getBoundingClientRect();return !!(e.offsetParent)&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight};
    return {fh:f.height,fw:f.width,ft:f.top,fb:f.bottom,vh:innerHeight,vw:innerWidth,cols:G.cols,rows:G.rows,cell:__nw.cell,redeem:vis('dawnRedeem'),redeemExists:!!document.getElementById('dawnRedeem'),
      redeemInMenu:!!(document.getElementById('dawnRedeem')&&document.getElementById('menuSheet').contains(document.getElementById('dawnRedeem'))),
      mult:/倍率|HP ×|体力 ×|체력 ×/.test(document.body.innerText),scrollW:document.documentElement.scrollWidth,overlays:[...document.querySelectorAll('.overlay.show')].map(o=>o.id)}})()`);
  const ratio = L.fh / L.vh;
  (ratio >= 0.55 ? ok : fail)(`${tag}: board ${Math.round(L.fw)}x${Math.round(L.fh)}px = ${(ratio * 100).toFixed(1)}% of viewport height (>=55%), ${L.cols}x${L.rows} cells @${L.cell}px`);
  if (L.cols * L.rows < 16 * 11) fail(`${tag}: board only ${L.cols}x${L.rows}`);
  if (Math.abs(L.fw - (L.cell * L.cols)) > 1 || Math.abs(L.fh - (L.cell * L.rows)) > 1) fail(`${tag}: board box not whole square cells (stretch)`);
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
  // (iii) round start auto-locks, and nothing lands over the board mid-round
  await sleep(250);
  const rs = await c.ev(`(()=>{const q=${LOCKQ};return {lock:q,phase:__nw.game().phase,banner:document.getElementById('boardBanner').classList.contains('show'),toast:document.getElementById('toast').classList.contains('show')}})()`);
  (rs.lock && rs.lock.state === "locked" && rs.lock.icon === "locked" && rs.lock.api ? ok : fail)(`${tag}: round start sets the lock — button shows ${rs.lock && rs.lock.icon} (phase ${rs.phase})`);
  (!rs.banner && !rs.toast ? ok : fail)(`${tag}: wave start puts no banner/toast over the board (banner ${rs.banner}, toast ${rs.toast})`);
  const rw0 = await c.ev(RECT);
  await sleep(4500);
  const rw1 = await c.ev(RECT);
  if (JSON.stringify(rw0) !== JSON.stringify(rw1)) fail(`${tag}: board moved mid-round ${JSON.stringify(rw0)} -> ${JSON.stringify(rw1)}`);
  if (await c.ev("document.getElementById('boardBanner').classList.contains('show')||document.getElementById('toast').classList.contains('show')")) fail(`${tag}: banner/toast over the board mid-round`);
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

/* Game icon law on the narrowest phone. Letters are read from the DOM and from every string the canvas draws. */
async function iconLaw(c, base) {
  const tag = "icon law 320x640";
  await c.send("Emulation.setDeviceMetricsOverride", { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
  await c.send("Page.navigate", { url: base }); await sleep(2800);
  const words = sel => c.ev(`(()=>{const out=[],w=document.createTreeWalker(document.querySelector(${JSON.stringify(sel)}),NodeFilter.SHOW_TEXT);
    for(let n;n=w.nextNode();){const e=n.parentElement,t=n.textContent.replace(/[×\\d]+/g,'').replace(/[^\\p{L}]/gu,'');if(!t||e.closest('option,script,style,[data-design-lint~=skip],h2'))continue;
      const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();if(b.width>1&&e.checkVisibility({visibilityProperty:true,opacityProperty:true}))out.push(n.textContent.trim());}
    const i=document.querySelector(${JSON.stringify(sel)}).querySelector('input[type=text]');if(i&&/\\p{L}/u.test(i.placeholder))out.push(i.placeholder);return out})()`);
  const clean = async (sel, what) => { const w = await words(sel); (w.length ? fail : ok)(`${tag}: ${what} shows icon + number only${w.length ? " — words: " + w.join(" | ") : ""}`); };
  await clean(".wrap", "battle face");
  const box = await c.ev("[...document.querySelectorAll('.hud button,.hud .stat,.controls button,.shoprow button')].map(e=>{const r=e.getBoundingClientRect();return {id:e.id||e.dataset.k,l:r.left,r:r.right,b:r.bottom,blank:!e.querySelector('svg')&&!/\\d/.test(e.textContent)}})");
  const cut = box.filter(b => b.l < -0.5 || b.r > 320.5 || b.b > 640.5), blank = box.filter(b => b.blank);
  (cut.length ? fail : ok)(`${tag}: HUD, controls and all tower cards fit the screen${cut.length ? " — cut: " + cut.map(b => b.id) : ""}`);
  if (blank.length) fail(`${tag}: blank buttons: ${blank.map(b => b.id)}`);
  const unnamed = await c.ev("[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&!b.textContent.match(/\\p{L}/u)&&!b.getAttribute('aria-label')).map(b=>b.id||b.className)");
  (unnamed.length ? fail : ok)(`${tag}: every icon button keeps its words as aria-label${unnamed.length ? " — missing: " + unnamed : ""}`);
  // long press = detail view, and it must not also select / build
  const card = await c.ev("(()=>{const r=document.querySelectorAll('.tcard')[1].getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,sel:__nw.view.selType}})()");
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: card.x, y: card.y }] }); await sleep(650);
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(120);
  const info = await c.ev("({open:document.getElementById('towerOv').classList.contains('show'),name:document.getElementById('tiName').textContent,want:DawnGlyph.name('tower-flame','zh'),sel:__nw.view.selType})");
  (info.open && info.name === info.want && info.sel === card.sel ? ok : fail)(`${tag}: long press on a tower card opens its detail view 「${info.name}」 and leaves the pick alone (${card.sel} -> ${info.sel})`);
  await c.ev("document.getElementById('tiCloseBtn').click()");
  await tap(c, card.x, card.y);
  if (await c.ev("__nw.view.selType") !== "flame") fail(`${tag}: a plain tap after a long press no longer picks the tower`);
  // conv-677: the same detail view has a button in sight; it names the picked tower and leaves the pick alone
  const ib = await c.ev("(()=>{const r=document.getElementById('cardInfoBtn').getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,top=document.elementFromPoint(x,y);return {x,y,w:r.width,h:r.height,hit:!!top&&!!top.closest('#cardInfoBtn')}})()");
  await tap(c, ib.x, ib.y); await sleep(120);
  const viaBtn = await c.ev("({open:document.getElementById('towerOv').classList.contains('show'),name:document.getElementById('tiName').textContent,sel:__nw.view.selType,place:__nw.view.placeMode})");
  (ib.hit && ib.w >= 44 && ib.h >= 44 && viaBtn.open && viaBtn.name === info.want && viaBtn.sel === "flame" && viaBtn.place ? ok : fail)(`${tag}: the info button (${ib.w}x${ib.h}) opens the picked tower's detail view 「${viaBtn.name}」 and keeps the pick (${viaBtn.sel})`);
  if (shotDir) { const sh = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(shotDir, "tower-info.png"), Buffer.from(sh.data, "base64")); }
  await c.ev("document.getElementById('tiCloseBtn').click()");
  // tower sheet lies over the board; the board stays put
  const b0 = await c.ev(RECT);
  await c.ev("(()=>{const G=__nw.game();G.jade=500;for(let x=0;x<G.cols;x++)for(let y=3;y<9;y++)if(!G.towers.length&&G.canBuild(x,y))G.build('arrow',x,y)})()");
  const tw = await c.ev("(()=>{const t=__nw.game().towers[0],r=document.getElementById('game').getBoundingClientRect();return {x:r.left+t.x*__nw.cell,y:r.top+t.y*__nw.cell}})()");
  await tap(c, tw.x, tw.y); await c.ev("document.getElementById('infoBtn').click()"); await sleep(300);
  const b1 = await c.ev(RECT), sh = await c.ev("!document.getElementById('towerSheet').hidden");
  (sh && JSON.stringify(b0) === JSON.stringify(b1) ? ok : fail)(`${tag}: the tower sheet (open: ${sh}) does not move the board ${b0.t} -> ${b1.t}`);
  await c.ev("document.getElementById('closeSheetBtn').click();window.__drawn&&__drawn.clear();document.getElementById('startBtn').click()"); await sleep(1500);
  const share = await c.ev("(()=>{let n=0;const cv=document.getElementById('game');for(let i=0;i<16;i++)for(let j=0;j<32;j++)if(document.elementFromPoint((i+.5)*20,(j+.5)*20)===cv)n++;return n/512})()");
  (share >= 0.7 ? ok : fail)(`${tag}: battlefield on top in ${(share * 100).toFixed(1)}% of the screen mid-round (>=70%)`);
  await c.ev("__nw.game().fx.waveClear(30)"); await sleep(120);
  const drawn = (await c.ev("[...(window.__drawn||[])]")).filter(t => /\p{L}|◆/u.test(t));
  (drawn.length ? fail : ok)(`${tag}: the canvas draws numbers and glyphs only${drawn.length ? " — words: " + drawn.join(" | ") : ""}`);
  // menu: icons, and the round is held under it
  await c.ev("document.getElementById('menuBtn').click()"); await sleep(1000);
  await clean("#menuOv", "pause menu");
  const pos = "JSON.stringify(__nw.game().mons.map(m=>[m.x,m.y]))", p0 = await c.ev(pos); await sleep(500); const p1 = await c.ev(pos);
  (p0 === p1 && p0 !== "[]" ? ok : fail)(`${tag}: the round is held while the menu is open (${p0.length} chars of positions)`);
  await c.ev("document.getElementById('menuCloseBtn').click()"); await sleep(500);
  if (await c.ev(pos) === p1) fail(`${tag}: the round did not resume after the menu closed`);
}

/* Popups close on a press outside them (conv-679), by real presses. Must-answer screens stay. */
async function popups(c, base) {
  const size = (width, height, mobile) => c.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile });
  const mouse = async (type, x, y) => c.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  const drag = async (a, b) => { await mouse("mousePressed", ...a); await mouse("mouseMoved", ...b); await mouse("mouseReleased", ...b); await sleep(80); };
  const shown = id => c.ev(`document.getElementById("${id}").classList.contains("show")`);
  const at = sel => c.ev(`(()=>{const r=document.querySelector("${sel}").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,t:r.top,w:r.width,l:r.left}})()`);
  const open = async (btn, id) => { const b = await at("#" + btn); await tap(c, b.x, b.y); await sleep(100); if (!await shown(id)) fail(`popups: a tap on #${btn} did not open #${id}`); };
  const shot = async name => { if (shotDir) { const sh = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(shotDir, name + ".png"), Buffer.from(sh.data, "base64")); } };
  await size(320, 640, true);
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  await c.send("Page.navigate", { url: base }); await sleep(2800);
  for (const [btn, id, close] of [["menuBtn", "menuOv", "menuCloseBtn"], ["waveBtn", "waveOv", "waveCloseBtn"], ["cardInfoBtn", "towerOv", "tiCloseBtn"]]) {
    const tag = `popups 320x640 #${id}`;
    await open(btn, id); await shot("pop-" + id);
    const title = await at(`#${id} h2`), box = await at(`#${id} .sheet`);
    await tap(c, title.x, title.y); const inside = await shown(id);
    await drag([title.x, title.y], [160, 8]); const dragged = await shown(id);
    await tap(c, 160, Math.max(4, box.t / 2)); const after = await shown(id), built = await c.ev("__nw.game().towers.length");
    (inside && dragged && !after && !built ? ok : fail)(`${tag}: tap inside stays (${inside}), drag out stays (${dragged}), tap outside closes (${!after}), nothing built under it (${built})`);
    await open(btn, id); const b = await at("#" + close); await tap(c, b.x, b.y);
    if (await shown(id)) fail(`${tag}: its close button no longer closes it`);
  }
  // the saga map fills a phone: only its button there; beside its column on a wide screen there is an outside
  await open("mapBtn", "sagaOv"); await shot("pop-sagaOv");
  const x = await at("#sagaClose"); await tap(c, x.x, x.y);
  (await shown("sagaOv") ? fail : ok)("popups 320x640 #sagaOv: full screen, closes with its button");
  // the result must be answered
  await c.ev("(()=>{const G=__nw.game();G.gate=1;document.getElementById('startBtn').click();document.getElementById('speedBtn').click()})()");
  for (let i = 0; i < 120 && !await shown("overlay"); i++) await sleep(500);
  const ended = await shown("overlay"); await shot("pop-overlay");
  await tap(c, 160, 8); const stays = await shown("overlay");
  const retry = ended && await at("#endBtns [data-act=retry]"); if (retry) await tap(c, retry.x, retry.y);
  (ended && stays && !await shown("overlay") ? ok : fail)(`popups 320x640 #overlay: the result opens (${ended}), a tap outside leaves it (${stays}), retry closes it`);
  await size(1280, 900, false);
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await c.send("Page.navigate", { url: base }); await sleep(2800);
  await c.ev("document.getElementById('mapBtn').click()"); await sleep(150);
  const col = await at("#sagaOv .saga-inner"), mid = [col.x, 700], side = [col.l / 2, 450];
  await drag(mid, side); const kept = await shown("sagaOv");
  await drag(side, side);
  (kept && !await shown("sagaOv") ? ok : fail)(`popups 1280x900 #sagaOv: a drag out of the column keeps it (${kept}), a click beside it closes it`);
  // core lib unreachable: the error screen is all there is, a tap outside must not leave a blank page
  const logs = c.logs.length;
  await size(320, 640, true); await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  await c.send("Network.enable"); await c.send("Network.setCacheDisabled", { cacheDisabled: true }); await c.send("Network.setBlockedURLs", { urls: ["*dawn-map.js*"] });
  await c.send("Page.navigate", { url: base }); await sleep(4500);
  const dead = await shown("libErr"); await shot("pop-libErr"); await tap(c, 160, 8); const still = await shown("libErr");
  await c.send("Network.setBlockedURLs", { urls: [] });
  const re = await at("#libErr button"); await tap(c, re.x, re.y); await sleep(3500);
  const back = await c.ev("!!(window.__nw&&__nw.game&&__nw.game())&&!document.getElementById('libErr').classList.contains('show')");
  (dead && still && back ? ok : fail)(`popups 320x640 #libErr: opens when the map lib is blocked (${dead}), a tap outside leaves it (${still}), its reload brings the game back (${back})`);
  c.logs.length = logs; // the blocked lib is this test's own error
  await c.send("Network.setCacheDisabled", { cacheDisabled: false });
}

/* Dawn Map Lib on the page, at 320px: the saga map shows each open stage's map and grounds clear of the nodes, the wave
 * sheet says each ground with this game's own numbers, and the board wears the lib's colours. */
async function grounds(c, base) {
  await c.send("Emulation.setDeviceMetricsOverride", { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
  await c.ev("localStorage.setItem('nightwatcher.save',JSON.stringify({v:1,data:{unlocked:16,stars:{}}}))");
  await c.send("Page.navigate", { url: base + "?stage=16" }); await sleep(2000);
  const shot = async n => { if (shotDir) { const sh = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(shotDir, n + ".png"), Buffer.from(sh.data, "base64")); } };
  const b = await c.ev(`(()=>{const G=__nw.game(),D=DawnMap,cv=[...document.querySelectorAll("canvas")].find(x=>x.width>300),s=cv.width/G.cols,g=cv.getContext("2d");
    const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),off=[];
    const near=(k,t)=>{const [c,r]=k.split(",").map(Number),p=g.getImageData(Math.round((c+.04)*s),Math.round((r+.04)*s),Math.round(s*.92),Math.round(s*.92)).data,w=hex(D.TERRAIN[t].palette[0]);let n=0;for(let i=0;i<p.length;i+=4)if(Math.abs(p[i]-w[0])+Math.abs(p[i+1]-w[1])+Math.abs(p[i+2]-w[2])<12)n++;if(n/(p.length/4)<.15)off.push(k+" "+t);};
    Object.entries(G.terrain).forEach(([k,t])=>near(k,t));document.getElementById("waveBtn").click();
    return{kinds:D.groundsOf(G),cells:Object.keys(G.terrain).length,off,say:[...document.querySelectorAll("#waveList .dawn-terrain")].map(e=>[e.dataset.terrain,e.getAttribute("aria-label"),e.textContent]),want:D.groundsOf(G).map(t=>[t,D.detail(t,NWEngine.TERRAIN_TUNING,"zh"),D.effects(t,NWEngine.TERRAIN_TUNING,"zh").map(e=>e.text).join("")])}})()`);
  await sleep(200); await shot("grounds-wave");
  (b.kinds.length && !b.off.length ? ok : fail)(`grounds 320x640: ${b.cells} cells (${b.kinds}) wear the shared colours ${b.off}`);
  (JSON.stringify(b.say) === JSON.stringify(b.want) ? ok : fail)(`grounds 320x640 wave sheet: ${JSON.stringify(b.say)}`);
  await c.ev("document.getElementById('waveCloseBtn').click();document.getElementById('mapBtn').click();1"); await sleep(300); await shot("grounds-saga");
  const s = await c.ev(`(()=>{const R=e=>e.getBoundingClientRect(),N=[...document.querySelectorAll("#sagaTrack .node")].map(R),P=[...document.querySelectorAll("#sagaTrack .peek")],hit=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
    return{n:P.length,maps:P.filter(p=>p.querySelector(".dawn-map-preview rect")).length,pills:P.reduce((a,p)=>a+p.querySelectorAll(".dawn-terrain").length,0),want:P.reduce((a,p,i)=>a+DawnMap.groundsOf(NWEngine.stage(i+1)).length,0),
      out:P.filter(p=>[p,...p.querySelectorAll(".dawn-terrain")].some(e=>R(e).left<0||R(e).right>innerWidth)).length,over:P.filter((p,i)=>N.some(n=>hit(R(p),n))||P.some((q,j)=>j!==i&&hit(R(p),R(q)))).length}})()`);
  (s.n === 16 && s.maps === 16 && s.pills === s.want && !s.out && !s.over ? ok : fail)(`grounds 320x640 saga map: ${JSON.stringify(s)}`);
}

/* The first lesson (shared Dawn Teach; spec: dawn-ai canon/Fleet-Mode-Specs.md) at 320px with touch. Fails if: a new player gets
 * no lesson, a step ends without its own event, the upgrade is taught before it can be paid for, a beast is on the board or the
 * first wave comes while a step shows (the bar prints 0), the bar is over 44px, leaves the screen or covers a control, a reload
 * or a skip shows it again, a player with a record gets it, or a lost night does not name what broke through. */
async function lesson(c, base) {
  const T = (good, m) => (good ? ok : fail)("lesson 320x640: " + m);
  const shot = async n => { if (shotDir) { const sh = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(shotDir, n + ".png"), Buffer.from(sh.data, "base64")); } };
  const load = async seed => {
    if (seed) await c.ev(`localStorage.clear();Object.entries(${JSON.stringify(seed)}).forEach(([k,v])=>localStorage.setItem(k,v));1`);
    await c.send("Page.navigate", { url: base }); await sleep(600);
    for (let i = 0; i < 50 && !await c.ev("!!(window.DawnTeach&&window.__nw&&__nw.game&&__nw.game())"); i++) await sleep(200);
    await sleep(2300); // the stage banner fades
  };
  const bar = () => c.ev(`(()=>{const e=document.querySelector("#teach .dtc");if(!e||e.hidden)return null;const r=e.getBoundingClientRect(),G=__nw.game();
    return{said:e.querySelector("[role=status]").textContent,cap:e.querySelector(".dtc-cap").textContent,h:r.height,inside:r.left>=0&&r.right<=innerWidth&&r.top>=0,lit:(document.querySelector(".dtc-target")||{}).id||"",foes:G.mons.length+G.spawnQ.length,
      covers:[...document.querySelectorAll("button,.stat,.board-hint")].filter(b=>!e.contains(b)&&b.checkVisibility()).filter(b=>{const q=b.getBoundingClientRect();return q.width&&q.left<r.right&&q.right>r.left&&q.top<r.bottom&&q.bottom>r.top}).map(b=>b.id||b.className)}})()`);
  const press = async q => { const p = await c.ev(`(()=>{const r=document.querySelector(${JSON.stringify(q)}).getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`); await tap(c, p[0], p[1]); };
  const board = `(f=>{const G=__nw.game(),r=document.getElementById("game").getBoundingClientRect(),s=r.width/G.cols,bar=document.querySelector("#teach").getBoundingClientRect();for(let y=3;y<G.rows;y++)for(let x=0;x<G.cols;x++)if(f(G,x,y))return[r.left+(x+.5)*s,r.top+(y+.5)*s]})`;
  await c.send("Emulation.setDeviceMetricsOverride", { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  await c.send("Page.navigate", { url: base }); await sleep(1500);
  await load({});
  let b = await bar(); await shot("lesson-place");
  T(b && b.lit === "shop" && b.said && b.cap === "0", "a new night opens with building a tower " + JSON.stringify(b));
  T(b && b.h <= 44 && b.inside && !b.covers.length, "the bar is 44px or less, on the screen, over no control " + JSON.stringify(b && b.covers));
  await press("#startBtn");
  T(await c.ev("__nw.game().wave") === 0 && (await bar())?.lit === "shop", "no wave comes while the bar prints 0");
  let at = await c.ev(board + "((G,x,y)=>!G.canBuild(x,y))"); await tap(c, at[0], at[1]);
  T((await bar())?.lit === "shop", "a tap on a tile that takes no tower ends no step");
  at = await c.ev(board + "((G,x,y)=>G.canBuild(x,y))"); await tap(c, at[0], at[1]);
  b = await bar(); await shot("lesson-start");
  T(await c.ev("__nw.game().towers.length") === 1 && b?.lit === "startBtn" && !b.covers.length, "a built tower ends the step, the start button is next " + JSON.stringify(b));
  await press("#startBtn");
  T(await c.ev("__nw.game().wave") === 1 && await bar() === null, "the first wave ends the step and clears the board of the bar");
  // the wave is over and there is jade for an upgrade
  await c.ev("(()=>{const G=__nw.game();G.jade=0;G.gate=G.gateMax=999;G.gate=999;for(let i=0;i<60*240&&G.phase==='wave';i++){G.jade=0;G.step(1/60)}})()"); await sleep(200);
  const poor = await c.ev("(()=>{const G=__nw.game();return G.towers.every(t=>G.upCost(t)>G.jade)})()"); 
  T(!poor || await bar() === null, "no upgrade lesson without the jade for it");
  await c.ev("(()=>{__nw.game().jade=500;document.getElementById('langSel').dispatchEvent(new Event('change'))})()"); await sleep(200);
  b = await bar(); await shot("lesson-upgrade");
  T(b && b.foes === 0 && !b.covers.length, "jade for an upgrade teaches it, between waves " + JSON.stringify(b));
  await c.ev("1"); await tap(c, at[0], at[1]);
  T(await c.ev("!document.getElementById('towerSheet').hidden") && await bar() !== null, "opening the tower ends no step");
  await press("#upBtn");
  T(await c.ev("__nw.game().towers[0].lv") === 2 && await bar() === null, "the upgrade ends it");
  await load(); T(await bar() === null, "a reload does not teach again");
  await load({}); await press("#teach [data-dtc-skip]");
  T(await bar() === null && await c.ev("__nw.game().towers.length") === 0, "one tap on skip ends it and builds nothing");
  await load(); T(await bar() === null, "a skipped lesson stays skipped");
  await load({ "nightwatcher-saga-v1": JSON.stringify({ v: 1, unlocked: 3, stars: { 1: 2, 2: 1 } }) });
  T(await bar() === null && await c.ev("__nw.stage()") === 3, "a player with an old record is not taught and keeps the stage");
  await c.ev("(()=>{const G=__nw.game();G.gate=1;document.getElementById('startBtn').click();for(let i=0;i<60*240&&!G.over;i++)G.step(1/60)})()"); await sleep(600);
  const lost = await c.ev("({n:document.querySelectorAll('#rewardItems .ritem svg').length,txt:document.getElementById('rewardItems').textContent,leaks:__nw.game().leaks})"); await shot("lesson-lost");
  T(lost.n === 1 && lost.txt === "×" + lost.leaks, "a lost night shows what broke through " + JSON.stringify(lost));
  await c.ev("localStorage.clear();1");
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
    if (process.env.DAWN_LIB_DIR) { // serve the shared libs from a local checkout
      c.hooks["Fetch.requestPaused"] = async p => {
        const rel = p.request.url.replace(/^https:\/\/dawnstudio\.app\/lib\//, "").split("?")[0], f = path.resolve(process.env.DAWN_LIB_DIR, rel);
        if (fs.existsSync(f)) await c.send("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "application/javascript" }, { name: "access-control-allow-origin", value: "*" }], body: fs.readFileSync(f).toString("base64") });
        else await c.send("Fetch.continueRequest", { requestId: p.requestId });
      };
      await c.send("Fetch.enable", { patterns: [{ urlPattern: "https://dawnstudio.app/lib/*" }] });
      ok("shared libs served from " + process.env.DAWN_LIB_DIR);
    }
    const only = args.includes("--law") ? "law" : args.includes("--play") ? "play" : args.includes("--pop") ? "pop" : args.includes("--lesson") ? "lesson" : null; // the two halves share nothing: run them side by side
    if (!only || only === "lesson") await lesson(c, url);
    if (only === "lesson") { if (c.logs.length) fail("page errors: " + c.logs.slice(0, 5).join(" | ")); return; }
    await c.send("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.setItem('dawn-teach:nightwatcher','all')}catch(e){}" }); // every other check plays after the lesson
    if (!only || only === "pop") await popups(c, url);
    if (only === "pop") { if (c.logs.length) fail("page errors: " + c.logs.slice(0, 5).join(" | ")); return; }
    if (only !== "law") for (const [w, h] of [[360, 740], [390, 844]]) await run(c, url, w, h);
    if (only !== "play") await iconLaw(c, url);
    if (only === "law") { if (c.logs.length) fail("page errors: " + c.logs.slice(0, 5).join(" | ")); return; }
    // (iv) difficulty: pick 地獄 from the menu before the first wave -> the live stage carries the hell numbers
    await c.send("Page.navigate", { url }); await sleep(2500);
    const base0 = await c.ev("(()=>{const G=__nw.game();return {mode:__nw.mode(),gate:G.gateMax,jade:G.jade,hp:G.st.waves[0].hpMul,speed:G.st.speedMul,btns:[...document.querySelectorAll('#diffSaga .btn.diff')].map(b=>b.textContent)}})()");
    await c.ev("document.getElementById('menuBtn').click()"); await sleep(200);
    const hb = await c.ev("(()=>{const b=document.querySelector('#diffMenu .btn.diff[data-mode=hell]');if(!b)return null;const r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,h:r.height,txt:b.getAttribute('aria-label')}})()");
    if (!hb) fail("difficulty selector missing from the menu");
    else {
      await tap(c, hb.x, hb.y);
      const hell = await c.ev("(()=>{const G=__nw.game();return {mode:__nw.mode(),st:G.st.mode,gate:G.gateMax,jade:G.jade,hp:G.st.waves[0].hpMul,speed:G.st.speedMul,chip:document.getElementById('stageChip').dataset.mode,pressed:document.querySelector('#diffMenu .btn.diff[data-mode=hell]').getAttribute('aria-pressed'),saved:localStorage.getItem('nightwatcher-difficulty')}})()");
      (hell.st === "hell" && hell.gate < base0.gate && hell.jade < base0.jade && hell.hp > base0.hp && hell.speed > 1 && hell.chip === "hell" && hell.pressed === "true" && hell.saved === "hell" ? ok : fail)(
        `difficulty: tapping "${hb.txt}" -> campfire ${base0.gate}->${hell.gate}, jade ${base0.jade}->${hell.jade}, wave-1 HP x${base0.hp}->x${hell.hp}, speed x${hell.speed}, chip ${hell.chip}, saved ${hell.saved}`);
      if (hb.h < 44) fail(`difficulty button ${hb.h}px tall (<44)`);
      if (base0.btns.length !== 3) fail(`saga screen difficulty picker shows ${base0.btns.length} tiers`);
      if (shotDir) { const sh = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(shotDir, "menu-difficulty.png"), Buffer.from(sh.data, "base64")); }
      await c.ev("document.getElementById('menuCloseBtn').click();localStorage.removeItem('nightwatcher-difficulty');1");
    }
    // saga + ?stage= gate (stage 5 locked for a fresh player)
    await c.send("Page.navigate", { url: url + (url.includes("?") ? "&" : "?") + "stage=5" }); await sleep(2500);
    const g = await c.ev("({n:__nw.stage(),q:location.search})");
    (g.n === 1 ? ok : fail)(`?stage=5 for a fresh player stays on stage ${g.n} (locked stages need the saga)`);
    await c.ev("document.getElementById('mapBtn').click()"); await sleep(300);
    const s = await c.ev("({nodes:document.querySelectorAll('#sagaTrack .node').length,locked:document.querySelectorAll('#sagaTrack .node.locked').length,cur:document.querySelectorAll('#sagaTrack .node.cur').length})");
    (s.nodes === 20 && s.cur === 1 && s.locked === 19 ? ok : fail)(`saga map: ${s.nodes} nodes, ${s.cur} current, ${s.locked} locked`);
    if (shotDir) { const sh = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(shotDir, "saga.png"), Buffer.from(sh.data, "base64")); }
    for (const idf of INJECTED) await c.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: idf });
    await c.ev("localStorage.setItem('nightwatcher.save',JSON.stringify({v:1,data:{unlocked:6,stars:{1:3,2:2,3:3,4:1,5:2}}}))");
    await c.send("Page.navigate", { url: url.split("?")[0] + "?stage=4" }); await sleep(2500);
    const g2 = await c.ev("({n:__nw.stage(),cols:__nw.game().cols})");
    (g2.n === 4 ? ok : fail)(`?stage=4 opens stage ${g2.n} when unlocked`);
    await grounds(c, url.split("?")[0]);
    if (c.logs.length) fail("page errors: " + c.logs.slice(0, 5).join(" | "));
  } catch (e) { fail(e.stack || String(e)); }
  finally { try { c && c.close(); } catch (e) {} chrome.kill(); srv && srv.close(); }
})().finally(() => {
  if (fails) { console.log(`qc: ${fails} failure(s)`); process.exit(1); }
  console.log("qc ok");
});
