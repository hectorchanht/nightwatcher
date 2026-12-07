/* Night Watcher engine — rules, balance and the stage generator. No DOM: the page draws what this computes,
 * and tests/check.js plays it headless. Stages are data made from Dawn Map Lib route templates × the
 * Dawn Glyph monster roster × difficulty parameters, so the same code yields stage 1 or stage 500.
 * Needs DawnMap (https://dawnstudio.app/lib/dawn-map/v1/dawn-map.js) loaded first.
 */
(function (root, factory) {
  var lib = factory(function () { return root.DawnMap || (typeof globalThis !== "undefined" && globalThis.DawnMap); });
  if (typeof module === "object" && module.exports) module.exports = lib;
  else root.NWEngine = lib;
})(typeof self !== "undefined" ? self : this, function (getMap) {
  "use strict";
  function Map_() { var M = getMap(); if (!M) throw new Error("DawnMap not loaded"); return M; }

  /* ---------- balance (game-owned numbers; identity comes from the shared libs) ---------- */
  // Towers differ by feel: fast single shots / splash on a crowd / slow the horde.
  var TOWERS = {
    arrow: { glyph: "tower-arrow", el: "metal", cost: 50, dmg: 14, rate: 0.55, range: 2.6, splash: 0, slow: 0 },
    flame: { glyph: "tower-flame", el: "fire", cost: 85, dmg: 22, rate: 1.15, range: 2.3, splash: 0.9, slow: 0 },
    frost: { glyph: "tower-frost", el: "water", cost: 70, dmg: 7, rate: 0.75, range: 2.5, splash: 0, slow: 0.42 }
  };
  var UPG_COST = [0, 0.9, 1.4], UPG_DMG = [1, 1.7, 2.8], UPG_RANGE = [0, 0.15, 0.3], SELL_BACK = 0.7;
  // keyed by Dawn Glyph ids; speed in cells per second
  var MONS = {
    neko:    { hp: 34,   speed: 1.18, reward: 8,   gate: 1 },
    kappa:   { hp: 58,   speed: 0.86, reward: 10,  gate: 1, aquatic: true },
    tengu:   { hp: 42,   speed: 1.48, reward: 11,  gate: 1 },
    oni:     { hp: 150,  speed: 0.62, reward: 16,  gate: 2 },
    tamamo:  { hp: 110,  speed: 0.96, reward: 18,  gate: 2 },
    qiongqi: { hp: 70,   speed: 1.3,  reward: 13,  gate: 1 },
    xuangui: { hp: 220,  speed: 0.5,  reward: 18,  gate: 2, aquatic: true },
    bifang:  { hp: 55,   speed: 1.7,  reward: 12,  gate: 1 },
    dijiang: { hp: 22,   speed: 1.1,  reward: 5,   gate: 1 },
    taotie:  { hp: 260,  speed: 0.7,  reward: 24,  gate: 3 },
    orochi:  { hp: 1500, speed: 0.44, reward: 120, gate: 10, boss: true }
  };
  // Dawn Map Lib terrain meanings, Night Watcher's numbers (checkTuning guards the meaning)
  var TERRAIN_TUNING = { water: { groundSpeedMul: 0.7, aquaticSpeedMul: 1.25 }, highland: { rangeAdd: 0.6 } };
  var KNOB = { budget: 320, hpExp: 0.6 };
  var SPEED = 1.25, START_JADE = 160, GATE_HP = 20;
  function waveBonus(w) { return 25 + w * 5; }

  /* ---------- the saga: what each stage adds (one new thing at a time) ---------- */
  var UNLOCK = { neko: 1, kappa: 3, tengu: 5, oni: 8, tamamo: 10, qiongqi: 11, xuangui: 13, bifang: 15, dijiang: 17, taotie: 18, orochi: 20 };
  var TEMPLATE_AT = [[1, "serpentine-h"], [4, "double-bend"], [7, "u-turn"], [9, "stairs"], [14, "serpentine-v"], [20, "spiral"]];
  var TERRAIN_AT = { water: 6, highland: 12, rock: 16 };
  var CHAPTER_SIZE = 20, PLAYABLE = 20, MAX_STAGE = 500;
  var BOSSES = ["tamamo", "orochi", "taotie"];

  function isMilestone(n) { return n % 10 === 0; }
  // Difficulty: steady climb, spike on milestones, breathe out right after (Candy Crush rhythm).
  function difficulty(n) {
    var d = 1 + 0.085 * Math.min(n - 1, 19) + 0.045 * Math.max(0, Math.min(n, 100) - 20) + 0.02 * Math.max(0, n - 100);
    if (isMilestone(n)) d *= 1.06; else if (n % 10 === 1 && n > 1) d *= 0.97;
    return d;
  }
  function size(n) { return n <= 100 ? [16, 11] : [17, 12]; }

  /* ---------- player-chosen difficulty (doctrine 2026-12-07: a real top tier, player-adjustable) ----------
   * Applied on top of the stage curve. Each tier changes concrete numbers: monster HP, monster speed,
   * campfire (gate) HP and the opening jade. 守夜 is the shipped balance (the bot gates run on it). */
  var MODES = {
    rest:  { hp: 0.75, speed: 0.9,  gateHp: 30, jade: 1.2,  names: { zh: "安眠", en: "Restful", ja: "安眠", ko: "안면" } },
    watch: { hp: 1,    speed: 1,    gateHp: GATE_HP, jade: 1,    names: { zh: "守夜", en: "Watch", ja: "夜番", ko: "야경" } },
    hell:  { hp: 1.7,  speed: 1.25, gateHp: 10, jade: 0.85, names: { zh: "地獄", en: "Inferno", ja: "地獄", ko: "지옥" } }
  };
  var MODE_ORDER = ["rest", "watch", "hell"], DEFAULT_MODE = "watch";
  function modeOf(id) { return MODES[id] ? id : DEFAULT_MODE; }

  function stage(n, modeId) {
    var M = Map_(), mode = modeOf(modeId), MD = MODES[mode];
    n = Math.max(1, Math.min(MAX_STAGE, n | 0));
    var rng = M.rng((n * 2654435761) ^ 0x5eed), sz = size(n), cols = sz[0], rows = sz[1];
    var avail = TEMPLATE_AT.filter(function (t) { return t[0] <= n; }), intro = null;
    TEMPLATE_AT.forEach(function (t) { if (t[0] === n) intro = t[1]; });
    var template = intro || (isMilestone(n) && n > 20 ? avail[(n / 10) % avail.length][1] : avail[Math.floor(rng() * avail.length)][1]);
    var pts = M.route(template, cols, rows, rng, n <= 3 ? { lanes: 3 } : {});
    var cells = M.cells(pts), onPath = {};
    cells.forEach(function (p) { onPath[p[0] + "," + p[1]] = 1; });
    var terrain = {}, newTerrain = null;
    Object.keys(TERRAIN_AT).forEach(function (k) { if (TERRAIN_AT[k] === n) newTerrain = k; });
    function want(k) { return n === TERRAIN_AT[k] || (n > TERRAIN_AT[k] && rng() < 0.55); }
    if (want("water")) { // a ford: a run of path cells under water, one bank cell either side
      var at = 4 + Math.floor(rng() * Math.max(1, cells.length - 12)), run = 3 + Math.floor(rng() * 3);
      for (var i = at; i < Math.min(cells.length - 3, at + run); i++) terrain[cells[i][0] + "," + cells[i][1]] = "water";
    }
    function nearPath(c, r, d) { for (var dc = -d; dc <= d; dc++) for (var dr = -d; dr <= d; dr++) if (onPath[(c + dc) + "," + (r + dr)]) return true; return false; }
    function scatter(kind, count, near) {
      for (var tries = 0, put = 0; tries < 400 && put < count; tries++) {
        var c = Math.floor(rng() * cols), r = Math.floor(rng() * rows), k = c + "," + r;
        if (onPath[k] || terrain[k] || !nearPath(c, r, near) || nearPath(c, r, 0)) continue;
        terrain[k] = kind; put++;
      }
    }
    if (want("highland")) scatter("highland", 2 + Math.floor(rng() * 3), 1);
    if (want("rock")) scatter("rock", 3 + Math.floor(rng() * 4), 2);

    var pool = Object.keys(UNLOCK).filter(function (m) { return UNLOCK[m] <= n && !MONS[m].boss; });
    var newMon = null; Object.keys(UNLOCK).forEach(function (m) { if (UNLOCK[m] === n) newMon = m; });
    var W = n <= 2 ? 3 : n <= 6 ? 4 : n <= 14 ? 5 : n <= 60 ? 6 : 7;
    if (isMilestone(n)) W++;
    var D = difficulty(n), lenF = Math.sqrt(cells.length / 46);
    var hpMul = Math.pow(D, KNOB.hpExp), budget = KNOB.budget * D * lenF;
    var waves = [];
    for (var w = 0; w < W; w++) {
      var k = W > 1 ? w / (W - 1) : 1, wb = budget * (0.5 + 1.1 * k), groups = [];
      var picks = [];
      if (newMon && !MONS[newMon].boss && w >= 1) picks.push(newMon);
      var nGroups = Math.min(pool.length, 1 + Math.floor(k * 2 + rng() * 0.9));
      while (picks.length < nGroups) {
        var cand = pool[Math.floor(rng() * pool.length)];
        if (picks.indexOf(cand) < 0) picks.push(cand);
      }
      var last = w === W - 1, boss = null;
      if (last && isMilestone(n)) boss = n === 10 ? "tamamo" : n === 20 ? "orochi" : BOSSES[(n / 10) % BOSSES.length];
      if (boss && MONS[boss].boss) wb *= 0.6; // the boss itself carries the rest of the wave's weight
      picks.forEach(function (m, gi) {
        var share = wb / picks.length, unitHp = MONS[m].hp * hpMul;
        var count = Math.max(Math.ceil((3 + w * 1.5) / picks.length), Math.min(36, Math.round(share / unitHp)));
        groups.push([m, count, Math.max(0.32, 0.95 / MONS[m].speed - (gi ? 0.05 : 0))]);
      });
      if (boss) groups.push([boss, 1, 0.5]);
      waves.push({ groups: groups, hpMul: Math.round(hpMul * MD.hp * 100) / 100 });
    }
    var start = Math.round((START_JADE + Math.round(20 * Math.sqrt(n - 1)) + (n >= 40 ? 40 : 0)) * MD.jade);
    return { n: n, cols: cols, rows: rows, template: template, pts: pts, terrain: terrain, waves: waves, startJade: start, gateHp: MD.gateHp,
      mode: mode, speedMul: MD.speed,
      milestone: isMilestone(n), newMonster: newMon, newTerrain: newTerrain, newTemplate: intro, difficulty: Math.round(D * 1000) / 1000 };
  }
  /** Swap rows and columns (portrait phones get a tall board). Pure. */
  function transpose(st) {
    var t = {}; Object.keys(st.terrain).forEach(function (k) { var p = k.split(","); t[p[1] + "," + p[0]] = st.terrain[k]; });
    var o = JSON.parse(JSON.stringify(st)); o.cols = st.rows; o.rows = st.cols; o.terrain = t;
    o.pts = st.pts.map(function (p) { return [p[1], p[0]]; }); o.transposed = !st.transposed; return o;
  }

  /* ---------- one game ---------- */
  function noop() {}
  function createGame(st) {
    var M = Map_(), cells = M.cells(st.pts), onPath = {}, pts = cells.map(function (p) { onPath[p[0] + "," + p[1]] = 1; return { x: p[0] + 0.5, y: p[1] + 0.5 }; });
    var segs = [], len = 0;
    for (var i = 0; i < pts.length - 1; i++) { var a = pts[i], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y); segs.push({ a: a, b: b, len: l, from: len }); len += l; }
    var G = { st: st, cols: st.cols, rows: st.rows, cells: cells, pts: pts, onPath: onPath, pathLen: len, terrain: st.terrain,
      jade: st.startJade, gate: st.gateHp, gateMax: st.gateHp, wave: 0, phase: "build", towers: [], mons: [], projs: [],
      spawnQ: [], spawnT: 0, kills: 0, leaks: 0, earnKill: 0, earnBonus: 0, bossBounty: 0, time: 0, lastBuilt: null, uid: 0, fx: {} };
    function emit(name, a, b, c) { (G.fx[name] || noop)(a, b, c); }
    G.posAt = function (d) {
      if (d >= len) return pts[pts.length - 1];
      for (var i = 0; i < segs.length; i++) { var s = segs[i]; if (d <= s.from + s.len) { var k = s.len ? (d - s.from) / s.len : 0; return { x: s.a.x + (s.b.x - s.a.x) * k, y: s.a.y + (s.b.y - s.a.y) * k }; } }
      return pts[0];
    };
    G.towerAt = function (c, r) { for (var i = 0; i < G.towers.length; i++) if (G.towers[i].c === c && G.towers[i].r === r) return G.towers[i]; return null; };
    G.canBuild = function (c, r) {
      if (c < 0 || r < 0 || c >= G.cols || r >= G.rows) return false;
      var k = c + "," + r, t = G.terrain[k];
      if (G.onPath[k] || (t && !M.TERRAIN[t].build)) return false;
      return !G.towerAt(c, r);
    };
    G.range = function (tw) { return TOWERS[tw.type].range + UPG_RANGE[tw.lv - 1] + (G.terrain[tw.c + "," + tw.r] === "highland" ? TERRAIN_TUNING.highland.rangeAdd : 0); };
    G.dmg = function (tw) { return Math.round(TOWERS[tw.type].dmg * UPG_DMG[tw.lv - 1]); };
    G.upCost = function (tw) { return tw.lv >= 3 ? null : Math.round(TOWERS[tw.type].cost * UPG_COST[tw.lv]); };
    G.invested = function (tw) { var c = TOWERS[tw.type].cost, t = c; for (var l = 2; l <= tw.lv; l++) t += Math.round(c * UPG_COST[l - 1]); return t; };
    G.sellValue = function (tw) { return Math.floor(G.invested(tw) * SELL_BACK); };
    G.build = function (type, c, r) {
      var T = TOWERS[type]; if (!T || G.over || !G.canBuild(c, r) || G.jade < T.cost) return null;
      G.jade -= T.cost;
      var tw = { id: ++G.uid, type: type, c: c, r: r, x: c + 0.5, y: r + 0.5, lv: 1, cd: 0, target: null };
      G.towers.push(tw); G.lastBuilt = G.phase === "build" ? { tw: tw, wave: G.wave } : null;
      return tw;
    };
    // a tower placed this build phase can be taken back for its full price (misplaced = undo, no loss)
    G.canUndo = function () { var L = G.lastBuilt; return !!(L && G.phase === "build" && L.wave === G.wave && G.towers.indexOf(L.tw) >= 0 && L.tw.lv === 1); };
    G.undo = function () { if (!G.canUndo()) return false; var tw = G.lastBuilt.tw; G.towers.splice(G.towers.indexOf(tw), 1); G.jade += TOWERS[tw.type].cost; G.lastBuilt = null; return true; };
    G.upgrade = function (tw) { var c = G.upCost(tw); if (c == null || G.jade < c || G.over) return false; G.jade -= c; tw.lv++; if (G.lastBuilt && G.lastBuilt.tw === tw) G.lastBuilt = null; return true; };
    G.sell = function (tw) { var i = G.towers.indexOf(tw); if (i < 0 || G.over) return false; G.jade += G.sellValue(tw); G.towers.splice(i, 1); return true; };
    G.startWave = function () {
      if (G.phase !== "build" || G.over || G.wave >= st.waves.length) return false;
      var w = st.waves[G.wave]; G.wave++; G.phase = "wave"; G.spawnQ = []; G.lastBuilt = null;
      w.groups.forEach(function (g) { for (var i = 0; i < g[1]; i++) G.spawnQ.push({ type: g[0], gap: g[2], hpMul: MONS[g[0]].boss ? Math.sqrt(w.hpMul) : w.hpMul }); });
      G.spawnT = 0.4; return true;
    };
    G.stars = function () { if (G.phase !== "won") return 0; return G.gate >= G.gateMax ? 3 : G.gate >= G.gateMax / 2 ? 2 : 1; };
    function end(win) { G.over = true; G.phase = win ? "won" : "lost"; emit("end", win); }
    function speedOf(m) {
      var base = MONS[m.type].speed * SPEED * (st.speedMul || 1), p = G.posAt(m.dist), k = Math.floor(p.x) + "," + Math.floor(p.y), mul = 1;
      if (G.terrain[k] === "water") mul = MONS[m.type].aquatic ? TERRAIN_TUNING.water.aquaticSpeedMul : TERRAIN_TUNING.water.groundSpeedMul;
      return base * mul * (m.slowT > 0 ? 1 - m.slowF : 1);
    }
    function hit(m, pr, primary) {
      m.hp -= pr.dmg; m.flash = 0.13; m.hitT = 0.18;
      if (pr.slow) { m.slowT = 1.5; m.slowF = pr.slow; }
      if (pr.type === "flame") m.burnT = 1.2;
      emit("hit", m, pr, primary);
      if (m.hp <= 0) {
        var i = G.mons.indexOf(m); if (i >= 0) G.mons.splice(i, 1);
        var B = MONS[m.type], rew = Math.round(B.reward * Math.sqrt(m.hpMul));
        G.jade += rew; G.kills++; G.earnKill += rew; if (B.boss) G.bossBounty += rew;
        emit("kill", m, rew);
      }
    }
    G.step = function (dt) {
      if (G.over) return;
      G.time += dt;
      if (G.phase === "wave") {
        if (G.spawnQ.length) {
          G.spawnT -= dt;
          if (G.spawnT <= 0) {
            var q = G.spawnQ.shift(), B = MONS[q.type], hp = Math.round(B.hp * q.hpMul);
            var m = { id: ++G.uid, type: q.type, dist: 0, x: pts[0].x, y: pts[0].y, hp: hp, maxhp: hp, hpMul: q.hpMul, slowT: 0, slowF: 0, burnT: 0, flash: 0, hitT: 0, boss: !!B.boss, seed: (G.uid * 1.7) % 6.28 };
            G.mons.push(m); G.spawnT = q.gap; emit("spawn", m);
          }
        } else if (!G.mons.length) {
          var bonus = waveBonus(G.wave); G.jade += bonus; G.earnBonus += bonus;
          if (G.wave >= st.waves.length) { emit("waveClear", bonus); end(true); return; }
          G.phase = "build"; emit("waveClear", bonus);
        }
      }
      for (var i = G.mons.length - 1; i >= 0; i--) {
        var m = G.mons[i];
        if (m.slowT > 0) m.slowT -= dt; if (m.hitT > 0) m.hitT -= dt; if (m.flash > 0) m.flash -= dt; if (m.burnT > 0) m.burnT -= dt;
        m.dist += speedOf(m) * dt; var p = G.posAt(m.dist); m.x = p.x; m.y = p.y;
        if (m.dist >= len) {
          G.mons.splice(i, 1); G.gate -= MONS[m.type].gate; G.leaks++; emit("leak", m);
          if (G.gate <= 0) { G.gate = 0; end(false); return; }
        }
      }
      G.towers.forEach(function (tw) {
        tw.cd -= dt; var T = TOWERS[tw.type], rng = G.range(tw), best = null, bd = -1;
        G.mons.forEach(function (m) { if (m.dist > bd && Math.hypot(m.x - tw.x, m.y - tw.y) <= rng) { bd = m.dist; best = m; } });
        tw.target = best;
        if (best && tw.cd <= 0) {
          tw.cd = T.rate;
          var pr = { x: tw.x, y: tw.y - 0.2, ox: tw.x, oy: tw.y, tx: best, lx: best.x, ly: best.y, spd: 7, dmg: G.dmg(tw), type: tw.type, splash: T.splash, slow: T.slow };
          G.projs.push(pr); emit("fire", tw, pr);
        }
      });
      for (var j = G.projs.length - 1; j >= 0; j--) {
        var pr = G.projs[j], alive = pr.tx.hp > 0 && G.mons.indexOf(pr.tx) >= 0;
        if (alive) { pr.lx = pr.tx.x; pr.ly = pr.tx.y; }
        var dx = pr.lx - pr.x, dy = pr.ly - pr.y, d = Math.hypot(dx, dy) || 0.0001, stp = pr.spd * dt;
        pr.ang = Math.atan2(dy, dx);
        if (d <= stp + 0.07) {
          if (pr.splash > 0) { var hitAny = false; G.mons.slice().forEach(function (mm) { if (Math.hypot(mm.x - pr.lx, mm.y - pr.ly) <= pr.splash) { hitAny = true; hit(mm, pr, alive && mm === pr.tx); } }); if (!hitAny) emit("impact", pr); }
          else if (alive) hit(pr.tx, pr, true); else emit("impact", pr);
          G.projs.splice(j, 1);
        } else { pr.x += dx / d * stp; pr.y += dy / d * stp; }
      }
    };
    return G;
  }

  return { KNOB: KNOB, TOWERS: TOWERS, MONS: MONS, UNLOCK: UNLOCK, TERRAIN_TUNING: TERRAIN_TUNING, UPG_COST: UPG_COST, UPG_DMG: UPG_DMG,
    CHAPTER_SIZE: CHAPTER_SIZE, PLAYABLE: PLAYABLE, MAX_STAGE: MAX_STAGE,
    MODES: MODES, MODE_ORDER: MODE_ORDER, DEFAULT_MODE: DEFAULT_MODE, modeOf: modeOf,
    stage: stage, transpose: transpose, createGame: createGame, difficulty: difficulty, isMilestone: isMilestone, waveBonus: waveBonus };
});
