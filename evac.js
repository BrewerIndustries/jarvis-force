'use strict';
/* =====================================================================
   EVACUATION — a rescue run over an open map (a play style: see PLAY in game.js).
   Fly in any direction, winch survivors aboard before their flares burn out, and bring them back to the
   lift. The jet has few seats and every passenger slows it down, so when to turn back is the player's call.

   Everything on screen keeps using screen coordinates. When the camera moves, the world is shifted under it
   (shiftWorld), the same trick the scroller uses for its ground. Things that outlive the view (terrain,
   survivors, sleeping guards, stray pickups) are held in map coordinates and brought in as they come near.
   ===================================================================== */
const MAP_W = 3400, MAP_H = 3800;      // map size in world px (the screen shows 540 x 960)
const PAD_R = 95;                      // land inside this to unload
const WINCH_R = 64;                    // hover inside this to winch someone up
const FLY_SP = 290;                    // px/s with nobody aboard, before the ship's own speed
const SEATS = 3;                       // the Lifeline carries one more
const LOAD_DRAG = .15;                 // share of top speed lost per passenger
const GROUND_BASE = GT * 200;          // keeps bgScroll positive wherever the camera goes
let EV = null;

const seats = () => SEATS + (save.ship === 'lifeline' ? 1 : 0);
const evNeed = () => Math.ceil(LV.survivors / 2);
const angDiff = (a, b) => ((a - b + Math.PI * 3) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; // a - b, wrapped
const flareCol = k => k > .5 ? '#4cdf8a' : k > .25 ? '#ffcc33' : '#ff5a4f';

/* ------------------------------ LEVEL ------------------------------ */
// who guards a survivor, by sector. Each entry is a small squad.
const EV_SQUADS = [
  { s: 0, u: ['turret', 'turret'] }, { s: 0, u: ['fighter', 'scout', 'scout'] }, { s: 0, u: ['heli', 'turret'] },
  { s: 0, u: ['fighter', 'fighter'] }, { s: 0, u: ['gunship'] }, { s: 0, u: ['mine', 'mine', 'mine', 'scout', 'scout'] },
  { s: 1, u: ['tank', 'tank'] }, { s: 1, u: ['splitter', 'diver', 'diver'] }, { s: 1, u: ['heli', 'heli'] },
  { s: 2, u: ['sniper', 'turret'] }, { s: 2, u: ['gunship', 'fighter'] }, { s: 2, u: ['tank', 'sniper'] },
  { s: 3, u: ['lifter', 'heli'] }, { s: 3, u: ['sniper', 'splitter'] }, { s: 4, u: ['gunship', 'heli', 'heli'] },
];
function evacGen(lv, R) {
  const s = lv.s, tier = lv.tier, map = { surv: [], guards: [] };
  map.lift = { x: MAP_W * (.4 + R() * .2), y: MAP_H * (.42 + R() * .16) };
  const spot = (min, max, apart, list) => { // a point min..max from the lift, clear of the others
    for (let k = 0; ; k++) {
      const a = R() * Math.PI * 2, d = min + R() * (max - min), x = map.lift.x + Math.cos(a) * d, y = map.lift.y + Math.sin(a) * d;
      if (x < 150 || y < 200 || x > MAP_W - 150 || y > MAP_H - 200) continue;
      if (k > 200 || list.every(o => (o.x - x) ** 2 + (o.y - y) ** 2 > apart * apart)) return { x, y };
    }
  };
  // survivors light their flares in waves, the first ones closest to the lift
  const n = 12 + (s >= 2 ? 1 : 0) + (s >= 4 ? 1 : 0), pool = EV_SQUADS.filter(q => q.s <= s);
  const squad = (at, far) => {
    const q = pool[Math.floor(R() * pool.length)], a0 = R() * Math.PI * 2;
    q.u.forEach((type, i) => { const a = a0 + i / q.u.length * Math.PI * 2, d = far * (.8 + R() * .4); map.guards.push({ type, x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d }); });
  };
  for (let i = 0; i < n; i++) {
    const w = Math.floor(i / 4), p = spot(780 + w * 110, 1200 + w * 180, 480, map.surv);
    map.surv.push({ ...p, wave: w });
    squad(p, 130); if (R() < .15 + s * .08 + tier * .3) squad(p, 190);
  }
  // patrols and supply caches in the country between
  const between = map.surv.slice();
  for (let i = 0; i < 9 + s * 2 + tier * 3; i++) { const p = spot(640, 1800, 330, between); between.push(p); squad(p, 70); }
  if (s >= 2) { const p = spot(1000, 1700, 300, between); between.push(p); map.guards.push({ type: 'carrier', ...p }); }
  for (let i = 0; i < 3 + Math.ceil(s / 2); i++) { const p = spot(400, 1700, 250, between); between.push(p); map.guards.push({ type: 'cache', ...p }); }
  for (const e of lv.tl) if (e.type === 'salvage') map.guards.push({ type: 'salvage', part: e.part, intel: e.intel, ...spot(500, 1300, 250, between) });
  for (const g of map.guards) { g.x = clamp(g.x, 70, MAP_W - 70); g.y = clamp(g.y, 90, MAP_H - 90); }
  lv.map = map; lv.tl = []; lv.survivors = n;
  lv.len = 125 + s * 8; // par time: the Speed part of the mission rank counts from here
}

function evacStart() {
  const M = LV.map;
  EV = {
    cx: clamp(M.lift.x - W / 2, 1, MAP_W - W), cy: clamp(M.lift.y - H / 2, 0, MAP_H - H), lift: { ...M.lift, up: 0 },
    surv: M.surv.map(o => ({ type: 'survivor', ground: 1, neutral: 1, r: 16, flash: 0, t: 0, flare: 1, x: 0, y: 0, x0: 0, wx: o.x, wy: o.y, wave: o.wave, state: 'dark', prog: 0, life: 1, life0: 1 })),
    guards: M.guards.map(g => ({ g, e: null, wx: g.x, wy: g.y, awake: false })), loose: [],
    aboard: 0, wave: -1, waveT: 0, huntT: 9, unloadT: 0, trip: 0, leaveT: 0, homeT: 0, vx: 0, vy: 0, mouse: null, stick: null, from: null, land: [],
  };
  run.total = EV.guards.filter(o => !ET[o.g.type].neutral && !ET[o.g.type].nocount).length;
  SCROLL = 0; P.x = EV.lift.x - EV.cx; P.y = EV.lift.y - EV.cy;
  // scenery for the whole map, laid in columns with the same generator the scroller uses
  for (let col = 0; col * WW < MAP_W; col++) for (let y = -60; y < MAP_H + 200;) {
    const o = mkTerrain(0); o.wx = col * WW + (o.x - XL); o.wy = y; y += o.gap;
    const clear = q => (q.x - o.wx) ** 2 + (q.y - o.wy) ** 2 > ((o.r || 60) + 90) ** 2;
    if (clear(M.lift) && M.surv.every(clear)) EV.land.push(o);
  }
  EV.land.sort((a, b) => (a.layer || 1) - (b.layer || 1));
  nextY = -1e9; decals = [];
  syncView(); lightFlares();
}

/* ------------------------------ CAMERA ------------------------------ */
// place everything held in map coordinates for the current camera
function syncView() {
  bgX = EV.cx; bgScroll = GROUND_BASE - EV.cy;
  terrain = [];
  for (const o of EV.land) {
    o.x = o.wx - EV.cx; o.y = o.wy - EV.cy;
    if (o.x > -o.ext - 60 && o.x < W + o.ext + 60 && o.y > -o.ext - 60 && o.y < H + o.ext + 60) terrain.push(o);
  }
  for (const o of EV.surv) { o.x = o.x0 = o.wx - EV.cx; o.y = o.wy - EV.cy; }
  // pickups left behind wait where they fell
  const near = p => p.x > -80 && p.x < W + 80 && p.y > -80 && p.y < H + 20;
  for (const p of pickups) if (!near(p)) { p.wx = p.x + EV.cx; p.wy = p.y + EV.cy; EV.loose.push(p); }
  pickups = pickups.filter(near);
  if (EV.loose.length) EV.loose = EV.loose.filter(p => {
    p.x = p.wx - EV.cx; p.y = p.wy - EV.cy;
    if (!near(p)) return true;
    p.vx = p.vy = 0; pickups.push(p); return false;
  });
}
function shiftWorld(dx, dy) {
  EV.cx += dx; EV.cy += dy;
  const mv = o => { o.x -= dx; o.y -= dy; };
  mv(P); P.ly = (P.ly ?? P.y + dy) - dy;
  for (const e of enemies) { mv(e); e.x0 -= dx; e.hx -= dx; e.hy -= dy; if (e.lx != null) e.lx -= dx; }
  for (const l of [pb, eb, pickups, texts, decals, booms2, wx, strikes]) l.forEach(mv);
  for (const p of parts) { mv(p); if (p.zap) { p.x2 -= dx; p.y2 -= dy; } }
  for (const s of strikes) if (s.pts) for (const q of s.pts) { q[0] -= dx; q[1] -= dy; }
  if (storm.bolt) for (const q of storm.bolt.pts) { q[0] -= dx; q[1] -= dy; }
  const wrap = (v, lo, hi) => v < lo ? v + hi - lo : v > hi ? v - hi + lo : v;
  for (const c of clouds) { c.x = wrap(c.x - dx * c.sp * .7, -200, W + 200); c.y = wrap(c.y - dy * c.sp * .7, -200, H + 200); }
  for (const b of banks) { b.x = wrap(b.x - dx * 1.2, -300, W + 300); b.y = wrap(b.y - dy * 1.2, -300, H + 300); }
}

/* ------------------------------ FLYING ------------------------------ */
function evacMove(dt) {
  // steering: keys, stick, a thumb stick wherever the finger lands, or fly toward the mouse
  let ix = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0), iy = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
  EV.stick = null;
  if (ix || iy) EV.mouse = null;
  else if (pad.x || pad.y) { ix = pad.x; iy = pad.y; EV.mouse = null; }
  else if (pointer && !pointer.mouse) {
    if (!EV.from || EV.from.id !== pointer) EV.from = { id: pointer, x: pointer.p.x, y: pointer.p.y };
    const F = EV.from, dx = pointer.p.x - F.x, dy = pointer.p.y - F.y, d = Math.hypot(dx, dy), R = 62;
    if (d > R) { F.x += dx * (1 - R / d); F.y += dy * (1 - R / d); } // the stick follows a finger that runs past its rim
    if (d > 7) { const k = Math.min(1, d / R) / d; ix = dx * k; iy = dy * k; }
    EV.stick = { x: F.x, y: F.y, px: pointer.p.x, py: pointer.p.y };
  } else if (EV.mouse) {
    const dx = EV.mouse.x - P.x, dy = EV.mouse.y - P.y, d = Math.hypot(dx, dy);
    if (d > 26) { const k = Math.min(1, (d - 26) / 110) / d; ix = dx * k; iy = dy * k; }
  }
  const m = Math.hypot(ix, iy); if (m > 1) { ix /= m; iy /= m; }
  const top = FLY_SP * ST.speed * (1 - LOAD_DRAG * EV.aboard) * (run.endT > 0 ? .4 : 1), k = Math.min(1, dt * 6.5);
  EV.vx += (ix * top - EV.vx) * k; EV.vy += (iy * top - EV.vy) * k;
  P.x += EV.vx * dt; P.y += EV.vy * dt;
  const sp = Math.hypot(EV.vx, EV.vy);

  // the nose follows the way you fly, and swings onto a drone that is roughly ahead (or any drone while you hover)
  let want = sp > 40 ? Math.atan2(EV.vx, -EV.vy) : null, best = null, bs = 1e9;
  const arc = sp > 110 ? 1.05 : Math.PI;
  for (const e of enemies) {
    if (e.dead || e.neutral || e.nohit || e.x < -20 || e.x > W + 20 || e.y < -20 || e.y > H + 20) continue;
    const a = Math.atan2(e.x - P.x, P.y - e.y), off = Math.abs(angDiff(a, want ?? P.rot)), d = Math.sqrt(dist2(e, P));
    if (off > arc || d > 560) continue;
    const sc = d + off * 150 - (e === EV.aim ? 60 : 0) + (e.type === 'mine' ? 200 : 0); // stick with the current target
    if (sc < bs) { bs = sc; best = e; }
  }
  EV.aim = best;
  if (best) want = Math.atan2(best.x - P.x, P.y - best.y);
  let turn = 0;
  if (want != null) { const d = angDiff(want, P.rot), lim = 9 * dt; turn = clamp(d * Math.min(1, dt * 14), -lim, lim); P.rot += turn; }
  P.vx = clamp(turn / Math.max(dt, 1e-3) * 90, -700, 700); // the jet banks into its turns

  // camera: look a little ahead of the ship, never past the edge of the map
  EV.look = EV.look || { x: 0, y: 0 };
  const lead = EV.mouse ? 0 : 1, lk = Math.min(1, dt * 2.2); // steering by mouse, a leading camera would chase the pointer
  EV.look.x += (EV.vx * .26 * lead - EV.look.x) * lk; EV.look.y += (EV.vy * .42 * lead - EV.look.y) * lk;
  const mx = clamp(P.x + EV.cx, 30, MAP_W - 30), my = clamp(P.y + EV.cy, 40, MAP_H - 40);
  P.x = mx - EV.cx; P.y = my - EV.cy;
  const cx = clamp(mx + EV.look.x - W / 2, 1, MAP_W - W), cy = clamp(my + EV.look.y - H / 2, 0, MAP_H - H), ck = Math.min(1, dt * 7);
  shiftWorld((cx - EV.cx) * ck, (cy - EV.cy) * ck);
  syncView();
  if (sp > 90 && (BIOMES[curSector] === 'isles' || BIOMES[curSector] === 'seas') && (P.wakeT -= dt) <= 0) {
    P.wakeT = .06; parts.push({ kind: 'wake', x: P.x - EV.vx * .06 + rand(-7, 7), y: P.y - EV.vy * .06 + rand(-7, 7), vx: 0, vy: 0, t: .85, max: .85, sz: rand(5, 9), grow: 30, drag: .99 });
  }
  return true;
}
function evacDash() { // the Kestrel dashes the way it is flying
  const sp = Math.hypot(EV.vx, EV.vy), dx = sp > 40 ? EV.vx / sp : Math.sin(P.rot), dy = sp > 40 ? EV.vy / sp : -Math.cos(P.rot);
  for (let i = 0; i < 5; i++) parts.push({ ghost: true, x: P.x + dx * 34 * i, y: P.y + dy * 34 * i, vx: 0, vy: 0, t: .2 + i * .05, max: .45 });
  P.x = clamp(P.x + EV.cx + dx * 170, 30, MAP_W - 30) - EV.cx; P.y = clamp(P.y + EV.cy + dy * 170, 40, MAP_H - 40) - EV.cy;
  P.inv = Math.max(P.inv, .45); SND.shot(); return true;
}

/* ------------------------------ RESCUE ------------------------------ */
function lightFlares() {
  EV.wave++; EV.waveT = 0;
  const next = EV.surv.filter(o => o.wave === EV.wave), base = [38, 36, 34, 33, 32, 31][LV.s] * (1 - (LV.tier || 0) * .07);
  // staggered, so there is always a flare burning lowest, and longer for the far ones
  next.forEach((o, i) => { o.state = 'lit'; o.life = o.life0 = base + i * 7 + Math.max(0, Math.hypot(o.wx - EV.lift.x, o.wy - EV.lift.y) - 900) * .012; });
  if (EV.wave > 0 && next.length) { banner = { a: 'NEW FLARES', b: `${next.length} more waiting out there`, t: 2 }; SND.warn(); }
}
function evacUpdate(dt) {
  const L = EV.lift, live = !P.dead && run.endT <= 0 && !(run.failT > 0);
  if (run.endT > 0 && !run.failed) L.up += dt;
  // ---- flares and the winch
  let lit = 0, dark = 0;
  for (const o of EV.surv) {
    o.t += dt;
    if (o.state === 'dark') dark++;
    if (o.state !== 'lit') continue;
    lit++;
    if (!live) continue;
    const near = dist2(o, P) < WINCH_R * WINCH_R, room = EV.aboard < seats();
    if (near && room) {
      o.prog += dt / 1.1 * ST.rescue; // the flare holds while the winch is on them
      if (o.prog >= 1) {
        o.state = 'aboard'; EV.aboard++; lit--; SND.rescue(); chatter('rescue', .35); sparks(o.x, o.y, '#4cdf8a', 16);
        const full = EV.aboard >= seats();
        texts.push({ x: o.x, y: o.y - 34, s: full ? 'FULL: BACK TO THE LIFT' : `ABOARD ${EV.aboard}/${seats()}`, c: full ? '#ffcc33' : '#4cdf8a', t: 1.5, sz: 16 });
      }
      continue;
    }
    if (near && !(o.nag > 0)) { o.nag = 2; texts.push({ x: o.x, y: o.y - 40, s: 'NO SEATS LEFT', c: '#ffcc33', t: 1, sz: 14 }); }
    o.nag = (o.nag || 0) - dt; o.prog = Math.max(0, o.prog - dt * .6); o.life -= dt;
    if (o.life <= 0) {
      o.state = 'lost'; run.lost++; lit--; chatter('lost', .8);
      banner = { a: 'FLARE OUT', b: 'A survivor was lost', t: 1.8, warn: true };
      if (LV.survivors - run.lost < evNeed()) { failObjective('Too many survivors were left behind.'); return; }
    }
  }
  EV.waveT += dt;
  if (live && dark && (lit === 0 || EV.waveT > 24 && lit <= 2)) lightFlares();
  // ---- unloading: one at a time, and a fuller jet pays better per head
  const px = P.x + EV.cx - L.x, py = P.y + EV.cy - L.y, home = px * px + py * py < PAD_R * PAD_R;
  if (live && home && EV.aboard) {
    if (!EV.trip) { EV.trip = EV.aboard; EV.unloadT = .25; }
    if ((EV.unloadT -= dt) <= 0) {
      EV.unloadT = .32; EV.aboard--; EV.surv.find(o => o.state === 'aboard').state = 'saved';
      run.rescued++; save.stats.rescues++; SND.rescue();
      const v = Math.round((30 + LV.L * 6) * DIFFS[save.diff].stars * TM.stars * ST.rescueStars * (1 + .25 * (EV.trip - 1)));
      run.stars += v; run.rescueStars += v;
      texts.push({ x: P.x, y: P.y - 40, s: `SAFE +${v}★`, c: '#4cdf8a', t: 1.2, sz: 16 }); sparks(P.x, P.y, '#4cdf8a', 10);
      if (!EV.aboard && EV.trip > 1) texts.push({ x: P.x, y: P.y - 66, s: `${EV.trip} IN ONE TRIP · +${25 * (EV.trip - 1)}%`, c: '#ffd34d', t: 1.6, sz: 14 });
    }
  }
  if (!EV.aboard || !home) EV.trip = 0;
  // ---- everyone accounted for: hold on the pad to leave, or stay out and finish off the guards
  if (live && !lit && !dark && !EV.aboard) {
    if (!EV.done) { EV.done = true; banner = { a: 'EVERYONE IS OUT', b: 'Hold over the lift to leave', t: 2.6 }; }
    EV.leaveT = home ? EV.leaveT + dt : 0;
    if (EV.leaveT > 3) { run.endT = 2.8; banner = { a: 'LIFT AWAY', b: `${run.rescued} of ${LV.survivors} survivors safe`, t: 2.6 }; SND.takeoff(); }
  }
  // ---- wake guards near the view, put far ones back to sleep
  for (const o of EV.guards) {
    if (o.dead) continue;
    if (o.awake) {
      if (o.e.dead) { o.dead = true; continue; }
      const far = Math.max(Math.abs(o.e.x - W / 2) - W / 2, Math.abs(o.e.y - H / 2) - H / 2);
      if (far > 420) { o.wx = o.e.x + EV.cx; o.wy = o.e.y + EV.cy; o.awake = false; enemies.splice(enemies.indexOf(o.e), 1); }
    } else {
      const x = o.wx - EV.cx, y = o.wy - EV.cy;
      if (x < -200 || x > W + 200 || y < -200 || y > H + 200) continue;
      if (o.e) { const e = o.e, hx = o.g.x - EV.cx, hy = o.g.y - EV.cy; Object.assign(e, { x, y, x0: x, lx: x, hx, hy, seen: 0 }); enemies.push(e); }
      else { o.e = evSpawn(o.g, x, y); if (o.e.counted) run.total--; } // already counted at the start
      o.awake = true;
    }
  }
  // ---- hunters: the Legion sends squads after you, faster when you are carrying people
  if (live && (EV.huntT -= dt * (1 + .15 * EV.aboard)) <= 0) {
    EV.huntT = (10 - LV.s * .9) / (1 + (LV.tier || 0) * .25) + rand(0, 2.5);
    if (enemies.filter(e => e.hunter).length < 5 + LV.s * 1.5) {
      const kinds = [['scout', 3], ['diver', 2], ['fighter', 1]]; if (LV.s >= 2) kinds.push(['heli', 2], ['diver', 3], ['fighter', 2]); if (LV.s >= 4) kinds.push(['fighter', 2], ['splitter', 1]);
      const [type, n] = pick(kinds), side = Math.floor(Math.random() * 4), at = rand(.15, .85);
      for (let i = 0; i < n + (LV.tier ? 1 : 0); i++) {
        const o = (i - n / 2) * 46, x = side === 0 ? -50 - i * 14 : side === 1 ? W + 50 + i * 14 : W * at + o, y = side === 2 ? -50 - i * 14 : side === 3 ? H + 50 + i * 14 : H * at + o;
        evSpawn({ type, counted: false }, x, y).hunter = true;
      }
    }
  }
}

/* ------------------------------ DRONES ------------------------------ */
function evSpawn(g, x, y) {
  const e = spawn({ ...g, x, y });
  e.fireRate *= LV.s ? .62 : .78; // you pass each one more briefly than in the scroller, so they get to it sooner
  Object.assign(e, { x, y, x0: x, hx: x, hy: y, head: Math.atan2(P.y - y, P.x - x), orb: rand(0, 6.28), orbV: rand(.25, .5) * (Math.random() < .5 ? -1 : 1), seen: 0, vx: 0, vy: 0 });
  return e;
}
const EV_FLY = { // sp: speed, keep: distance it holds from you (0 = rams), turn: how sharply it can turn
  scout: { sp: 185, turn: 1.7 }, mini: { sp: 190, turn: 2.2 }, diver: { sp: 165, turn: 2.6 }, splitter: { sp: 80, turn: 1.5 },
  fighter: { sp: 150, keep: 235 }, heli: { sp: 155, keep: 215 }, gunship: { sp: 75, keep: 210 }, sniper: { sp: 110, keep: 330 }, lifter: { sp: 70, keep: 240 },
};
function evacEnemy(e, dt) {
  const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1, on = e.x > 14 && e.x < W - 14 && e.y > 14 && e.y < H - 14;
  if (e.hx == null) { e.hx = e.x; e.hy = e.y; e.head = Math.atan2(e.vy, e.vx || .01); e.orb = 0; e.orbV = .4; e.hunter = e.type === 'mini'; } // broke off a splitter
  e.seen = on ? (e.seen || 0) + dt : 0;
  const awake = e.hunter || e.angry || d < 480;
  if ((awake && d < 480 || e.hp < e.maxHp) && !e.angry) { e.angry = true; if (e.fire) e.fire = Math.min(e.fire, rand(.1, .7)); }
  if (e.angry && !e.hunter && Math.hypot(e.x - e.hx, e.y - e.hy) > 620) { e.angry = false; e.back = 4; } // a guard goes home in the end
  if (e.back > 0) { e.back -= dt; e.angry = false; }
  e.inRange = on && e.seen > .55 && d < 600 && !(e.back > 0);
  if (e.hunter && d > 1300) { e.dead = true; return true; }
  if (e.mv === 'tank') { e.x += e.dir * 40 * dt; if (Math.abs(e.x - e.hx) > 80) e.dir = Math.sign(e.hx - e.x); return true; }
  if (e.type === 'carrier') {
    e.x = e.hx + Math.sin(e.t * .4) * 60; e.y = e.hy + Math.cos(e.t * .3) * 30;
    if (on && (e.spawnT -= dt) <= 0) { e.spawnT = 5; if (enemies.length < 24) for (const s of [-1, 1]) evSpawn({ type: 'scout', counted: false }, e.x + s * 40, e.y + 20).hunter = true; }
    return true;
  }
  const F = EV_FLY[e.type];
  if (!F) return true; // turrets, mines, caches and crates sit still
  const quick = 1 + LV.s * .03;
  let tx, ty, sp = F.sp * quick;
  if (!e.angry && !e.hunter) { e.orb += e.orbV * dt; tx = e.hx + Math.cos(e.orb) * 60; ty = e.hy + Math.sin(e.orb) * 60; if (!(e.back > 0)) sp *= .45; }
  else if (F.keep) { e.orb += e.orbV * dt; tx = P.x + Math.cos(e.orb) * F.keep * .85; ty = P.y + Math.sin(e.orb) * F.keep; }
  else { tx = P.x; ty = P.y; }
  if (F.keep) { // gun platforms slide to a station and keep their nose on you
    const ax = tx - e.x, ay = ty - e.y, k = Math.min(1, Math.hypot(ax, ay) / 90) * sp / (Math.hypot(ax, ay) || 1), g = Math.min(1, dt * 2.4);
    e.vx += (ax * k - e.vx) * g; e.vy += (ay * k - e.vy) * g; e.x += e.vx * dt; e.y += e.vy * dt;
    e.head = e.angry || e.hunter ? Math.atan2(dy, dx) : Math.atan2(e.vy, e.vx);
  } else {
    if (e.type === 'diver' && e.angry) { // line up, then commit to a straight run
      if (e.run > 0) { e.run -= dt; e.x += Math.cos(e.head) * 340 * dt; e.y += Math.sin(e.head) * 340 * dt; if (e.run <= 0) e.rest = 1.2; setRot(e, dt); return true; }
      e.rest = (e.rest || 0) - dt;
      if (e.rest <= 0 && on && d < 300 && Math.abs(angDiff(Math.atan2(dy, dx), e.head)) < .3) { e.wind = (e.wind || 0) + dt; sp = 30; if (e.wind > .45) { e.wind = 0; e.run = 1.1; e.head = Math.atan2(dy, dx); } }
    }
    e.head += clamp(angDiff(Math.atan2(ty - e.y, tx - e.x), e.head), -F.turn * dt, F.turn * dt);
    e.x += Math.cos(e.head) * sp * dt; e.y += Math.sin(e.head) * sp * dt;
  }
  setRot(e, dt);
  return true;
}
function setRot(e, dt) { e.rot = (e.rot || 0) + angDiff(e.head - Math.PI / 2, e.rot || 0) * Math.min(1, dt * 8); } // sprites are drawn nose down

/* ------------------------------ DRAWING ------------------------------ */
function evacUnder() {
  // the edge of the search area
  ctx.strokeStyle = 'rgba(255,122,90,.5)'; ctx.lineWidth = 4; ctx.setLineDash([18, 14]);
  ctx.strokeRect(12 - EV.cx, 12 - EV.cy, MAP_W - 24, MAP_H - 24); ctx.setLineDash([]);
  for (const o of EV.surv) {
    if (o.state !== 'lit' || o.x < -120 || o.x > W + 120 || o.y < -120 || o.y > H + 160) continue;
    const k = o.life / o.life0, f = .75 + .25 * Math.sin(gameT * 23 + o.wx);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (.35 + .35 * k) * f; // the flare lights the ground round them
    ctx.drawImage(SPR.fire, o.x - 85, o.y - 85, 170, 170);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 7]); ctx.beginPath(); ctx.arc(o.x, o.y, WINCH_R, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    drawEnemy(o);
    if (Math.random() < .3) parts.push({ kind: 'smoke', x: o.x + 14, y: o.y - 8, vx: rand(6, 22), vy: rand(-46, -28), t: 1.3, max: 1.3, sz: rand(6, 10), grow: 16, drag: .985 });
    if (o.prog > 0 && !P.dead) { ctx.strokeStyle = 'rgba(230,240,250,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(P.x, P.y); ctx.lineTo(o.x, o.y); ctx.stroke(); }
  }
  drawLift();
}
function drawLift() {
  const x = EV.lift.x - EV.cx, y = EV.lift.y - EV.cy;
  if (x < -260 || x > W + 260 || y < -260 || y > H + 260) return;
  ctx.save(); ctx.translate(x, y);
  // the pad
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.arc(7, 10, PAD_R + 4, 0, 7); ctx.fill();
  ctx.fillStyle = '#3a4450'; ctx.beginPath(); ctx.arc(0, 0, PAD_R, 0, 7); ctx.fill();
  ctx.fillStyle = '#465260'; ctx.beginPath(); ctx.arc(0, 0, PAD_R - 12, 0, 7); ctx.fill();
  const busy = EV.aboard > 0, pulse = (gameT * .8) % 1;
  ctx.strokeStyle = busy ? '#4cdf8a' : 'rgba(76,223,138,.55)'; ctx.lineWidth = 4; ctx.setLineDash([16, 10]); ctx.lineDashOffset = -gameT * 20;
  ctx.beginPath(); ctx.arc(0, 0, PAD_R - 7, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
  if (busy) { ctx.strokeStyle = `rgba(76,223,138,${.7 * (1 - pulse)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, PAD_R + pulse * 40, 0, 7); ctx.stroke(); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; ctx.fillStyle = Math.floor(gameT * 3 + i) % 8 === 0 ? '#eafff3' : '#2f8f5c'; ctx.beginPath(); ctx.arc(Math.cos(a) * (PAD_R - 18), Math.sin(a) * (PAD_R - 18), 3, 0, 7); ctx.fill(); }
  // the airlifter parked on it: rises and shrinks away on the way out
  const up = Math.max(0, EV.lift.up - .3), sc = 1 + up * .22;
  ctx.fillStyle = `rgba(0,0,0,${.3 / (1 + up)})`; ctx.beginPath(); ctx.ellipse(10 + up * 40, 14 + up * 60, 40 * sc, 60 * sc, 0, 0, 7); ctx.fill();
  ctx.translate(0, -up * up * 90); ctx.scale(sc, sc);
  ctx.fillStyle = '#26303a'; for (const s of [-1, 1]) for (const t of [-1, 1]) { ctx.save(); ctx.rotate(s * t * .5); ctx.fillRect(s > 0 ? 8 : -46, t * 30 - 4, 38, 8); ctx.restore(); }
  ctx.fillStyle = '#dfe7ea'; rr(-20, -56, 40, 108, 16); ctx.fill();
  ctx.fillStyle = '#b9c5cb'; rr(4, -52, 14, 100, 10); ctx.fill();
  ctx.fillStyle = '#2f9c64'; ctx.fillRect(-20, 6, 40, 9);
  ctx.fillStyle = '#2f9c64'; ctx.fillRect(-4, -26, 8, 24); ctx.fillRect(-12, -18, 24, 8);
  ctx.fillStyle = '#6fd0ff'; rr(-12, -52, 24, 14, 6); ctx.fill();
  const ra = gameT * (busy || up ? 26 : 9);
  for (const [hx, hy] of [[-46, -34], [46, -34], [-46, 34], [46, 34]]) {
    ctx.fillStyle = 'rgba(20,26,32,.16)'; ctx.beginPath(); ctx.arc(hx, hy, 25, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(24,30,36,.6)'; ctx.lineWidth = 3; ctx.beginPath();
    for (const q of [0, 1.571]) { ctx.moveTo(hx + Math.cos(ra + q) * 25, hy + Math.sin(ra + q) * 25); ctx.lineTo(hx - Math.cos(ra + q) * 25, hy - Math.sin(ra + q) * 25); } ctx.stroke();
    ctx.fillStyle = '#9fb0ba'; ctx.beginPath(); ctx.arc(hx, hy, 5, 0, 7); ctx.fill();
  }
  ctx.restore();
}
function evacHud() { // saved so far, how many the mission needs, and the seats
  const n = seats(), w = 254, x = W / 2 - w / 2, y = 88, full = EV.aboard >= n;
  panel(x, y, w, 30, 7);
  ctx.font = '800 11px Orbitron, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = run.rescued >= evNeed() ? '#4cdf8a' : MODES.evac.c;
  ctx.fillText(`SAVED ${run.rescued}/${LV.survivors}`, x + 10, y + 19);
  ctx.fillStyle = '#9fb7cf'; ctx.font = '700 9px Orbitron, sans-serif'; ctx.fillText(run.rescued >= evNeed() ? 'GOAL MET' : `NEED ${evNeed()}`, x + 108, y + 18);
  for (let i = 0; i < n; i++) { // a seat each
    const sx = x + w - 16 - (n - 1 - i) * 17, on = i < EV.aboard;
    ctx.globalAlpha = full && Math.floor(gameT * 4) % 2 ? .55 : 1; ctx.fillStyle = on ? full ? '#ffcc33' : '#4cdf8a' : 'rgba(255,255,255,.16)';
    ctx.beginPath(); ctx.arc(sx, y + 10, 3.6, 0, 7); ctx.fill(); rr(sx - 5, y + 14.5, 10, 9, 4); ctx.fill(); ctx.globalAlpha = 1;
  }
  return true;
}
// pointers to things off screen: where each one sits on the rim, or null while it is in view
function edgeSpot(wx, wy) {
  const x = wx - EV.cx, y = wy - EV.cy, x0 = 30, x1 = W - 30, y0 = 142, y1 = radio.cur ? H - 168 : H - 60;
  if (x > 10 && x < W - 10 && y > 100 && y < H - 20) return null;
  const cx = W / 2, cy = H / 2, dx = x - cx, dy = y - cy, t = Math.min(dx > 0 ? (x1 - cx) / dx : dx < 0 ? (x0 - cx) / dx : 9, dy > 0 ? (y1 - cy) / dy : dy < 0 ? (y0 - cy) / dy : 9);
  let ex = cx + dx * t, ey = cy + dy * t;
  if (ex > W - 110 && ey > H - 215) { if (dx > dy) ey = H - 215; else ex = W - 122; } // keep clear of the EMP and ability buttons
  if (ex > W - 125 && ey < 196) { if (dx > -dy) ey = 196; else ex = W - 125; }         // and of the map
  return { x: ex, y: ey, a: Math.atan2(y - ey, x - ex), side: ex < 40 || ex > W - 40 };
}
function drawMarks(list) { // k fills the ring round the label
  const out = [];
  for (const m of list) {
    const p = edgeSpot(m.wx, m.wy); if (!p) continue;
    for (const o of out) if (Math.abs(o.x - p.x) < 34 && Math.abs(o.y - p.y) < 34) { // two in the same direction sit side by side
      if (p.side) p.y = o.y + (p.y > H / 2 ? -36 : 36); else p.x = o.x + (p.x > W / 2 ? -36 : 36);
    }
    out.push(Object.assign(p, { m }));
  }
  for (const { x, y, a, m } of out) {
    if (m.blink) continue;
    const r = m.big ? 17 : 14;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(6,14,26,.82)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = m.c; ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + 6.283 * m.k); ctx.stroke();
    ctx.fillStyle = m.c; ctx.font = `800 ${m.big ? 8 : 11}px Orbitron, sans-serif`; ctx.textAlign = 'center'; ctx.fillText(m.label, 0, m.big ? 3 : 4);
    ctx.rotate(a); ctx.beginPath(); ctx.moveTo(r + 11, 0); ctx.lineTo(r + 3, -6); ctx.lineTo(r + 3, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
function evacOver() {
  if (run.done) return;
  const L = EV.lift, full = EV.aboard >= seats();
  const marks = [{ wx: L.x, wy: L.y, c: full && Math.floor(gameT * 4) % 2 ? '#eafff3' : '#5ad8ff', label: 'LIFT', k: 1, big: true }];
  for (const o of EV.surv) if (o.state === 'lit') { const k = clamp(o.life / o.life0, 0, 1); marks.push({ wx: o.wx, wy: o.wy, c: flareCol(k), label: String(Math.ceil(o.life)), k, blink: k < .25 && Math.floor(gameT * 5) % 3 === 0 }); }
  drawMarks(marks);
  // map
  const w = 92, h = Math.round(w * MAP_H / MAP_W), x = W - 104, y = 60, q = w / MAP_W;
  panel(x - 4, y - 4, w + 8, h + 8, 7);
  const dot = (wx, wy, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x + wx * q, y + wy * q, r, 0, 7); ctx.fill(); };
  ctx.strokeStyle = 'rgba(200,225,245,.35)'; ctx.lineWidth = 1; ctx.strokeRect(x + EV.cx * q, y + EV.cy * q, W * q, H * q);
  for (const o of EV.guards) if (!o.dead && o.e && o.e.counted) dot(o.awake ? o.e.x + EV.cx : o.wx, o.awake ? o.e.y + EV.cy : o.wy, 1.3, 'rgba(255,106,74,.8)'); // only guards you have met
  dot(L.x, L.y, 4, '#5ad8ff');
  for (const o of EV.surv) if (o.state === 'lit') { const k = o.life / o.life0; dot(o.wx, o.wy, 3 + (k < .25 ? Math.sin(gameT * 12) : 0), flareCol(k)); }
  if (!P.dead) { ctx.save(); ctx.translate(x + (P.x + EV.cx) * q, y + (P.y + EV.cy) * q); ctx.rotate(P.rot); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(3.5, 4); ctx.lineTo(-3.5, 4); ctx.closePath(); ctx.fill(); ctx.restore(); }
  if (EV.done && EV.leaveT > 0 && run.endT <= 0) { ctx.textAlign = 'center'; ctx.fillStyle = '#4cdf8a'; ctx.font = '800 16px Orbitron, sans-serif'; ctx.fillText(`LIFT LEAVES IN ${Math.ceil(3 - EV.leaveT)}`, W / 2, H * .36 + 140); }
  if (EV.stick) {
    ctx.strokeStyle = 'rgba(220,235,250,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(EV.stick.x, EV.stick.y, 62, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(220,235,250,.28)'; ctx.beginPath(); ctx.arc(EV.stick.px, EV.stick.py, 24, 0, 7); ctx.fill();
  }
}

PLAY.evac = {
  gen: evacGen, start: evacStart, update: evacUpdate, move: evacMove, dash: evacDash, enemy: evacEnemy,
  point(p, prev) {
    if (!pointer || pointer.mouse) EV.mouse = p;
    else if (prev && (!EV.from || EV.from.id !== pointer)) EV.from = { id: pointer, x: prev.x, y: prev.y }; // the stick centres where the finger landed
    return true;
  },
  hold: () => true,          // no vanguard: the mission ends when the lift leaves
  gone: () => false,         // guards are put to sleep instead of dropped at the screen edge
  allies: () => true,        // nothing to escort, and the ground must not start scrolling again
  pickup(p, dt) { const k = Math.pow(.12, dt); p.vx *= k; p.vy *= k; return true; }, // stars settle where they fall
  under: evacUnder, hud: evacHud, over: evacOver,
};
