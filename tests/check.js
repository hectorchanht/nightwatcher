#!/usr/bin/env node
/* Night Watcher seam + playability check. Exit 1 on any failure.
 * Loads the SHARED libs the page loads (default: live https://dawnstudio.app/lib/…; DAWN_LIB_DIR=<dawn-studio>/lib
 * to test a local checkout), then:
 *  1. every monster / tower the engine uses exists in Dawn Glyph; terrain tuning keeps Dawn Map meanings;
 *  2. stages 1..500 generate valid routes with enough tower ground, a smooth difficulty curve (spikes only on
 *     milestones), affordable openings, one new thing per stage in chapter 1, and no 50-stage stretch of sameness;
 *  3. a greedy bot wins every playable stage, and doing nothing loses every one (no free wins, no walls);
 *  4. the rules a bot run cannot pin: what a build, undo, upgrade and sale cost, damage, splash, slow, terrain, leaks, stars.
 * Run: node tests/check.js
 */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
let fails = 0; const fail = m => { fails++; console.log("FAIL " + m); }, ok = m => console.log("ok   " + m);

async function lib(rel) {
  if (process.env.DAWN_LIB_DIR) return require(path.resolve(process.env.DAWN_LIB_DIR, rel));
  const url = "https://dawnstudio.app/lib/" + rel, res = await fetch(url);
  if (!res.ok) throw new Error(`shared lib ${url} -> HTTP ${res.status}`);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nw-")), path.basename(rel));
  fs.writeFileSync(f, await res.text()); return require(f);
}

function bot(E, st, mode) {
  const G = E.createGame(st), order = ["arrow", "arrow", "frost", "flame", "arrow", "flame", "frost", "arrow"];
  const cover = (c, r, rng) => G.pts.filter(p => Math.hypot(p.x - c - 0.5, p.y - r - 0.5) <= rng).length;
  let seed = st.n * 97 + 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function spend() {
    if (mode === "idle") return;
    if (mode === "casual") { // a new player: random tower ground near the path, arrows mostly, never upgrades
      if (G.phase !== "build") return;
      for (let guard = 0; guard < 20; guard++) {
        const type = rnd() < 0.6 ? "arrow" : rnd() < 0.5 ? "frost" : "flame", T = E.TOWERS[type];
        if (G.jade < T.cost) break;
        const spots = []; for (let c = 0; c < G.cols; c++) for (let r = 0; r < G.rows; r++) if (G.canBuild(c, r) && cover(c, r, T.range) > 0) spots.push([c, r]);
        if (!spots.length) break; const sp = spots[Math.floor(rnd() * spots.length)]; G.build(type, sp[0], sp[1]);
      }
      return;
    }
    for (let guard = 0; guard < 40; guard++) {
      const type = order[G.towers.length % order.length], T = E.TOWERS[type];
      if (G.jade >= T.cost && G.towers.length < 14) {
        let best = null, bv = 0;
        for (let c = 0; c < G.cols; c++) for (let r = 0; r < G.rows; r++) if (G.canBuild(c, r)) {
          const v = cover(c, r, T.range + (G.terrain[c + "," + r] === "highland" ? E.TERRAIN_TUNING.highland.rangeAdd : 0)); if (v > bv) { bv = v; best = [c, r]; } }
        if (best && G.build(type, best[0], best[1])) continue;
      }
      const up = G.towers.filter(t => G.upCost(t) != null).sort((a, b) => G.upCost(a) - G.upCost(b))[0];
      if (up && G.towers.length >= 4 && G.jade >= G.upCost(up)) { G.upgrade(up); continue; }
      break;
    }
  }
  let t = 0, tick = 0;
  while (!G.over && t < 3600) {
    if (G.phase === "build") { spend(); G.startWave(); }
    G.step(1 / 30); t += 1 / 30;
    if (++tick % 30 === 0) spend();
  }
  return { won: G.phase === "won", stars: G.stars(), gate: G.gate, towers: G.towers.length, t: Math.round(t) };
}

/* The rules on a hand-made stage: a straight path along row 2, so every number below can be worked out by hand. */
function rules(E) {
  const is = (got, want, m) => { if (got !== want) fail(`rules: ${m}: got ${got}, want ${want}`); };
  const near = (got, want, m) => { if (!(Math.abs(got - want) < 1e-6)) fail(`rules: ${m}: got ${got}, want ${want}`); };
  const game = o => E.createGame(Object.assign({ n: 1, cols: 12, rows: 6, pts: [[0, 2], [11, 2]], terrain: {}, startJade: 1000, gateHp: 20, speedMul: 1,
    waves: [{ groups: [["neko", 1, 0.5]], hpMul: 1 }, { groups: [["neko", 1, 0.5]], hpMul: 1 }] }, o));
  const run = (G, until, max = 120) => { let t = 0; while (!until() && t < max) { G.step(1 / 60); t += 1 / 60; } return until(); };
  const { arrow, flame, frost } = E.TOWERS;

  // money: every path a player's jade can take
  let G = game();
  is(G.canBuild(3, 2), false, "build on the path"); is(G.canBuild(-1, 0), false, "build off the board"); is(G.canBuild(12, 0), false, "build past the edge");
  const a = G.build("arrow", 3, 1);
  is(G.jade, 1000 - arrow.cost, "a build costs its price"); is(G.build("frost", 3, 1), null, "build on a tower"); is(G.jade, 1000 - arrow.cost, "a refused build is free");
  is(G.undo(), true, "undo before the wave"); is(G.jade, 1000, "undo gives the full price back"); is(G.towers.length, 0, "undo removes the tower"); is(G.undo(), false, "undo twice");
  const b = G.build("arrow", 3, 1), up1 = G.upCost(b);
  is(G.upgrade(b), true, "upgrade"); is(G.jade, 1000 - arrow.cost - up1, "an upgrade costs its price"); is(G.canUndo(), false, "undo after an upgrade");
  const up2 = G.upCost(b); G.upgrade(b);
  is(b.lv, 3, "two upgrades reach level 3"); is(G.upCost(b), null, "no price past level 3"); is(G.upgrade(b), false, "upgrade past level 3");
  is(G.invested(b), arrow.cost + up1 + up2, "invested = everything paid"); is(G.dmg(b), Math.round(arrow.dmg * E.UPG_DMG[2]), "level 3 damage");
  const purse = G.jade, back = G.sellValue(b);
  if (!(back > 0 && back < G.invested(b))) fail(`rules: a sale must return part of the price, not ${back} of ${G.invested(b)}`);
  is(G.sell(b), true, "sell"); is(G.jade, purse + back, "a sale pays the shown value"); is(G.sell(b), false, "sell twice"); is(G.jade, purse + back, "a second sale pays nothing"); is(G.sell(a), false, "sell an undone tower");
  G = game({ startJade: arrow.cost - 1 }); is(G.build("arrow", 3, 1), null, "build without the jade"); is(G.jade, arrow.cost - 1, "jade after an unaffordable build");
  G = game({ startJade: arrow.cost }); is(G.upgrade(G.build("arrow", 3, 1)), false, "upgrade without the jade"); is(G.jade, 0, "jade never goes negative");
  G = game(); G.build("arrow", 3, 5); G.startWave(); is(G.canUndo(), false, "undo once the wave runs"); is(G.startWave(), false, "start a wave during a wave");
  G.build("arrow", 5, 5); is(G.canUndo(), false, "undo a tower built mid-wave");

  // ground: water and rock refuse towers as Dawn Map says, highland adds range
  G = game({ terrain: { "3,1": "water", "4,1": "highland", "5,1": "rock" } });
  for (const [k, c] of [["water", 3], ["highland", 4], ["rock", 5]]) is(G.canBuild(c, 1), !!DawnMap.TERRAIN[k].build, `build on ${k}`);
  near(G.range(G.build("arrow", 4, 1)) - G.range(G.build("arrow", 7, 1)), E.TERRAIN_TUNING.highland.rangeAdd, "highland range");

  // speed: a ford slows walkers and carries swimmers
  const walked = (type, terrain, speedMul = 1) => { const g = game({ terrain, speedMul, waves: [{ groups: [[type, 1, 0.5]], hpMul: 1 }] }); g.startWave(); run(g, () => g.mons.length); const d = g.mons[0].dist; g.step(0.05); return g.mons[0].dist - d; };
  const ford = { "0,2": "water", "1,2": "water" };
  near(walked("neko", ford) / walked("neko", {}), E.TERRAIN_TUNING.water.groundSpeedMul, "walker speed in water");
  near(walked("kappa", ford) / walked("kappa", {}), E.TERRAIN_TUNING.water.aquaticSpeedMul, "swimmer speed in water");

  // combat: reward, slow, splash
  G = game(); G.build("arrow", 2, 1); G.build("arrow", 2, 3); let paid = 0; G.fx = { kill: (m, r) => { paid += r; } };
  let before = G.jade; G.startWave(); is(run(G, () => G.phase === "build"), true, "a cleared wave returns to building");
  is(G.kills, 1, "one kill"); is(paid, E.MONS.neko.reward, "kill reward"); is(G.jade, before + paid + E.waveBonus(1), "jade = kill reward + wave bonus"); is(G.gate, 20, "no leak, no gate damage");
  G = game({ waves: [{ groups: [["oni", 1, 0.5]], hpMul: 1 }] }); G.build("frost", 1, 1); let hitOn = null; G.fx = { hit: m => { hitOn = hitOn || m; } }; G.startWave(); run(G, () => hitOn);
  if (!hitOn) fail("rules: frost never hit"); else { is(hitOn.slowF, frost.slow, "frost slow"); const d = hitOn.dist; G.step(0.05); near(hitOn.dist - d, E.MONS.oni.speed * 1.25 * 0.05 * (1 - frost.slow), "slowed walk"); }
  const reach = type => { const g = game({ waves: [{ groups: [["oni", 4, 0.1]], hpMul: 1 }] }), n = []; g.build(type, 2, 1); g.fx = { hit: (m, pr) => { if (!n.length || n[0] === pr) n.push(pr); } }; g.startWave(); run(g, () => n.length); return n.length; };
  is(reach("arrow"), 1, "an arrow hits one monster"); if (reach("flame") < 2) fail("rules: a flame shot must splash on a crowd");
  if (!(flame.splash > 0)) fail("rules: flame has no splash");

  // the gate: a leak costs its gate damage; zero ends the round and freezes it
  G = game({ waves: [{ groups: [["oni", 1, 0.5]], hpMul: 1 }] }); G.startWave(); run(G, () => G.over);
  is(G.phase, "won", "surviving the last wave wins, leak or not"); is(G.gate, 20 - E.MONS.oni.gate, "leak damage"); is(G.leaks, 1, "leak count"); is(G.stars(), 2, "a scratched gate is not 3 stars");
  const starsAt = hp => { G.gate = hp; return G.stars(); };
  is(starsAt(20), 3, "stars on a full gate"); is(starsAt(10), 2, "stars at half gate"); is(starsAt(9), 1, "stars under half");
  G = game({ gateHp: 1, waves: [{ groups: [["orochi", 1, 0.5]], hpMul: 1 }] }); const t0 = G.build("arrow", 0, 5); let ends = 0; G.fx = { end: w => { ends++; is(w, false, "end result"); } }; G.startWave(); run(G, () => G.over);
  is(G.phase, "lost", "a dead gate loses"); is(G.gate, 0, "the gate stops at 0"); is(G.stars(), 0, "no stars for a loss");
  before = G.jade; G.step(1); is(ends, 1, "one end"); is(G.sell(t0), false, "sell after the end"); is(G.upgrade(t0), false, "upgrade after the end"); is(G.build("arrow", 5, 5), null, "build after the end"); is(G.startWave(), false, "wave after the end"); is(G.jade, before, "jade after the end");
}

(async () => {
  const where = process.env.DAWN_LIB_DIR ? "local " + process.env.DAWN_LIB_DIR : "live dawnstudio.app";
  global.DawnMap = await lib("dawn-map/v1/dawn-map.js");
  const DG = await lib("dawn-glyph/v1/dawn-glyph.js");
  ok(`shared libs loaded from ${where} (glyph ${DG.version}, map ${DawnMap.version})`);
  const E = require(path.join(__dirname, "..", "engine.js"));

  // 1. identity comes from the shared libs
  for (const m of Object.keys(E.MONS)) if (!DG.has(m) || DG.get(m).kind !== "monster") fail(`monster ${m} not in Dawn Glyph`);
  for (const m of Object.keys(E.UNLOCK)) if (!E.MONS[m]) fail(`unlock ${m} has no balance row`);
  for (const [k, T] of Object.entries(E.TOWERS)) if (!DG.has(T.glyph)) fail(`tower ${k} glyph ${T.glyph} not in Dawn Glyph`);
  const tun = DawnMap.checkTuning(E.TERRAIN_TUNING); if (tun.length) fail("terrain tuning: " + tun.join("; "));
  ok("identity: monsters/towers in Dawn Glyph, terrain tuning keeps Dawn Map meanings");

  // 2. generator over the whole 500-stage line
  const sigs = []; let prevD = 0;
  const minCost = Math.min(...Object.values(E.TOWERS).map(t => t.cost));
  for (let n = 1; n <= E.MAX_STAGE; n++) {
    const st = E.stage(n), e = DawnMap.validate(st.pts, st.cols, st.rows, 22);
    if (e.length) fail(`stage ${n}: route ${e[0]}`);
    const G = E.createGame(st);
    let ground = 0;
    for (let c = 0; c < st.cols; c++) for (let r = 0; r < st.rows; r++) if (G.canBuild(c, r) && G.pts.some(p => Math.hypot(p.x - c - 0.5, p.y - r - 0.5) <= 2.3)) ground++;
    if (ground < 20) fail(`stage ${n}: only ${ground} tower cells reach the path`);
    if (st.startJade < 2 * minCost) fail(`stage ${n}: opening jade ${st.startJade} buys < 2 towers`);
    if (n <= 100 && (st.cols < 16 || st.rows < 11)) fail(`stage ${n}: board ${st.cols}x${st.rows} smaller than 16x11`);
    if (!st.waves.length || st.waves.some(w => !w.groups.length)) fail(`stage ${n}: empty wave`);
    const D = E.difficulty(n);
    if (n > 1 && !E.isMilestone(n) && !E.isMilestone(n - 1) && D / prevD > 1.12) fail(`stage ${n}: cliff ${(D / prevD).toFixed(2)}x outside a milestone`);
    if (n > 1 && D < prevD * 0.9) fail(`stage ${n}: difficulty falls ${(D / prevD).toFixed(2)}x`);
    prevD = D;
    if (n <= E.CHAPTER_SIZE && n > 1 && !st.milestone) {
      const news = [st.newMonster, st.newTerrain, st.newTemplate].filter(Boolean);
      if (news.length > 1) fail(`stage ${n}: adds ${news.join("+")} at once (one new thing per stage)`);
    }
    if (st.milestone && !st.waves[st.waves.length - 1].groups.some(g => E.MONS[g[0]].boss || g[0] === "tamamo" || g[0] === "taotie")) fail(`stage ${n}: milestone without a boss wave`);
    const T = E.transpose(st); if (DawnMap.validate(T.pts, T.cols, T.rows, 22).length) fail(`stage ${n}: transposed route invalid`);
    sigs.push(st.template + "|" + Object.values(st.terrain).sort().filter((v, i, a) => a.indexOf(v) === i).join(",") + "|" + st.waves.map(w => w.groups.map(g => g[0]).sort().join("+")).join("/"));
  }
  for (let i = 0; i + 50 <= sigs.length; i += 10) { const d = new Set(sigs.slice(i, i + 50)).size; if (d < 40) fail(`stages ${i + 1}-${i + 50}: only ${d} distinct layouts (sameness)`); }
  ok(`generator: ${E.MAX_STAGE} stages valid, curve smooth, ground + economy checked`);

  // 3. play the shipped chapter
  const rows = [], casual = [];
  for (let n = 1; n <= E.PLAYABLE; n++) {
    const st = E.stage(n), b = bot(E, st, "smart"), idle = bot(E, st, "idle"), cas = bot(E, st, "casual");
    casual.push(cas);
    if (!b.won) fail(`stage ${n}: greedy bot lost (gate ${b.gate}, ${b.towers} towers) — too hard`);
    if (idle.won) fail(`stage ${n}: won with no towers — free win`);
    rows.push(`${n}:${b.won ? "W" : "L"}${b.stars}★g${b.gate}/${cas.won ? "W" + cas.stars : "L"}`);
  }
  // a challenge that climbs: a careless player cruises the opening, then has to start thinking
  if (casual.slice(0, 3).some(c => !c.won)) fail("casual play loses in stages 1-3 — the opening is not welcoming");
  const late = casual.slice(10).filter(c => !c.won || c.stars < 3).length;
  if (late < 4) fail(`casual play keeps 3 stars on ${10 - late}/10 of stages 11-20 — no climb`);
  ok("bot run (smart/casual) " + rows.join(" "));

  // 4. player-chosen difficulty: the top tier changes the named numbers and really is harder
  const H = E.MODES.hell, W0 = E.MODES[E.DEFAULT_MODE];
  if (!E.MODES.hell || !/地獄/.test(H.names.zh)) fail("top difficulty 地獄 (hell) missing");
  if (E.MODE_ORDER[E.MODE_ORDER.length - 1] !== "hell") fail("hell is not the top tier in MODE_ORDER");
  if (!(H.hp > 1 && H.speed > 1 && H.gateHp < W0.gateHp && H.jade < 1)) fail(`hell numbers not harder than ${E.DEFAULT_MODE}: ${JSON.stringify(H)}`);
  for (const n of [1, 7, 10, 20, 137]) {
    const w = E.stage(n), d = E.stage(n, E.DEFAULT_MODE), h = E.stage(n, "hell"), r = E.stage(n, "rest");
    if (JSON.stringify(w) !== JSON.stringify(d)) fail(`stage ${n}: stage(n) differs from stage(n, "${E.DEFAULT_MODE}") — default mode drifted`);
    if (h.gateHp !== H.gateHp || w.gateHp !== W0.gateHp) fail(`stage ${n}: hell gate ${h.gateHp} (want ${H.gateHp})`);
    if (h.speedMul !== H.speed || (w.speedMul || 1) !== 1) fail(`stage ${n}: hell speed ${h.speedMul} (want ${H.speed})`);
    if (h.startJade >= w.startJade) fail(`stage ${n}: hell opening jade ${h.startJade} not below ${w.startJade}`);
    h.waves.forEach((wv, i) => { if (Math.abs(wv.hpMul - w.waves[i].hpMul * H.hp) > 0.02) fail(`stage ${n} wave ${i + 1}: hell hpMul ${wv.hpMul} != ${w.waves[i].hpMul}x${H.hp}`); });
    if (JSON.stringify(h.waves.map(x => x.groups)) !== JSON.stringify(w.waves.map(x => x.groups))) fail(`stage ${n}: difficulty changed the wave roster (it must only change numbers)`);
    if (r.gateHp <= w.gateHp || r.startJade <= w.startJade) fail(`stage ${n}: rest is not gentler`);
    // a monster on hell really walks faster in the engine
    const gw = E.createGame(w), gh = E.createGame(h); gw.startWave(); gh.startWave();
    for (let i = 0; i < 60; i++) { gw.step(1 / 30); gh.step(1 / 30); }
    if (gw.mons.length && gh.mons.length && !(gh.mons[0].dist > gw.mons[0].dist * 1.15)) fail(`stage ${n}: hell monster not faster (${gh.mons[0].dist.toFixed(2)} vs ${gw.mons[0].dist.toFixed(2)})`);
    if (gw.mons.length && gh.mons.length && !(gh.mons[0].maxhp > gw.mons[0].maxhp)) fail(`stage ${n}: hell monster HP ${gh.mons[0].maxhp} not above ${gw.mons[0].maxhp}`);
  }
  let hellStars = 0, watchStars = 0, hellLoss = 0, restLoss = 0;
  for (let n = 1; n <= E.PLAYABLE; n++) {
    const w = bot(E, E.stage(n), "smart"), h = bot(E, E.stage(n, "hell"), "smart"), r = bot(E, E.stage(n, "rest"), "smart");
    watchStars += w.stars; hellStars += h.stars; if (!h.won) hellLoss++; if (!r.won) restLoss++;
  }
  if (restLoss) fail(`rest: greedy bot lost ${restLoss} stage(s) — the gentle tier is not gentle`);
  if (!(hellStars < watchStars && hellLoss >= 3)) fail(`hell is not a real top tier: bot stars ${hellStars} vs ${watchStars}, losses ${hellLoss}/20 (want >=3)`);
  ok(`difficulty: hell = HP x${H.hp}, speed x${H.speed}, campfire ${H.gateHp}, jade x${H.jade}; greedy bot ${watchStars}★ on ${E.DEFAULT_MODE} vs ${hellStars}★ / ${hellLoss} losses on 地獄, rest never lost`);
  // 4. the rules, one number at a time
  const was = fails; rules(E); if (fails === was) ok("rules: build, undo, upgrade, sell, terrain, slow, splash, rewards, leaks and stars on a hand-made stage");
  if (fails) { console.log(`check: ${fails} failure(s)`); process.exit(1); }
  console.log("check ok");
})().catch(e => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
