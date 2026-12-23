'use strict';
/* =====================================================================
   JARVIS FORCE — SPEED RUN: a side-scrolling ring race, one per sector.
   Fly through the rings to go faster and buy time. The guns never stop,
   everything in the way blows up, and the wrecks burst into stars.
   Loaded after game.js. It shares the jet, bullets, stars, explosions and
   radio with the rest of the game, but has its own update and render
   (srUpdate / srRender), so the vertical missions never touch this code.
   ===================================================================== */

const SR = {
  TOP: 146, BOT: 690,          // how high and low the jet can fly
  HZ: 690, GY: 764,            // horizon, and the line ground targets stand on
  PAY: .25,                    // star value here: wrecks fall so fast that full value would dwarf every other mission
  START_CLOCK: 12,
  RING_T: [1.05, .85, .72],    // seconds each ring adds, by difficulty
  GOLD_T: 2.5, CRASH_T: 1.5,
  UP: .09, DOWN: [.11, .15, .19], CRASH: .28, // throttle change for a ring, a miss (by difficulty) and a crash
  SPAN: 260, BOOST_V: 330, BOOST_LEN: 1.9, BOOST_RINGS: 6,
};
const srBase = s => 285 + s * 12;                       // px/s at zero throttle
const srUnlocked = s => !!save.lv[s * LEVELS_PER + 1]?.done; // opens halfway through the sector
const srRec = s => save.speed[s] || (save.speed[s] = { t: 0, m: [0, 0, 0] });
const SR_MEDALS = [{ ic: '🏁', n: 'Reach the finish' }, { ic: '⭕', n: 'Fly 90% of rings' }, { ic: '⏱️', n: 'Beat par time' }];
const srTime = t => t.toFixed(1) + 's';
const SRT = { // side-on stand-ins for things the vertical missions don't have
  drum: { hp: 10, r: 17, stars: 3 }, silo: { hp: 36, r: 26, stars: 12 }, radar: { hp: 26, r: 24, stars: 10 }, depot: { hp: 20, r: 22, stars: 9 },
};

CHATTER.speed = [['J', 'Rings give you speed and time. Guns are locked on. Try not to blink.'], ['J', 'I plotted this course myself. I could never fly it. Go on, then.'],
  ['M', 'Safeties are off, throttle\'s wired open. Don\'t scratch it!'], ['P', 'Go through ALL the rings! All of them!'], ['W', 'I\'m on the stopwatch. No pressure. Some pressure.']];
CHATTER.speedhot = [['P', 'TEN RINGS! TEN! IN A ROW!'], ['J', 'Ten in a row. I am recording this for training purposes.'], ['M', 'Now THAT is what I built it for!']];

/* ------------------------------ COURSE ------------------------------ */
function genSpeed(s) {
  const R = rng(9091 + s * 57), rings = [], ev = [], stars = [];
  const n = 48 + s * 4, step = 130 + s * 8, lo = SR.TOP + 80, hi = SR.BOT - 80;
  let x = 900, y = 420, mode = 0, left = 0, dir = 1;
  for (let i = 0; i < n; i++) {
    if (left-- <= 0) { mode = Math.floor(R() * 4); left = 4 + Math.floor(R() * 4); dir = R() < .5 ? -1 : 1; }
    const dy = mode === 0 ? (R() - .5) * 60 : mode === 1 ? dir * step * .7 : mode === 2 ? (i % 2 ? 1 : -1) * step * (.6 + R() * .4) : (R() - .5) * 2 * step;
    y += dy; if (y < lo || y > hi) { y = clamp(y, lo, hi) + (y < lo ? 1 : -1) * R() * 60; dir = -dir; }
    const r = 62 - s * 2.6, moving = s >= 2 && i > 6 && i % 6 === 3;
    const prev = rings[rings.length - 1];
    rings.push({ wx: x, y0: y, y, r, amp: moving ? 34 + s * 4 : 0, ph: R() * 6 });
    // a trail of stars along the racing line, on about half the gaps
    if (prev && R() < .55) for (let k = 1; k <= 5; k++) {
      const u = k / 6, e = u * u * (3 - 2 * u); stars.push({ wx: prev.wx + (x - prev.wx) * u, y: prev.y0 + (y - prev.y0) * e });
    }
    let gap = 340 + R() * 70;
    if (i % 8 === 6 && i < n - 1) { // a small gold ring off the line: worth the detour if you can make both
      gap += 190; const up = y > 420 ? -1 : 1;
      rings.push({ wx: x + gap * .5, y0: clamp(y + up * (120 + R() * 40), lo - 30, hi + 30), y: 0, r: 40, gold: 1, amp: 0, ph: 0 });
    }
    // something to shoot in every gap
    const mid = x + gap * .62, k = R(), ty = clamp(y + (R() - .5) * 160, lo, hi);
    if (i >= 1) {
      const pool = ['vee', 'drums', 'fighters', 'vee', 'mines', 'gunship', 'drums'].concat(s >= 1 ? ['divers', 'bomber'] : []).concat(s >= 3 ? ['bomber', 'gunship', 'fighters'] : []);
      const w = i === Math.floor(n * .45) || i === Math.floor(n * .85) ? 'carrier' : pool[Math.floor(k * pool.length)];
      const add = (type, dx, yy, vx, o) => ev.push({ wx: mid + dx, y: clamp(yy, SR.TOP, SR.BOT - 20), type, vx, ...o });
      switch (w) {
        case 'vee': for (let j = -2; j <= 2; j++) add('scout', Math.abs(j) * 34, ty + j * 38, -50); break;
        case 'drums': for (let j = 0; j < 5; j++) add('drum', (j % 2) * 16, ty + (j - 2) * 42, 0); break; // a wall of fuel: one hit takes the lot
        case 'fighters': for (let j = 0; j < 2 + (s >= 2); j++) add('fighter', j * 44, ty + (j - .7) * 84, -35, { sway: 26 }); break;
        case 'mines': for (let j = 0; j < 4; j++) add('mine', j * 46, ty + Math.sin(j * 2.1) * 70, 0); break;
        case 'gunship': add('gunship', 40, ty, -20, { sway: 20 }); break;
        case 'divers': for (let j = 0; j < 4; j++) add('diver', j * 90, ty + (j - 1.5) * 50, -170); break;
        case 'bomber': add('bomber', 60, ty, -60); add('scout', 0, ty - 60, -60); add('scout', 0, ty + 60, -60); break;
        case 'carrier': add('carrier', 120, 400, 95); break; // runs ahead of you, so there's time to break it
      }
    }
    for (let j = 0; j < 2; j++) if (R() < .72) ev.push({ wx: x + gap * (j * .5 + R() * .3), y: 0, type: ['silo', 'silo', 'radar', 'depot'][Math.floor(R() * 4)], vx: 0 });
    x += gap;
  }
  rings.sort((a, b) => a.wx - b.wx); ev.sort((a, b) => a.wx - b.wx);
  const len = x + 420;
  return { L: s * LEVELS_PER + 1, s, idx: 0, len: 1e9, tl: [], major: false, survivors: 0, rush: true, speed: true, tier: 0,
    label: `${s + 1}-R`, name: `Speed Run · ${SECTORS[s].name}`, rings, ev, stars, dist: len, par: Math.round(len / (srBase(s) + SR.SPAN * .8)) };
}

let sr = null; // the race in progress
function startSpeed(s) {
  newRun(genSpeed(s));
  sr = { d: 0, v: srBase(s), thr: .15, clock: SR.START_CLOCK, time: 0, rings: LV.rings.map(r => ({ ...r })), ev: LV.ev.slice(), stars: LV.stars.slice(),
    hit: 0, golds: 0, nRings: LV.rings.filter(r => !r.gold).length, streak: 0, bestStreak: 0, charge: 0, boost: 0, misT: .4, blasts: [], lines: [], light: 0, nextLight: 4,
    finished: false, tick: 9, roll: 0, art: srScenery(s) };
  run.total = LV.ev.length;
  Object.assign(P, { x: -60, y: 420, ly: 420, inv: 0 }); P.tx = null;
  banner = { a: 'SPEED RUN', b: 'Fly the rings. Beat the clock. Blow it all up', t: 2.6 };
  radio.q = []; radio.cur = null; chatter('speed', 1, true); if (radio.q[0]) radio.q[0].delay = 2.4;
}

/* ------------------------------ UPDATE ------------------------------ */
function srSpawn(ev) {
  const c = SRT[ev.type], d = c || ET[ev.type], s = LV.s, hp = d.hp * (1 + s * .5) * (ev.type === 'carrier' ? .8 : ev.type === 'gunship' ? .7 : 1);
  const ground = ev.type === 'silo' || ev.type === 'radar' || ev.type === 'depot';
  enemies.push({ type: ev.type, x: ev.wx - sr.d, y: ground ? SR.GY - 26 : ev.y, x0: ev.wx, y0: ev.y, vx: ev.vx, vy: 0, sway: ev.sway || 0, hp, maxHp: hp, r: d.r, t: 0, counted: true,
    ground, neutral: false, stars: Math.round((d.stars + 1) * (1 + s * .55)), ang: Math.PI / 2, flash: 0, prog: 0, arm: -1, dir: 1, spawnT: 9, aiming: 0, amp: 0, ty: 0, fire: 9, fireRate: 0, bay: 0, burst: 0 });
}
function srFire(dt) {
  // the whole arsenal, wired open: at least three barrels plus angled rounds, and rockets on every jet
  P.fireT -= dt;
  if (P.fireT <= 0) {
    P.fireT = Math.max(.05, ST.fireInt * (sr.boost > 0 ? .38 : .5));
    const n = Math.max(3, ST.streams), nose = P.x + 30;
    for (let i = 0; i < n; i++) addPB(nose, P.y + (i - (n - 1) / 2) * 9, 1180, (i - (n - 1) / 2) * 26, ST.dmg * (ST.streams >= 3 ? 1 : .6), 7, 'b');
    for (const a of [-.24, .24]) addPB(nose - 6, P.y, Math.cos(a) * 1120, Math.sin(a) * 1120, ST.dmg * .6, 6, 'b');
    if (ST.wings && (P.wingT ^= 1)) for (const a of [-.42, .42]) addPB(P.x, P.y, Math.cos(a) * 1050, Math.sin(a) * 1050, ST.wdmg, 6, 'w');
    parts.push({ kind: 'flash', x: nose + 8, y: P.y + rand(-6, 6), t: .06, max: .06, sz: 34, pin: 1 });
    if (Math.random() < .6) parts.push({ kind: 'debris', x: P.x, y: P.y + 6, vx: rand(-160, -60), vy: rand(40, 120), t: .5, max: .5, sz: 3, c: '#e8c06a', rot: rand(0, 6), vr: rand(-22, 22), g: 900, drag: .995 });
    SND.shot();
  }
  sr.misT -= dt;
  if (sr.misT <= 0) {
    sr.misT = ST.mis ? Math.max(.28, ST.misInt * .45) : .75; SND.missile();
    for (const k of [-1, 1]) addPB(P.x - 4, P.y + k * 10, 420, k * 210, Math.max(ST.mdmg, ST.dmg * 2.4), 8, 'm');
  }
  if (ST.las) { if (P.lasOn > 0) P.lasOn -= dt; else if ((P.lasT -= dt) <= 0) { P.lasOn = 1.7; P.lasT = ST.lasInt * .6; SND.laser(); } }
  if (ST.flak && (P.flakT -= dt) <= 0) { P.flakT = ST.flakInt; SND.flak(); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + gameT; pb.push({ x: P.x, y: P.y, vx: Math.cos(a) * 560, vy: Math.sin(a) * 560, dmg: ST.fdmg, r: 5, kind: 'f', life: .42 }); } }
  if (ST.drones && (P.droT -= dt) <= 0) { P.droT = .22; for (const d of dronePos()) addPB(d.x + 8, d.y, 1100, 0, ST.ddmg, 6, 'd'); }
}
function srBoost() {
  if (state !== 'play' || paused || run.endT > 0 || run.failT > 0 || sr.charge < 1 || sr.boost > 0) return;
  sr.charge = 0; sr.boost = SR.BOOST_LEN; SND.takeoff(); SND.flyby(); buzz(120, .8); flash = .18; shake = 6;
  texts.push({ x: P.x + 60, y: P.y - 44, s: 'BOOST!', c: '#5ad8ff', t: 1, sz: 22 });
  parts.push({ ring: true, x: P.x, y: P.y, r: 10, t: .5, c: '#7ff' });
}
function srPass(r) {
  const s = LV.s, d = save.diff, off = Math.abs(P.y - r.y), ok = off < r.r * (sr.boost > 0 ? 1.7 : 1) + 3;
  r.done = ok ? 1 : -1; r.t = 0;
  if (!ok) {
    if (r.gold || r.extra) return; // gold rings are a bonus: no penalty for leaving one
    if (sr.streak >= 5) texts.push({ x: P.x + 20, y: P.y - 40, s: 'STREAK LOST', c: '#ff7a6a', t: .8, sz: 14 });
    sr.streak = 0; sr.thr = Math.max(0, sr.thr - SR.DOWN[d]); SND.ricochet(sndPan(P.x)); return;
  }
  const dead = off < r.r * .28;
  sr.streak++; sr.bestStreak = Math.max(sr.bestStreak, sr.streak); if (r.gold) sr.golds++; else if (!r.extra) sr.hit++; // rings in the boss chase are extra
  sr.thr = Math.min(1, sr.thr + SR.UP * (r.gold ? 1.5 : 1));
  const add = r.gold ? SR.GOLD_T : SR.RING_T[d]; sr.clock += add;
  if (sr.boost <= 0) { const was = sr.charge; sr.charge = Math.min(1, sr.charge + (dead ? 1.6 : 1) / SR.BOOST_RINGS); if (was < 1 && sr.charge >= 1) { SND.charge(); texts.push({ x: P.x + 40, y: P.y + 52, s: 'BOOST READY', c: '#5ad8ff', t: 1.1, sz: 15 }); } }
  if (run.combo) { run.lastKill = gameT; run.comboT = CHAIN_WIN[0]; } // rings keep a kill chain alive
  dropStars(P.x + 50, r.y, Math.round((r.gold ? 16 : 3 + Math.min(sr.streak, 20) * .3) * (1 + s * .5)));
  SND.medal(r.gold ? 8 : (sr.streak - 1) % 8); buzz(r.gold ? 40 : 14, .35);
  sparks(P.x, r.y - r.r, r.gold ? '#ffd34d' : '#7df6ff', 6); sparks(P.x, r.y + r.r, r.gold ? '#ffd34d' : '#7df6ff', 6);
  texts.push({ x: P.x + 30, y: r.y - r.r - 12, s: `${r.gold ? 'GOLD ' : dead ? 'PERFECT ' : ''}+${add.toFixed(1)}s`, c: r.gold ? '#ffd34d' : dead ? '#fff' : '#7df6ff', t: .8, sz: r.gold || dead ? 17 : 14 });
  if (sr.streak === 10) chatter('speedhot', 1);
}
function srCrash(e) {
  if (sr.boost > 0 || P.inv > 0) { hurtEnemy(e, 1e9, true); return; }
  hurtEnemy(e, 1e9, true); P.inv = 1.1; sr.thr = Math.max(0, sr.thr - SR.CRASH); sr.clock = Math.max(.1, sr.clock - SR.CRASH_T); sr.streak = 0;
  run.hits = (run.hits || 0) + 1; shake = 11; stopFor(.06); buzz(80, .9); SND.clang(sndPan(P.x));
  texts.push({ x: P.x + 40, y: P.y - 40, s: `CRASH -${SR.CRASH_T.toFixed(1)}s`, c: '#ff5a4f', t: 1, sz: 18 });
}
function srUpdate(dt) {
  gameT += dt; levelT += dt; bgT += dt;
  if (banner && (banner.t -= dt) <= 0) banner = null;
  if (shake > 0) shake = Math.max(0, shake - 40 * dt);
  if (flash > 0) flash -= dt;
  updRadio(dt);
  const live = !sr.finished && run.failT <= 0;

  // ---- speed and clock
  if (sr.boost > 0) sr.boost -= dt;
  const want = run.failT > 0 ? 70 : srBase(LV.s) + SR.SPAN * sr.thr + (sr.boost > 0 ? SR.BOOST_V : 0) + (sr.finished ? 200 : 0);
  sr.v += (want - sr.v) * Math.min(1, dt * (sr.boost > 0 ? 6 : 2.6));
  sr.d += sr.v * dt; bgScroll = sr.d;
  if (live) {
    if (!sr.boss) sr.time += dt; sr.clock -= dt; // the race time stops at the line
    if (sr.clock < 5) { const k = Math.ceil(sr.clock); if (k < sr.tick) { sr.tick = k; SND.aim(); } } else sr.tick = 9;
    if (!sr.boss && sr.d + P.x >= LV.dist) { SND.takeoff(); buzz(200, .8); speedBoss(); } // over the line, and after the boss: bosses.js
    else if (sr.boss && sr.clock <= 0) speedBossAway();
    else if (sr.clock <= 0) {
      sr.clock = 0; run.failed = true; run.failT = 2.3; SND.warn(); run.objFail = 'Out of time.';
      banner = { a: 'OUT OF TIME', b: `${Math.round(sr.d / LV.dist * 100)}% of the course flown`, t: 2.4, warn: true };
    }
  }

  // ---- jet
  const ox = P.x, oy = P.y;
  if (sr.finished && run.endT < 2.6) P.x += 620 * dt;
  else if (levelT < .9) { P.x += (130 - P.x) * Math.min(1, dt * 5); P.tx = null; }
  else {
    const kx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0), ky = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
    if (kx || ky) { P.x += kx * 340 * dt; P.y += ky * 470 * ST.speed * dt; P.tx = null; }
    else if (pad.x || pad.y) { P.x += pad.x * 340 * dt; P.y += pad.y * 490 * ST.speed * dt; P.tx = null; }
    else if (P.tx != null) { const m = 1000 * ST.speed * dt; P.x += clamp(P.tx - P.x, -m, m); P.y += clamp(P.ty - P.y, -m, m); }
    P.x = clamp(P.x, 50, 330); P.y = clamp(P.y, SR.TOP, SR.BOT);
  }
  P.vx = (P.x - ox) / Math.max(dt, 1e-3);
  sr.vy = (sr.vy || 0) * .8 + (P.y - oy) / Math.max(dt, 1e-3) * .2;
  sr.roll += (clamp(sr.vy / 480, -1, 1) - sr.roll) * Math.min(1, dt * 9);
  P.inv -= dt;
  if (live && levelT > .7) srFire(dt); else P.lasOn = 0;

  // ---- rings
  for (const r of sr.rings) {
    r.x = r.wx - sr.d; r.y = r.y0 + (r.amp ? Math.sin(gameT * 1.5 + r.ph) * r.amp : 0);
    if (r.done) r.t += dt; else if (live && r.x <= P.x) srPass(r);
  }
  while (sr.rings.length && sr.rings[0].x < -160) sr.rings.shift();

  // ---- targets
  while (sr.ev.length && sr.ev[0].wx - sr.d < W + 90) srSpawn(sr.ev.shift());
  for (const e of enemies) {
    e.t += dt; e.flash -= dt;
    if (e.upd) { e.upd(e, dt); continue; }
    e.x += (e.vx - sr.v) * dt;
    if (e.type === 'carrier' && e.x < W - 90 && e.t < 5) e.x += (W - 90 - e.x) * Math.min(1, dt * 7); // holds station ahead of you, then falls back
    if (!e.ground) e.y = e.y0 + (e.sway ? Math.sin(e.t * 2.4 + e.x0) * e.sway : e.type === 'drum' ? Math.sin(e.t * 1.8 + e.y0) * 4 : 0);
    if (e.x < -80) { e.gone = true; continue; }
    if (live && !e.ground && !e.dead && Math.abs(e.x - P.x) < e.r * .75 + 22 && Math.abs(e.y - P.y) < e.r * .6 + 9) srCrash(e);
  }

  // ---- rounds
  for (const b of pb) {
    if (b.kind === 'm') {
      let best = null, bd = 1e12;
      for (const e of enemies) if (!e.dead && e.x > b.x - 20 && e.x < W + 20) { const q = dist2(b, e) * (e.ground ? .55 : 1); if (q < bd) { bd = q; best = e; } } // rockets favour the ground, which the guns can't reach
      const sp = Math.min(1000, Math.hypot(b.vx, b.vy) + 1500 * dt); let a = Math.atan2(b.vy, b.vx);
      if (best) { const da = ((Math.atan2(best.y - b.y, best.x - b.x) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; a += clamp(da, -9 * dt, 9 * dt); }
      b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
      if (Math.random() < .8) parts.push({ kind: 'smoke', x: b.x - 8, y: b.y, vx: -40, vy: rand(-8, 8), t: .4, max: .4, sz: rand(5, 8), grow: 14, drag: .96 });
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    if ((b.life != null && (b.life -= dt) <= 0) || b.x > W + 30 || b.x < -30 || b.y < 60) { b.dead = true; continue; }
    if (b.y > SR.GY + 6) { b.dead = true; if (b.kind === 'm') boom(b.x, b.y, 10); else if (Math.random() < .4) sparks(b.x, b.y, '#ffd9a0', 2); continue; }
    for (const e of enemies) {
      if (e.dead || e.nohit || e === b.lastHit || e.x > W + 24) continue;
      if ((b.x - e.x) ** 2 + (b.y - e.y) ** 2 < (e.r + b.r) ** 2) {
        hurtEnemy(e, b.dmg); impact(b.x, b.y, '#cfeeff');
        if (b.kind === 'b' && ST.tesla && Math.random() < ST.tesla) zap(e);
        if (b.pierce > 0) { b.pierce--; b.lastHit = e; } else b.dead = true;
        break;
      }
    }
  }
  pb = pb.filter(b => !b.dead);
  if (P.lasOn > 0) for (const e of enemies) if (!e.dead && e.x > P.x && Math.abs(e.y - P.y) < e.r + 14) hurtEnemy(e, ST.ldps * dt, true);

  speedBossTick();
  // ---- wrecks: fuel cooks off and takes its neighbours with it
  for (const e of enemies) if (e.dead && SRT[e.type]) sr.blasts.push({ x: e.x, y: e.y, t: .06, r: e.type === 'silo' ? 120 : 84 });
  for (const q of sr.blasts) if ((q.t -= dt) <= 0) {
    parts.push({ kind: 'fire', x: q.x, y: q.y, vx: 0, vy: -20, t: .35, max: .35, sz: q.r * .8, grow: 160, cap: q.r * 1.5, drag: .9, a: .9 });
    for (const e of enemies) if (!e.dead && dist2(e, q) < (q.r + e.r) ** 2) hurtEnemy(e, 45 * (1 + LV.s * .5), true);
  }
  sr.blasts = sr.blasts.filter(q => q.t > 0);
  enemies = enemies.filter(e => !e.gone && !e.dead);
  for (const b of booms2) if ((b.t -= dt) <= 0) { boom(b.x, b.y, b.r); SND.boom(b.r, sndPan(b.x)); }
  booms2 = booms2.filter(b => b.t > 0);

  // ---- stars
  while (sr.stars.length && sr.stars[0].wx - sr.d < W + 30) { const q = sr.stars.shift(), v = 1 + LV.s; run.baseDropped += v; pickups.push({ kind: 'star', trail: 1, v, x: q.wx - sr.d, y: q.y, vx: 0, vy: 0, t: 0, spin: 0 }); }
  const mag = Math.max(120, ST.mag * 1.15) * (sr.boost > 0 ? 2 : 1);
  for (const p of pickups) {
    p.t += dt;
    const dx = P.x - p.x, dy = P.y - p.y, d = Math.hypot(dx, dy) || 1;
    if ((d < mag || sr.finished) && p.t > .12) { const sp = 560 + sr.v * .7 + p.t * 60; p.vx = dx / d * sp; p.vy = dy / d * sp; }
    else if (p.trail) { p.vx = -sr.v; p.vy = 0; }
    else { p.vx += (-sr.v * .62 - p.vx) * Math.min(1, dt * 2.4); p.vy += ((p.y > SR.BOT - 60 ? -210 : 26) - p.vy) * Math.min(1, dt * 2.2); } // wreck stars get swept along, so you can reach them
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (d < P.r + 24) {
      p.dead = true;
      if (p.kind === 'star') { run.stars += p.v * SR.PAY * ST.fortune * DIFFS[save.diff].stars * comboMult(); run.baseCollected += p.v; SND.star(run.combo); }
      else if (live) { sr.clock += 1; SND.heal(); texts.push({ x: P.x + 40, y: P.y + 34, s: '+1.0s', c: '#4cdf8a', t: .8, sz: 15 }); } // hull repairs are no use here, so they're spare seconds
    } else if (p.x < -40) p.dead = true;
  }
  pickups = pickups.filter(p => !p.dead);

  // ---- fx (everything the world owns slides back past the jet)
  for (const p of parts) {
    if (p.delay > 0) { p.delay -= dt; p.x -= sr.v * .6 * dt; continue; }
    p.t -= dt;
    if (p.zap) continue;
    if (!p.pin) p.x -= sr.v * .6 * dt;
    if (p.ring) { p.r += (p.spd || 260) * dt; continue; }
    if (p.g) p.vy += p.g * dt;
    if (p.grow) p.sz = Math.min(p.cap || 1e4, p.sz + p.grow * dt);
    if (p.vr) p.rot = (p.rot || 0) + p.vr * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    const dr = p.drag ?? .94; p.vx *= dr; p.vy *= dr;
  }
  parts = parts.filter(p => p.t > 0 && p.x > -120);
  for (const t of texts) { t.t -= dt; t.y -= 26 * dt; }
  texts = texts.filter(t => t.t > 0);
  const rate = (sr.v - 260) / 9 + (sr.boost > 0 ? 40 : 0);
  if (rate > 0 && Math.random() < rate * dt) sr.lines.push({ x: W + 20, y: rand(70, H - 30), l: rand(60, 200) * sr.v / 400, k: rand(2, 3.4), a: rand(.08, .3) });
  for (const l of sr.lines) l.x -= sr.v * l.k * dt;
  sr.lines = sr.lines.filter(l => l.x > -l.l);
  if (LV.s === 4) { if ((sr.nextLight -= dt) <= 0) { sr.nextLight = rand(4, 8); sr.light = 1; SND.thunder(); } sr.light = Math.max(0, sr.light - dt * 2.2); }
  if (run.comboT > 0 && (run.comboT -= dt) <= 0) run.combo = 0;

  if (run.endT > 0 && (run.endT -= dt) <= 0 && !run.done) finishLevel(true);
  if (run.failT > 0 && (run.failT -= dt) <= 0 && !run.done) finishLevel(false);
}

/* ------------------------------ SCENERY ------------------------------ */
// Each sector gets a painted sky and three looping layers of its own landmarks, baked once per race and
// slid at different speeds. The floor is the sector's ground texture drawn in perspective.
const SR_SKY = [
  ['#1f6f9f', '#6db8d0', '#ffe3b4', '#fff3cf'], ['#24101a', '#8d3a28', '#ffa050', '#ffd28a'], ['#1a3048', '#5b87a2', '#dcecf3', '#f4fbff'],
  ['#2f5e55', '#8bb487', '#f5e6a6', '#fff6c9'], ['#141a22', '#36434f', '#83949c', '#a9b8bd'], ['#07060f', '#1c1230', '#5c2c8e', '#b56bff'],
];
const SR_LAND = [ // far, mid, near
  ['#7fb4bd', '#4f8f86', '#244f4c'], ['#8a4030', '#54261f', '#23100f'], ['#9dbccb', '#6f9ab0', '#2c4a5e'],
  ['#9ab08a', '#5f8262', '#28452f'], ['#5c6b72', '#3d4a4d', '#1a2224'], ['#3a2260', '#231a3e', '#0e0c1a'],
];
const SR_LW = 1080, SR_LH = 420; // one layer tile
function srLayer(paint) {
  const c = document.createElement('canvas'), k = Math.min(2, K); c.width = Math.round(SR_LW * k); c.height = Math.round(SR_LH * k);
  const g = c.getContext('2d'); g.scale(c.width / SR_LW, c.height / SR_LH); paint(g);
  return c;
}
// paint a thing at x, and again one tile over when it hangs across the seam
const srWrap = (g, x, w, fn) => { for (const q of [x, x - SR_LW, x + SR_LW]) if (q + w > 0 && q - w < SR_LW) { g.save(); g.translate(q, SR_LH); fn(); g.restore(); } };
function srRidge(g, R, col, haze, h, amp, sharp) {
  const ph = [R() * 6, R() * 6, R() * 6, R() * 6], f = x => { const u = x / SR_LW * 6.2832; let v = 0; [[2, .5], [5, .28], [9, .14], [17, .08]].forEach(([n, a], i) => { const q = Math.sin(u * n + ph[i]); v += a * (sharp ? 1 - 2 * Math.abs(q) : q); }); return SR_LH - h - amp * v; };
  const gr = g.createLinearGradient(0, SR_LH - h - amp, 0, SR_LH); gr.addColorStop(0, col); gr.addColorStop(1, haze);
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, SR_LH); for (let x = 0; x <= SR_LW; x += 4) g.lineTo(x, f(x)); g.lineTo(SR_LW, SR_LH); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.5; g.beginPath(); for (let x = 0; x <= SR_LW; x += 4) g[x ? 'lineTo' : 'moveTo'](x, f(x)); g.stroke();
}
function srTower(g, R, w, h, col, lit, broken) {
  const gr = g.createLinearGradient(-w / 2, 0, w / 2, 0); gr.addColorStop(0, shade(col, 1.25)); gr.addColorStop(.35, col); gr.addColorStop(1, shade(col, .6));
  g.fillStyle = gr; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(-w / 2, -h);
  if (broken) for (let i = 1; i < 5; i++) g.lineTo(-w / 2 + w * i / 5, -h - (R() - .3) * 22); else g.lineTo(-w / 4, -h - 8), g.lineTo(w / 4, -h - 8);
  g.lineTo(w / 2, -h + (broken ? 14 : 0)); g.lineTo(w / 2, 0); g.fill();
  for (let y = -h + 16; y < -10; y += 13) for (let x = -w / 2 + 6; x < w / 2 - 6; x += 10) { g.fillStyle = R() < .16 ? lit : 'rgba(6,12,18,.35)'; g.fillRect(x, y, 5, 7); }
}
function srScenery(s) {
  const R = rng(777 + s * 13), B = BIOMES[s], [far, mid, near] = SR_LAND[s], sky = SR_SKY[s], many = (n, fn) => { for (let i = 0; i < n; i++) fn(i, (i + R() * .7) / n * SR_LW); };
  const farL = srLayer(g => {
    srRidge(g, R, far, sky[2], B === 'core' ? 120 : 90, B === 'peaks' ? 90 : 46, B === 'peaks' || B === 'seas' || B === 'core');
    if (B === 'peaks') many(2, (i, x) => srWrap(g, x, 200, () => { // volcano, lit from inside
      g.fillStyle = shade(far, .8); g.beginPath(); g.moveTo(-190, 0); g.quadraticCurveTo(-60, -110, -26, -236); g.lineTo(26, -236); g.quadraticCurveTo(60, -110, 190, 0); g.fill();
      const q = g.createRadialGradient(0, -238, 2, 0, -238, 90); q.addColorStop(0, 'rgba(255,190,90,.95)'); q.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = q; g.fillRect(-90, -330, 180, 180);
      g.strokeStyle = 'rgba(255,150,60,.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(4, -234); g.quadraticCurveTo(12, -150, 44, -92); g.stroke();
    }));
    if (B === 'sprawl') many(11, (i, x) => { const w = 34 + R() * 34, h = 130 + R() * 170, b = R() < .5; srWrap(g, x, 80, () => { const r0 = rng(i * 7 + 3); srTower(g, r0, w, h, far, 'rgba(255,240,190,.5)', b); }); });
    if (B === 'core') many(9, (i, x) => { const w = 26 + R() * 40, h = 150 + R() * 190; srWrap(g, x, 80, () => { g.fillStyle = far; g.fillRect(-w / 2, -h, w, h); g.fillStyle = 'rgba(190,120,255,.8)'; g.fillRect(-w / 2 + 5, -h + 8, 2, h); g.fillRect(-w / 2, -h, w, 2); }); });
  });
  const midL = srLayer(g => {
    srRidge(g, R, mid, shade(mid, .8), 44, B === 'peaks' ? 60 : 24, B === 'peaks');
    if (B === 'isles') many(6, (i, x) => { const w = 34 + R() * 20, h = 90 + R() * 110, t = (R() - .5) * .22; srWrap(g, x, 110, () => { g.save(); g.rotate(t); srTower(g, rng(i + 40), w, h, '#6f8f96', 'rgba(255,225,160,.7)', true); g.restore(); g.fillStyle = mid; g.beginPath(); g.ellipse(0, 0, 100, 34, 0, 0, 7); g.fill(); }); });
    if (B === 'peaks') many(7, (i, x) => { const h = 90 + R() * 120, w = 60 + R() * 50; srWrap(g, x, 130, () => { g.fillStyle = shade(mid, 1.25); g.beginPath(); g.moveTo(-w, 0); g.lineTo(-6, -h); g.lineTo(6, 0); g.fill(); g.fillStyle = shade(mid, .75); g.beginPath(); g.moveTo(-6, -h); g.lineTo(w, 0); g.lineTo(4, 0); g.fill(); }); });
    if (B === 'seas') many(6, (i, x) => { const h = 70 + R() * 110, w = 70 + R() * 60, rig = i % 3 === 1; srWrap(g, x, 150, () => {
      if (rig) { g.strokeStyle = '#4d6474'; g.lineWidth = 5; g.beginPath(); for (const q of [-34, 34]) { g.moveTo(q * 1.3, 0); g.lineTo(q, -90); } g.moveTo(-44, 0); g.lineTo(34, -90); g.moveTo(44, 0); g.lineTo(-34, -90); g.stroke(); g.fillStyle = '#5d7686'; g.fillRect(-52, -104, 104, 16); g.lineWidth = 3; g.beginPath(); g.moveTo(10, -104); g.lineTo(10, -200); g.stroke(); g.fillStyle = '#ff5a4f'; g.fillRect(7, -204, 6, 6); return; }
      g.fillStyle = '#eef8fc'; g.beginPath(); g.moveTo(-w, 0); g.lineTo(-w * .5, -h * .7); g.lineTo(-w * .1, -h); g.lineTo(w * .1, 0); g.fill();
      g.fillStyle = '#a9cadb'; g.beginPath(); g.moveTo(-w * .1, -h); g.lineTo(w * .45, -h * .55); g.lineTo(w, 0); g.lineTo(w * .08, 0); g.fill(); }); });
    if (B === 'sprawl') many(8, (i, x) => { const w = 50 + R() * 40, h = 90 + R() * 150; srWrap(g, x, 90, () => { srTower(g, rng(i + 90), w, h, '#7c8a78', 'rgba(255,230,150,.75)', true); g.fillStyle = 'rgba(62,130,70,.9)'; for (let q = 0; q < 6; q++) { const r0 = rng(i * 9 + q)(); g.beginPath(); g.ellipse(-w / 2 + w * q / 5, -h + 6, 11, 12 + r0 * 34, 0, 0, 7); g.fill(); } }); });
    if (B === 'storm') many(5, (i, x) => { const h = 150 + R() * 60, a = R() * 2, py = i % 2; srWrap(g, x, 100, () => { g.strokeStyle = '#8b999e'; g.lineWidth = py ? 2.5 : 5; g.beginPath();
      if (py) { for (const q of [-1, 1]) { g.moveTo(q * 24, -20); g.lineTo(q * 4, -h); } for (let y = 0; y < 5; y++) { g.moveTo(-22 + y * 4, -30 - y * 26); g.lineTo(18 - y * 4, -56 - y * 26); } g.moveTo(-34, -h + 20); g.lineTo(34, -h + 20); g.stroke(); return; }
      g.moveTo(0, -20); g.lineTo(0, -h); g.stroke(); g.fillStyle = '#b4c0c4'; for (let q = 0; q < 3; q++) { g.save(); g.translate(0, -h); g.rotate(a + q * 2.094); g.beginPath(); g.moveTo(-4, 0); g.lineTo(-1, -66); g.lineTo(4, 0); g.fill(); g.restore(); } }); });
    if (B === 'core') many(7, (i, x) => { const w = 50 + R() * 50, h = 80 + R() * 150, c = R() < .5 ? '95,224,255' : '200,110,255'; srWrap(g, x, 90, () => { const q = g.createLinearGradient(-w / 2, 0, w / 2, 0); q.addColorStop(0, '#4a3f74'); q.addColorStop(.4, mid); q.addColorStop(1, '#120d22'); g.fillStyle = q; rrOn(g, -w / 2, -h, w, h + 10, 8); g.fill(); for (let y = -h + 16; y < -10; y += 24) { g.fillStyle = `rgba(${c},.28)`; g.fillRect(-w / 2, y - 3, w, 9); g.fillStyle = `rgba(${c},.95)`; g.fillRect(-w / 2, y, w, 3); } }); });
  });
  const nearL = srLayer(g => { // dark foliage, rock or plating right on the horizon
    srRidge(g, R, shade(near, 1.25), near, 16, B === 'core' ? 5 : 12, B === 'peaks' || B === 'core');
    many(14, (i, x) => { const h = 20 + R() * 34, w = 24 + R() * 34; srWrap(g, x, 70, () => { g.fillStyle = shade(near, 1.12);
      if (B === 'isles' || B === 'sprawl' || B === 'storm') for (let q = 0; q < 5; q++) { const r0 = rng(i * 5 + q); g.beginPath(); g.arc((r0() - .5) * w * 1.6, -r0() * h, 8 + r0() * 14, 0, 7); g.fill(); }
      else if (B === 'core') { g.fillRect(-w / 2, -h, w, h); g.fillStyle = 'rgba(200,110,255,.8)'; g.fillRect(-w / 2, -h, w, 2); }
      else { g.beginPath(); g.moveTo(-w, 0); g.lineTo(-w * .3, -h); g.lineTo(w * .2, -h * .7); g.lineTo(w, 0); g.fill(); } }); });
  });
  const cloud = srLayer(g => many(9, (i, x) => { const y = -SR_LH + 40 + R() * (SR_LH - 100), sz = 46 + R() * 60; srWrap(g, x, 260, () => {
    for (let q = 0; q < 9; q++) { const r0 = rng(i * 31 + q), cx = (q - 4) * sz * .42 + r0() * 14, cy = y - Math.sin(q / 8 * 3.14) * sz * .4 + r0() * 12, rr0 = sz * (.4 + r0() * .4);
      const c = g.createRadialGradient(cx - rr0 * .2, cy - rr0 * .35, 2, cx, cy, rr0), col = B === 'storm' ? '70,82,94' : B === 'peaks' ? '120,58,44' : B === 'core' ? '86,46,140' : '255,255,255';
      c.addColorStop(0, `rgba(${col},.5)`); c.addColorStop(1, `rgba(${col},0)`); g.fillStyle = c; g.fillRect(cx - rr0, cy - rr0, rr0 * 2, rr0 * 2); } }); }));
  return { layers: [[cloud, .05, 480], [farL, .12, SR.HZ + 4], [midL, .3, SR.HZ + 6], [nearL, .62, SR.HZ + 10]] };
}
function rrOn(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }

function srDrawWorld() {
  const s = LV.s, sky = SR_SKY[s];
  const g = ctx.createLinearGradient(0, 0, 0, SR.HZ); g.addColorStop(0, sky[0]); g.addColorStop(.55, sky[1]); g.addColorStop(1, sky[2]);
  ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, SR.HZ + 40);
  const sx = W * .7, sy = SR.HZ - 150, h = ctx.createRadialGradient(sx, sy, 8, sx, sy, 230); // low sun (or the Core's glow)
  h.addColorStop(0, sky[3]); h.addColorStop(.13, sky[3]); h.addColorStop(.17, 'rgba(255,255,255,.22)'); h.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = s === 4 ? .25 : s === 5 ? .4 : .8; ctx.fillStyle = h; ctx.fillRect(sx - 230, sy - 230, 460, 460); ctx.globalAlpha = 1;
  if (sr.light > 0) { ctx.fillStyle = `rgba(210,225,255,${sr.light * .45})`; ctx.fillRect(-20, 0, W + 40, SR.HZ); }
  for (const [c, k, base] of sr.art.layers) {
    const off = (sr.d * k) % SR_LW;
    for (let x = -off; x < W + 20; x += SR_LW) ctx.drawImage(c, x - 10, base - SR_LH, SR_LW + 1, SR_LH);
  }
  // the floor, one strip at a time: each strip is a row of the texture, wider and faster the closer it is
  const im = GROUND[BIOMES[s]], S = SECTORS[s], e = 26, plane = SR.GY - SR.HZ + e;
  const fl = ctx.createLinearGradient(0, SR.HZ, 0, H); fl.addColorStop(0, S.sea[0]); fl.addColorStop(1, S.sea[1]);
  ctx.fillStyle = fl; ctx.fillRect(-20, SR.HZ, W + 40, H - SR.HZ + 20);
  if (im) {
    const px = im.width / GT;
    for (let y = SR.HZ; y < H + 12;) {
      const near = (y - SR.HZ + e) / plane, st = y < SR.HZ + 60 ? 3 : 5, z = 9000 / (y - SR.HZ + e), tw = GT * near;
      const sy0 = ((z * 2.2) % (GT - 24)) * px, off = ((sr.d * near + tw * 40 - (W / 2) * (1 - near)) % tw + tw) % tw;
      for (let x = -off; x < W + 20; x += tw) ctx.drawImage(im, 0, sy0, im.width, Math.max(2, 9000 / (y - SR.HZ + e) - 9000 / (y + st - SR.HZ + e)) * 2.2 * px, x - 10, y, tw + 1, st + .6);
      y += st;
    }
  }
  const hz = ctx.createLinearGradient(0, SR.HZ, 0, SR.HZ + 90); hz.addColorStop(0, sky[2]); hz.addColorStop(1, 'rgba(255,255,255,0)'); // haze where floor meets sky
  ctx.globalAlpha = .5; ctx.fillStyle = hz; ctx.fillRect(-20, SR.HZ, W + 40, 90); ctx.globalAlpha = 1;
}

/* ------------------------------ DRAWING ------------------------------ */
function srDrawRing(r, front) {
  if (r.x > W + 60 || r.x < -140) return;
  const next = sr.next === r, c = r.done === 1 ? [125, 255, 170] : r.done ? [255, 90, 80] : r.gold ? [255, 205, 70] : [90, 226, 255];
  const grow = r.done === 1 ? 1 + r.t * 1.3 : 1, a = r.done === 1 ? Math.max(0, 1 - r.t * 2.2) : r.done ? .4 : 1;
  if (a <= 0) return;
  const ry = r.r * grow, rx = ry * .34, col = (k, o) => `rgba(${c.map(v => Math.round(Math.min(255, v * k)))},${o})`, a0 = front ? -Math.PI / 2 : Math.PI / 2, a1 = a0 + Math.PI;
  ctx.save(); ctx.translate(r.x, r.y); ctx.globalAlpha = a;
  const arc = (w, st, dx = 0) => { ctx.strokeStyle = st; ctx.lineWidth = w; ctx.beginPath(); ctx.ellipse(dx, 0, rx, ry, 0, a0, a1); ctx.stroke(); };
  arc(15, 'rgba(6,14,24,.55)'); arc(11, front ? '#dfe8ef' : '#76838f'); arc(8, col(front ? .85 : .5, 1)); if (front) arc(2.5, 'rgba(255,255,255,.85)', 2);
  for (let i = 0; i < 10; i++) { // chase lights
    const t = i / 10 * 6.2832 + gameT * 1.4, inFront = Math.cos(t) > 0; if (inFront !== front) continue;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(Math.cos(t) * rx, Math.sin(t) * ry, 2.6, 0, 7); ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter'; arc(next ? 26 + Math.sin(gameT * 9) * 5 : 20, col(1, next ? .28 : .14));
  if (!front && !r.done) { ctx.fillStyle = col(1, next ? .13 : .06); ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 7); ctx.fill(); }
  ctx.restore();
}
function srDrawTarget(e) {
  if (e.paint) return e.paint(e);
  if (!SRT[e.type]) { // a rendered Legion drone, turned nose-left and rolled onto its side
    if (JETS[e.type]) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .55; const f = e.r * (1.2 + Math.random() * .6); ctx.drawImage(SPR.fire, e.x + e.r * .7, e.y - e.r * .28, f, e.r * .56); ctx.restore(); }
    const k = e.type === 'carrier' ? .8 : 1, sq = e.type === 'mine' ? 1 : e.type === 'carrier' ? .62 : .6;
    ctx.save(); ctx.translate(e.x, e.y); ctx.scale(k, k * sq); ctx.rotate(Math.PI / 2); ctx.translate(-e.x, -e.y);
    rasterFlash = Math.max(0, e.flash); try { drawEnemy0(e); } finally { rasterFlash = 0; ctx.restore(); }
    if (e.type === 'carrier' && e.hp < e.maxHp) { ctx.fillStyle = 'rgba(6,14,26,.7)'; ctx.fillRect(e.x - 40, e.y - 84, 80, 6); ctx.fillStyle = '#ff6a4a'; ctx.fillRect(e.x - 40, e.y - 84, 80 * Math.max(0, e.hp / e.maxHp), 6); }
    return;
  }
  ctx.save(); ctx.translate(e.x, e.y);
  const metal = (w, a, b, c) => { const g = ctx.createLinearGradient(-w, 0, w, 0); g.addColorStop(0, a); g.addColorStop(.35, b); g.addColorStop(1, c); return e.flash > 0 ? '#fff' : g; };
  if (e.ground) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(10, 27, 36, 7, 0, 0, 7); ctx.fill(); }
  switch (e.type) {
    case 'drum': // fuel drum slung under a small lift pod
      ctx.fillStyle = metal(10, '#8d98a4', '#4d5761', '#22282e'); rr(-9, -18, 18, 7, 3); ctx.fill();
      ctx.fillStyle = `rgba(120,220,255,${.4 + .3 * Math.sin(e.t * 14)})`; ctx.fillRect(-12, -19, 3, 4); ctx.fillRect(9, -19, 3, 4);
      ctx.fillStyle = metal(12, '#ff9a5a', '#d8472c', '#701a12'); rr(-12, -10, 24, 28, 4); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(-12, -3, 24, 2); ctx.fillRect(-12, 9, 24, 2);
      ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(6, 8); ctx.lineTo(-6, 8); ctx.fill(); break;
    case 'silo':
      for (const [x, h] of [[13, 44], [-11, 56]]) { ctx.save(); ctx.translate(x, 0); ctx.fillStyle = metal(15, '#c9d2d8', '#7f8a93', '#343b43'); ctx.beginPath(); ctx.moveTo(-14, 26); ctx.lineTo(-14, 34 - h); ctx.quadraticCurveTo(0, 18 - h, 14, 34 - h); ctx.lineTo(14, 26); ctx.fill();
        ctx.fillStyle = '#c23327'; ctx.fillRect(-14, 6, 28, 7); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(-14, 38 - h, 28, 2); ctx.restore(); } break;
    case 'radar':
      ctx.fillStyle = metal(12, '#8f9aa4', '#58626c', '#282e35'); ctx.beginPath(); ctx.moveTo(-14, 26); ctx.lineTo(-5, -10); ctx.lineTo(5, -10); ctx.lineTo(14, 26); ctx.fill();
      ctx.save(); ctx.translate(0, -14); ctx.rotate(-.5 + Math.sin(e.t * 1.6) * .3); ctx.fillStyle = metal(20, '#dfe6ea', '#98a4ad', '#4a545d'); ctx.beginPath(); ctx.ellipse(0, 0, 8, 22, 0, 0, 7); ctx.fill(); ctx.strokeStyle = '#30363d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-18, 0); ctx.stroke(); ctx.fillStyle = '#ff4a3d'; ctx.beginPath(); ctx.arc(-18, 0, 3, 0, 7); ctx.fill(); ctx.restore(); break;
    case 'depot':
      for (const [x, y] of [[-15, 8], [9, 8], [-3, -13]]) { ctx.save(); ctx.translate(x, y); ctx.fillStyle = metal(12, '#caa24c', '#8f6b26', '#4b3511'); ctx.fillRect(-11, -4, 23, 21); ctx.strokeStyle = 'rgba(40,24,6,.7)'; ctx.lineWidth = 2; ctx.strokeRect(-10, -3, 21, 19); ctx.beginPath(); ctx.moveTo(-10, -3); ctx.lineTo(11, 16); ctx.stroke(); ctx.restore(); } break;
  }
  ctx.restore();
}
function srDrawJet() {
  const hot = sr.boost > 0, k = 1.08, sq = .5 + Math.abs(sr.roll) * .3; // level flight shows the jet edge-on; climbing and diving roll the wings into view
  ctx.save(); ctx.translate(P.x, P.y); ctx.rotate(sr.roll * .32);
  ctx.globalCompositeOperation = 'lighter'; // afterburner grows with the throttle
  const l = (30 + sr.thr * 46 + (hot ? 70 : 0)) * rand(.85, 1.12);
  ctx.globalAlpha = .75; ctx.drawImage(SPR.fire, -28 - l, -9, l + 12, 18);
  ctx.globalAlpha = .9; ctx.fillStyle = hot ? '#bff3ff' : '#ffe3a8'; ctx.beginPath(); ctx.moveTo(-28, -4); ctx.lineTo(-28 - l * .6, 0); ctx.lineTo(-28, 4); ctx.fill();
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  ctx.save(); ctx.scale(k, k * sq); ctx.rotate(Math.PI / 2);
  const id = save.ship, ras = RASTER[id === 'ember' ? 'jet' : 'ship_' + id]; rasterBank = sr.roll;
  if (ras) drawRaster(ras, 0, 0); else { const art = shipArt(id); ctx.drawImage(art.art, -art.size / 2, -art.size / 2, art.size, art.size); }
  rasterBank = 0; ctx.restore();
  if (hot) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(150,235,255,.75)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-34, -26); ctx.quadraticCurveTo(62, -20, 58, 0); ctx.quadraticCurveTo(62, 20, -34, 26); ctx.stroke(); }
  ctx.restore();
  for (const d of dronePos()) { ctx.fillStyle = '#b48cff'; ctx.beginPath(); ctx.arc(d.x, d.y, 7, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(d.x, d.y, 2.5, 0, 7); ctx.fill(); }
}
function srDrawFx(add) {
  for (const p of parts) {
    const hot = p.kind === 'flash' || p.kind === 'fire'; if (hot !== add || p.delay > 0) continue;
    const life = Math.max(0, p.t / (p.max || .4));
    if (p.zap) { ctx.globalAlpha = life; ctx.strokeStyle = '#bfefff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); for (let k = 1; k < 6; k++) ctx.lineTo(p.x + (p.x2 - p.x) * k / 6 + rand(-9, 9), p.y + (p.y2 - p.y) * k / 6 + rand(-9, 9)); ctx.lineTo(p.x2, p.y2); ctx.stroke(); }
    else if (hot) { ctx.globalAlpha = Math.min(1, Math.pow(life, p.kind === 'flash' ? .5 : 1.4) * (p.kind === 'flash' ? .9 : .5) * (p.a ?? 1)); ctx.drawImage(SPR.fire, p.x - p.sz / 2, p.y - p.sz / 2, p.sz, p.sz); }
    else if (p.kind === 'smoke') { ctx.globalAlpha = Math.pow(life, .7) * .85; ctx.drawImage(SPR.smoke, p.x - p.sz / 2, p.y - p.sz / 2, p.sz, p.sz); }
    else if (p.kind === 'debris') { ctx.globalAlpha = Math.min(1, life * 1.4); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0); ctx.fillStyle = p.c; ctx.fillRect(-p.sz / 2, -p.sz / 4, p.sz, p.sz / 2); ctx.restore(); }
    else if (p.ring) { ctx.strokeStyle = p.c; ctx.globalAlpha = Math.min(1, Math.max(0, p.t * 2)); ctx.lineWidth = p.lw || 3; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.stroke(); }
    else { ctx.globalAlpha = Math.pow(life, .7); ctx.fillStyle = p.c; ctx.fillRect(p.x - p.sz / 2, p.y - p.sz / 2, p.sz, p.sz); }
  }
  ctx.globalAlpha = 1;
}
function srRender() {
  ctx.save();
  if (shake > 0) { const s = shake * .5; ctx.translate(Math.sin(gameT * 61) * s, Math.cos(gameT * 47) * s * .7); }
  sr.next = sr.rings.find(r => !r.done && !r.gold) || null;
  srDrawWorld();
  if (P.x < W) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(P.x + 26, SR.GY + 22, 40 - (SR.BOT - P.y) * .03, 7, 0, 0, 7); ctx.fill(); }
  for (const e of enemies) if (e.ground) srDrawTarget(e);
  // finish gate
  const fx = LV.dist - sr.d;
  if (fx < W + 60 && fx > -80) {
    for (let i = 0; i < 34; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#f4f8fb' : '#10151c'; ctx.fillRect(fx + j * 17, 96 + i * 20, 17, 20); }
    ctx.fillStyle = '#ffcc33'; ctx.fillRect(fx - 5, 90, 5, 690); ctx.fillRect(fx + 34, 90, 5, 690);
  }
  for (const r of sr.rings) srDrawRing(r, false);
  for (const e of enemies) if (!e.ground) srDrawTarget(e);
  for (const p of pickups) {
    if (p.kind !== 'star') { // spare seconds: a little stopwatch
      ctx.fillStyle = '#0d2a1c'; ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, 7); ctx.fill(); ctx.strokeStyle = '#4cdf8a'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#4cdf8a'; ctx.fillRect(p.x - 3, p.y - 17, 6, 5);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y - 6); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x + 5, p.y); ctx.stroke(); continue;
    }
    const r = p.v >= 10 ? 11 : p.v >= 5 ? 9 : 7;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .5; ctx.drawImage(SPR.sun, p.x - r * 2.1, p.y - r * 2.1, r * 4.2, r * 4.2);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = p.v >= 10 ? '#fff1a8' : '#ffcc33'; star(p.x, p.y, r, p.spin + p.t * 3); ctx.fill(); ctx.strokeStyle = 'rgba(110,62,0,.55)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.8)'; star(p.x - r * .18, p.y - r * .18, r * .42, p.spin + p.t * 3); ctx.fill();
  }
  srDrawFx(false);
  // rounds
  ctx.globalCompositeOperation = 'lighter';
  if (P.lasOn > 0) { const w = 10 + Math.sin(gameT * 50) * 3, g = ctx.createLinearGradient(0, P.y - w * 2, 0, P.y + w * 2); g.addColorStop(0, 'rgba(180,140,255,0)'); g.addColorStop(.5, 'rgba(230,210,255,.95)'); g.addColorStop(1, 'rgba(180,140,255,0)'); ctx.fillStyle = g; ctx.fillRect(P.x + 34, P.y - w * 2, W, w * 4); }
  for (const b of pb) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx));
    if (b.kind === 'm') { ctx.globalAlpha = .7; ctx.drawImage(SPR.fire, -26, -8, 22, 16); ctx.globalAlpha = 1; ctx.fillStyle = '#fff4dc'; ctx.fillRect(-7, -2.2, 15, 4.4); }
    else { const c = b.kind === 'w' ? '150,240,255' : b.kind === 'd' ? '190,150,255' : b.kind === 'f' ? '255,157,82' : '255,214,120'; ctx.fillStyle = `rgba(${c},.38)`; ctx.fillRect(-13, -3.5, 24, 7); ctx.fillStyle = `rgb(${c})`; ctx.fillRect(-11, -1.4, 22, 2.8); ctx.fillStyle = '#fff'; ctx.fillRect(-2, -.8, 13, 1.6); }
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  if (P.x < W + 80 && (P.inv <= 0 || Math.floor(gameT * 20) % 2 === 0)) srDrawJet();
  for (const r of sr.rings) srDrawRing(r, true);
  ctx.globalCompositeOperation = 'lighter'; srDrawFx(true); ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#fff'; for (const l of sr.lines) { ctx.globalAlpha = l.a; ctx.fillRect(l.x, l.y, l.l, 1.6); } ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const t of texts) { ctx.globalAlpha = Math.min(1, t.t * 2); ctx.font = `800 ${t.sz || 14}px Orbitron, sans-serif`; const tx = clamp(t.x, 90, W - 90); ctx.strokeStyle = 'rgba(4,10,18,.7)'; ctx.lineWidth = 3; ctx.strokeText(t.s, tx, t.y); ctx.fillStyle = t.c; ctx.fillText(t.s, tx, t.y); }
  ctx.globalAlpha = 1; ctx.restore();
  drawGrade();
  if (flash > 0) { ctx.fillStyle = `rgba(200,240,255,${Math.min(.6, flash)})`; ctx.fillRect(0, 0, W, H); }
  drawBloom();
  srHUD();
  if (banner) {
    ctx.globalAlpha = clamp(Math.min(1, banner.t, 3 - banner.t + .2), 0, 1);
    ctx.fillStyle = 'rgba(3,8,18,.6)'; ctx.fillRect(0, 200, W, 104); ctx.textAlign = 'center';
    ctx.fillStyle = banner.warn ? '#ff5a4f' : '#3fd8ff'; ctx.font = '900 34px Orbitron, sans-serif'; ctx.fillText(banner.a, W / 2, 246);
    ctx.fillStyle = '#dbe9f7'; ctx.font = '600 20px Rajdhani, sans-serif'; ctx.fillText(banner.b, W / 2, 280); ctx.globalAlpha = 1;
  }
}
function srHUD() {
  comHud();
  // course: how far along, and rings flown
  panel(12, 12, 210, 44, 9);
  const k = clamp((sr.d + P.x) / LV.dist, 0, 1);
  ctx.fillStyle = 'rgba(16,34,52,.92)'; ctx.fillRect(24, 23, 186, 6); ctx.fillStyle = '#3fd8ff'; ctx.fillRect(24, 23, 186 * k, 6);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(24 + 186 * k + 7, 26); ctx.lineTo(24 + 186 * k - 5, 20); ctx.lineTo(24 + 186 * k - 5, 32); ctx.fill();
  ctx.font = '700 11.5px Orbitron, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#cfe6f7'; ctx.fillText(`RINGS ${sr.hit}/${sr.nRings}`, 24, 48);
  ctx.textAlign = 'right'; ctx.fillStyle = sr.boost > 0 ? '#5ad8ff' : '#9fb7cf'; ctx.fillText(`${Math.round(sr.v * 2.4)} KM/H`, 210, 48);
  panel(236, 12, 150, 34, 9);
  ctx.fillStyle = '#ffcc33'; star(256, 29, 10, Math.sin(gameT * 1.1) * .12); ctx.fill();
  ctx.font = '700 20px Orbitron, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#fff2c0'; ctx.fillText(fmt(run.stars), 272, 37);
  panel(W - 52, 12, 40, 40, 9); ctx.fillStyle = '#dbe9f7'; ctx.fillRect(W - 40, 22, 5, 20); ctx.fillRect(W - 29, 22, 5, 20);
  // the clock
  const low = sr.clock < 5 && !sr.finished, pul = low ? 1 + .08 * Math.sin(gameT * 14) : 1;
  panel(W / 2 - 66, 62, 132, 46, 11);
  ctx.save(); ctx.translate(W / 2, 96); ctx.scale(pul, pul); ctx.textAlign = 'center'; ctx.font = '900 31px Orbitron, sans-serif'; ctx.fillStyle = low ? '#ff5a4f' : '#fff'; ctx.fillText(sr.clock.toFixed(1), 0, 0); ctx.restore();
  ctx.font = '700 14px Orbitron, sans-serif';
  if (sr.streak > 1) { panel(W / 2 - 192, 72, 120, 28, 8); ctx.textAlign = 'right'; ctx.fillStyle = '#7df6ff'; ctx.fillText(`STREAK ${sr.streak}`, W / 2 - 82, 91); }
  if (run.combo > 1) { panel(W / 2 + 72, 72, 158, 28, 8); ctx.textAlign = 'left'; ctx.fillStyle = `rgb(255,${200 - Math.min(run.combo, 60) * 2},80)`; ctx.fillText(`CHAIN ${run.combo} ×${comboMult().toFixed(1)}`, W / 2 + 80, 91); }
  // where the next ring is, while it's still off the right-hand edge
  const n = sr.next; if (n && n.x > W - 20 && !sr.finished) { const a = clamp(1 - (n.x - W) / 420, .15, 1), x = W - 12 - Math.sin(gameT * 10) * 3; ctx.globalAlpha = a; ctx.fillStyle = '#7df6ff'; ctx.strokeStyle = 'rgba(4,14,24,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, n.y); ctx.lineTo(x - 15, n.y - 13); ctx.lineTo(x - 15, n.y + 13); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.globalAlpha = 1; }
  // EMP and boost, in the usual places
  const btn = (y, r, on, c, label, sub, fill) => {
    const x = W - 62; ctx.fillStyle = on ? 'rgba(12,44,68,.9)' : 'rgba(16,22,32,.8)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, r - 3, 0, 7); ctx.stroke();
    ctx.strokeStyle = on ? c : '#7d8ea3'; ctx.beginPath(); ctx.arc(x, y, r - 3, -Math.PI / 2, -Math.PI / 2 + 6.283 * fill); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = on ? '#fff' : '#8fa0b4'; ctx.font = '900 12px Orbitron, sans-serif'; ctx.fillText(label, x, y + (sub ? 0 : 4)); if (sub) { ctx.fillStyle = '#ffcc33'; ctx.fillText(sub, x, y + 17); }
  };
  btn(H - 72, 38, run.bombs > 0, '#3fd8ff', 'EMP', `×${run.bombs}`, run.bombs > 0 ? 1 : 0); keyBadge(W - 62, H - 28, { key: 'SPACE', pad: 'A' }[inputMode]);
  btn(H - 162, 32, sr.charge >= 1 || sr.boost > 0, `rgba(90,216,255,${sr.charge >= 1 ? .65 + .35 * Math.sin(gameT * 8) : 1})`, 'BOOST', '', sr.boost > 0 ? sr.boost / SR.BOOST_LEN : sr.charge); keyBadge(W - 102, H - 184, { key: 'E', pad: 'X' }[inputMode]);
  drawRadio();
}

/* ------------------------------ RESULTS + MISSION BOARD ------------------------------ */
function srFinish(success) {
  run.done = true; SND.stopMusic(); SND.ambience(null); setTimeout(() => success ? SND.win() : SND.lose(), 350);
  const s = LV.s, r = srRec(s), lines = [], newly = [0, 0, 0], mv = 200 + 240 * s; let total = Math.round(run.stars), best = false;
  lines.push(['Stars collected', total]);
  save.stats.missions++; // rings hold a chain open, so it doesn't count towards the chain commendations
  if (run.bestCombo >= 10) { const c = Math.min(run.bestCombo, 60) * 5; lines.push([`Best chain ×${run.bestCombo}`, c]); total += c; }
  if (sr.bestStreak >= 5) { const c = Math.min(sr.bestStreak, 60) * (3 + s); lines.push([`Best ring streak ×${sr.bestStreak}`, c]); total += c; }
  if (success) {
    const c = Math.round(Math.min(sr.lineClock, 30) * (4 + 3 * s) * DIFFS[save.diff].stars); lines.push([`Time left ${srTime(sr.lineClock)}`, c]); total += c;
    if (sr.caught) { const v = Math.round((250 + 220 * s) * DIFFS[save.diff].stars); lines.push(['Black Comet destroyed', v]); total += v; }
    [true, sr.hit >= sr.nRings * .9, sr.time <= LV.par].forEach((ok, i) => { if (ok && !r.m[i]) { r.m[i] = 1; newly[i] = 1; lines.push([`Medal: ${SR_MEDALS[i].n}`, mv]); total += mv; } });
    if (newly.some(Boolean) && r.m.every(Boolean)) { lines.push(['All 3 Speed Run medals!', mv]); total += mv; }
    if (!r.t || sr.time < r.t) { best = !!r.t; r.t = Math.round(sr.time * 10) / 10; }
  }
  save.stars += total; save.total += total; persist(); checkAch();
  $('resTitle').textContent = success ? (best ? 'NEW BEST TIME' : 'SPEED RUN COMPLETE') : 'OUT OF THE RACE';
  $('resRank').style.display = 'none';
  $('resMedals').innerHTML = SR_MEDALS.map((m, i) => `<div class="medal ${r.m[i] ? 'on' : ''} ${newly[i] ? 'new' : ''}"><div class="m">${m.ic}</div>${m.n}${i === 2 ? ` (${LV.par}s)` : ''}</div>`).join('');
  $('resLines').innerHTML = (success ? `<div><span>Time ${srTime(sr.time)} · best ${srTime(r.t)}</span><span></span></div>` : '') + `<div><span>Rings ${sr.hit}/${sr.nRings}${sr.golds ? ` · ${sr.golds} gold` : ''} · ${run.kills} wrecked</span><span></span></div>` +
    lines.map(l => `<div><span>${l[0]}</span><b>+${fmt(l[1])}</b></div>`).join('') + `<div class="total"><span>Total</span><span>★ ${fmt(total)}</span></div>`;
  { let k = 0; newly.forEach((n, i) => { if (n) setTimeout(() => SND.medal(k), 1300 + k++ * 260); }); }
  setQuip($('resQuip'), 'J', success ? pick(['I blinked and you were finished. I do not even blink.', 'The course is on fire. I assume that was intentional.', 'Excellent time. I have already told everyone it was my plotting.']) : `${run.objFail || 'You turned back.'} Every ring buys time, so take the ring over the target. The guns will find targets by themselves.`);
  $('resHangar').textContent = 'Hangar'; $('resNext').textContent = 'Mission board'; $('resNext').onclick = () => go('map');
  lastLevel = LV; state = 'results'; showScreen('results');
}
function srMapButton(s) {
  const ok = srUnlocked(s), r = save.speed[s];
  return `<button class="btn rush speed" data-sr="${s}" ${ok ? '' : 'disabled'}>🏁 Speed Run ${!ok ? `· clear ${s + 1}-2 to unlock` : r?.t ? `· best ${srTime(r.t)} ${SR_MEDALS.map((m, i) => r.m[i] ? m.ic : '').join('')}` : `· new · +${fmt(200 + 240 * s)}★`}</button>`;
}
