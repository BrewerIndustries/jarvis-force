'use strict';
/* =====================================================================
   ESCORT · THE ROAD RUN
   The convoy drives a winding road at its own pace. The camera belongs to the pilot: fly up the
   screen to scout ahead of the trucks, drop to the bottom to fall back and cover them. Roadblocks
   stop the convoy until they are cleared, so the road ahead and the trucks behind both want you.

   Everything on the ground has a distance `d` along the route. road.cam is the distance drawn at
   HOME (60% down the screen), and SCROLL is simply the camera's speed, so the terrain code in
   game.js follows along unchanged.
   ===================================================================== */

const HOME = H * .6;
const TRUCK_GAP = 88, TRUCK_V = 70;
const AHEAD = 1000;           // how far past the convoy you can scout
const BEHIND = H * .32;       // how far back you can drop (leaves room to get under the raiders)
const STOP_AT = 150;          // the lead truck halts this far short of a roadblock
const MIN_Y = H * .3;         // the jet's ceiling while the camera is moving with it: always see what's coming

// on the road only; hp is scaled by mission, tier and threat like every other Legion unit
ET.block = { hp: 220, r: 36, stars: 12, mv: 'ground', ground: 1 };
ET.landmine = { hp: 8, r: 14, stars: 2, mv: 'ground', ground: 1, nocount: 1 };

CHATTER.roadblock = [['B', 'Roadblock! We are parked and I do NOT like parked!'], ['B', 'Road\'s shut, flyboy. Knock for us, would you?'], ['J', 'The convoy has stopped. Stopped convoys are what the Legion does best.']];
CHATTER.roadclear = [['B', 'Road\'s open before we even got there! You\'re spoiling us!'], ['B', 'Nothing but smoke and daylight ahead. Keep it up, flyboy!']];
CHATTER.raiders = [['B', 'Tanks in my mirrors! Drop back, drop back!'], ['B', 'Somebody\'s tailgating us with a CANNON!']];
CHATTER.trucklost = [['B', 'We lost a truck! Everybody else, keep rolling!'], ['J', 'One truck down. Please do not let there be another.']];
CHATTER.delivered = [['B', 'We\'re through the gate! Go swat whatever that big thing is!']];

let road = null;

const roadX = d => { // the winding centre line: straight at the start and at the depot gate
  const k = clamp(d / 700, 0, 1) * clamp((road.len - d) / 500, 0, 1);
  return W / 2 + k * (128 * Math.sin(d / 178 + road.p1) + 50 * Math.sin(d / 83 + road.p2));
};
const roadSlope = d => (roadX(d + 6) - roadX(d - 6)) / 12;
const roadY = d => HOME - (d - road.cam);
const roadD = y => road.cam + HOME - y;

PLAY.escort = {
  /* ---- the route: ground units and finds by distance, air raids by how far the convoy has got ---- */
  gen(lv, R) {
    const { s, L, tier } = lv, len = Math.round(TRUCK_V * (lv.len - 6));
    const items = [], raids = [], tl = lv.tl;
    const nB = 2 + (s >= 2 ? 1 : 0) + (s >= 5 ? 1 : 0);
    const line = { len, p1: R() * 6.28, p2: R() * 6.28 };
    road = line; // roadX needs the route while it is being laid out
    const blocks = [];
    for (let i = 0; i < nB; i++) {
      const d = Math.round(len * (.24 + .62 * i / (nB - 1)) + (R() - .5) * 160), x = roadX(d);
      blocks.push(d);
      items.push({ d, type: 'block', x });
      for (const side of [-1, 1]) items.push({ d: d + 20 + R() * 30, type: 'turret', x: clamp(x + side * (92 + R() * 25), XL + 40, XR - 40) });
      if (s >= 2) items.push({ d: d + 110, type: 'tank', x, mv: 'ground' }); // dug in behind the barricade
      if (s >= 4) items.push({ d: d - 60, type: 'turret', x: x > W / 2 ? XL + 70 : XR - 70 });
      if (tier > 0) items.push({ d: d + 150, type: 'turret', x: clamp(x + (R() - .5) * 260, XL + 40, XR - 40) });
    }
    // mines buried in the stretches between: harmless to the jet, not to a truck
    const gaps = [500, ...blocks.map(d => d + 260)];
    gaps.forEach((from, i) => {
      const to = (blocks[i] || len) - 260, n = 2 + (s >= 4 ? 1 : 0);
      if (to - from > 200) for (let k = 0; k < n; k++) { const d = from + (to - from) * (k + R() * .8) / n; items.push({ d, type: 'landmine', x: roadX(d) + (R() - .5) * 26 }); }
    });
    // survivors, caches, salvage and data cores keep their place in the mission, spread along the route instead
    for (const e of tl) if (['survivor', 'cache', 'salvage'].includes(e.type)) {
      const d = clamp(e.t / lv.len, .06, .95) * len, rx = roadX(d); let x = e.x;
      if (Math.abs(x - rx) < 95) x = rx + (rx > W / 2 ? -1 : 1) * (100 + R() * 40);
      items.push({ ...e, d, x });
    }
    const pool = ['vee', 'sine', 'fighters', 'helis', 'bomber', 'gunship', 'divers'];
    if (s >= 2) pool.push('divers', 'splitters', 'snipers', 'fighters');
    if (s >= 4) pool.push('helis', 'gunship', 'bomber');
    for (let d = 160; d < len - 250; d += (330 - Math.min(90, L * 5)) + R() * 90) raids.push({ d, w: pool[Math.floor(R() * pool.length)], n: 1 + Math.floor(R() * 1e6) });
    if (tier > 0) { const n = Math.round(len / 300 * TIERS[tier].extra); for (let i = 0; i < n; i++) raids.push({ d: 220 + R() * (len - 600), w: pool[Math.floor(R() * pool.length)], n: 1 + Math.floor(R() * 1e6) }); }
    // raiders come up the road from behind, between roadblocks
    const nR = s >= 4 ? 3 : s >= 2 ? 2 : 1;
    for (let i = 0; i < nR; i++) raids.push({ d: len * (.4 + (nR > 1 ? .42 * i / (nR - 1) : .1)), w: 'raiders', n: 2 + (s >= 5 ? 1 : 0) + (tier > 1 ? 1 : 0) });
    items.sort((a, b) => a.d - b.d); raids.sort((a, b) => a.d - b.d);
    lv.route = { ...line, items, raids, blocks };
    lv.tl = []; // raids are called in as the convoy drives; hold() keeps the boss back until it is through the gate
  },

  start() {
    const r = LV.route;
    road = { ...r, items: r.items.slice(), raids: r.raids.slice(), marks: r.blocks.map(d => ({ d, up: true })), lead: 170, v: 0, cam: 170, camV: 0,
      halt: 0, haltT: 0, hurtT: 0, done: false, stash: [], seen: 0 };
    const hp = 240 * (1 + LV.s * .45) * (1 + .4 * LV.tier); // tiers bring far more fire
    for (let i = 0; i < 3; i++) allies.push({ kind: 'truck', i, d: road.lead - i * TRUCK_GAP, x: W / 2, y: HOME + i * TRUCK_GAP, hw: 22, hh: 34, hp, max: hp, last: hp, ang: 0 });
    clearVerge();
  },

  hold() { return !road.done; },

  // whoever is after the convoy keeps firing wherever it is; the rest only fight on screen
  enemy(e, dt) {
    if (e.boss || road.done) { e.inRange = undefined; return false; }
    // drones break off once they have flown past the lead truck; only raiders attack from behind
    e.inRange = e.y > 20 && e.y < (e.mv === 'raider' ? YB : e.ally ? Math.max(H * .72, roadY(road.lead) - 20) : H * .72);
    if (e.mv !== 'raider') return false;
    const gap = road.lead - 2 * TRUCK_GAP - 190 - e.slot * 62 - e.d; // station: just behind the last truck
    e.d += (road.v + clamp(gap * 1.2, -60, 150)) * dt; e.x = roadX(e.d) + e.lane; e.y = roadY(e.d);
    return true;
  },

  /* ---- before the world moves: drive the convoy, then let the jet's height on screen drive the camera ---- */
  pre(dt) {
    stashTerrain();
    if (road.done) {
      road.camV += (70 - road.camV) * Math.min(1, dt * 1.6); SCROLL = Math.abs(road.camV - 70) < .3 ? 70 : road.camV;
      road.cam += SCROLL * dt; road.v = SCROLL; return;
    }
    const block = road.marks.find(m => m.up && m.d > road.lead);
    const room = block ? block.d - STOP_AT - road.lead : 1e9;
    const want = room <= 0 ? 0 : TRUCK_V * clamp(room / 60, .12, 1);
    road.v += (want - road.v) * Math.min(1, dt * 3);
    const lead0 = road.lead; road.lead += Math.min(road.v * dt, Math.max(0, room)); road.v = (road.lead - lead0) / Math.max(dt, 1e-3);
    if (block && room < 4) {
      if (!road.halt) { road.halt = 1; road.haltT = 5; block.stopped = true; banner = { a: 'ROADBLOCK', b: 'The convoy is stuck until you clear it', t: 2.2, warn: true }; SND.warn(); chatter('roadblock', 1); }
    } else road.halt = 0;

    const y = P.dead ? HOME : P.y;
    const push = y < H * .55 ? 260 * clamp((H * .55 - y) / (H * .55 - MIN_Y - 10), 0, 1) : y > H * .86 ? -300 * clamp((y - H * .86) / (H * .08), 0, 1) : 0;
    road.camV += (road.v + push - road.camV) * Math.min(1, dt * 5);
    const c0 = road.cam;
    road.cam = clamp(road.cam + road.camV * dt, road.lead - BEHIND, Math.min(road.lead + AHEAD, Math.max(road.len + 60, road.lead)));
    SCROLL = (road.cam - c0) / Math.max(dt, 1e-3); road.camV = clamp(road.camV, SCROLL - 60, SCROLL + 60);

    // the fight goes on wherever the trucks are, even off the bottom of the screen
    YB = Math.max(H, roadY(road.lead - 2 * TRUCK_GAP) + 640);
    // drones and the fire meant for the trucks keep station on the convoy, not on the screen
    const dy = SCROLL * dt - road.v * dt;
    for (const e of enemies) if (!e.ground && !e.boss) { e.y += dy; if (e.ty != null) e.ty += dy; }
    for (const b of eb) if (b.ally) b.y += dy;
    for (const p of parts) { p.y += dy; if (p.zap) p.y2 += dy; }
    for (const t of texts) t.y += dy;
    for (const b of booms2) b.y += dy;
  },

  /* ---- after everything has moved: trucks, raiders, mines, and whatever comes up next ---- */
  allies(dt) {
    if (!road.done) P.y = Math.max(P.y, MIN_Y);
    for (const a of allies) {
      if (a.hp < a.last) { road.hurtT = 1.4; if (a.dead) chatter('trucklost', 1, true); }
      a.last = a.hp; if (a.flash > 0) a.flash -= dt;
      if (!a.dead) a.d = a.safe ? a.d + 230 * dt : road.lead - a.i * TRUCK_GAP;
      a.x = roadX(a.d); a.y = roadY(a.d); a.ang = Math.atan(roadSlope(a.d));
      if (a.dead) { if (a.y < H + 40 && Math.random() < dt * 9) parts.push({ kind: 'smoke', x: a.x + rand(-10, 10), y: a.y, vx: rand(-8, 14), vy: rand(-40, -18), t: 1.3, max: 1.3, sz: rand(8, 14), grow: 20, drag: .98 }); continue; }
      if (road.v > 8 && a.y < H + 60 && Math.random() < dt * 9) parts.push({ kind: 'smoke', x: a.x + rand(-8, 8), y: a.y + a.hh, vx: rand(-8, 8), vy: 20, t: .55, max: .55, sz: rand(4, 7), grow: 12, drag: .97 });
    }
    if (road.hurtT > 0) road.hurtT -= dt;
    if (road.done) { for (const e of enemies) if (e.mv === 'raider') e.y += SCROLL * dt; return true; }

    const live = allies.filter(a => !a.dead), off = road.cam - road.lead;
    for (const e of enemies) {
      if (e.dead || e.neutral) continue;
      if (e.wants == null) e.wants = e.ally;
      e.ally = e.wants && live.some(a => dist2(a, e) < 640 * 640); // out of range of the trucks they shoot at you
      if (!e.ground && e.y < off - 60 && e.mv !== 'dive' && e.mv !== 'cross') e.y += 170 * dt; // called in from up the road: hurry down to the convoy
      if (e.type === 'landmine') {
        const a = live.find(o => Math.abs(o.x - e.x) < 32 && Math.abs(o.y - e.y) < 42);
        if (a) { e.dead = true; boom(e.x, e.y, 22); scorch(e.x, e.y, 26); SND.boom(22, sndPan(e.x)); hurtAlly(a, 60); }
      } else if (e.type === 'diver') {
        const a = live.find(o => e.ally && Math.abs(e.x - o.x) < o.hw + e.r * .6 && Math.abs(e.y - o.y) < o.hh + e.r * .6);
        if (a) { e.dead = true; boom(e.x, e.y, e.r); hurtAlly(a, 16); }
      }
    }
    // roadblocks: gone when the barricade is
    for (const m of road.marks) if (m.up && m.e && m.e.dead) {
      m.up = false;
      if (!m.stopped) { // cleared before the convoy ever had to brake
        const v = Math.round((20 + LV.L * 8) * DIFFS[save.diff].stars * TM.stars); run.stars += v; run.scouted = (run.scouted || 0) + 1;
        texts.push({ x: clamp(m.e.x, camX + 120, camX + W - 120), y: m.e.y - 44, s: `ROAD CLEAR +${v}★`, c: '#4cdf8a', t: 1.6, sz: 17 }); chatter('roadclear', .7);
      } else texts.push({ x: clamp(m.e.x, camX + 120, camX + W - 120), y: m.e.y - 44, s: 'ROAD OPEN · CONVOY MOVING', c: '#ffb347', t: 1.6, sz: 15 });
    }
    // units dug in along the route appear as the camera reaches them
    while (road.items.length && road.items[0].d < road.cam + HOME + 90) {
      const it = road.items.shift(), e = spawn({ ...it, y: roadY(it.d), tgt: 1 });
      e.x = e.x0 = it.x; e.road = it.type === 'block' || it.type === 'landmine' || it.mv === 'ground';
      if (it.type === 'block') { e.hp = e.maxHp = e.maxHp / TM.hp; road.marks.find(m => m.d === it.d).e = e; } // same wall on every tier: the extra guns are the hard part
    }
    while (road.raids.length && road.raids[0].d <= road.lead) callRaid(road.raids.shift());
    if (road.halt && (road.haltT -= dt) <= 0) { road.haltT = 8.5; callRaid({ w: Math.random() < .6 ? 'divers' : 'vee', n: 1 + Math.floor(Math.random() * 1e6), extra: true }); } // sitting ducks draw a crowd

    if (road.lead >= road.len && live.length) {
      road.done = true; LV.tl = []; LV.len = Math.min(LV.len, levelT); YB = H;
      road.camV = SCROLL;
      const n = live.length; for (const a of live) a.safe = true;
      banner = { a: 'CONVOY THROUGH', b: n === 3 ? 'All three trucks made the gate' : `${n} of 3 trucks made the gate`, t: 2.6 }; SND.rescue(); chatter('delivered', 1, true);
    }
    return true;
  },

  /* ---- drawing ---- */
  ground() { drawRoad(); },

  drawAllies() {
    for (const e of enemies) if (e.type === 'block') drawBlock(e); else if (e.type === 'landmine') drawLandmine(e);
    drawGate();
    for (const a of allies) if (a.y > -70 && a.y < H + 70) drawTruck(a);
    return true;
  },

  haze() { // rain hides the ground, not the people you're there for
    ctx.globalAlpha = .6; for (const a of allies) if (!a.dead && a.y > -70 && a.y < H + 70) drawTruck(a); ctx.globalAlpha = 1;
  },

  hud() {
    if (road.done) return true;
    const live = allies.filter(a => !a.dead), M = MODES.escort, hot = road.hurtT > 0 && Math.floor(gameT * 7) % 2 === 0;
    // one bar per truck
    const w = 200, x = W / 2 - w / 2, y = 92;
    panel(x, y, w, 34, 7);
    ctx.textAlign = 'center'; ctx.font = '800 11px Orbitron, sans-serif'; ctx.fillStyle = hot ? '#ff5a4f' : M.c;
    ctx.fillText(road.halt ? 'CONVOY HALTED' : road.hurtT > 0 ? 'CONVOY UNDER FIRE' : `CONVOY ${live.length}/3`, W / 2, y + 16);
    for (const a of allies) {
      const bx = x + 12 + a.i * 60, k = clamp(a.hp / a.max, 0, 1);
      ctx.fillStyle = a.dead ? 'rgba(255,90,79,.3)' : 'rgba(255,255,255,.12)'; ctx.fillRect(bx, y + 23, 56, 5);
      ctx.fillStyle = k > .35 ? M.c : '#ff5a4f'; ctx.fillRect(bx, y + 23, 56 * k, 5);
    }
    // the route: depot at the top, trucks and jet moving up it
    const rx = 22, top = 158, h = 300, at = d => top + h * (1 - clamp(d / road.len, 0, 1));
    panel(8, top - 22, 28, h + 40, 8);
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(rx, top); ctx.lineTo(rx, top + h); ctx.stroke();
    ctx.strokeStyle = M.c; ctx.beginPath(); ctx.moveTo(rx, at(road.lead)); ctx.lineTo(rx, top + h); ctx.stroke();
    ctx.fillStyle = '#4cdf8a'; ctx.fillRect(rx - 7, top - 8, 14, 4);
    for (const m of road.marks) {
      const my = at(m.d);
      if (m.up) { ctx.fillStyle = '#ff5a4f'; ctx.fillRect(rx - 8, my - 3, 16, 6); } else { ctx.fillStyle = 'rgba(76,223,138,.8)'; ctx.fillRect(rx - 3, my - 3, 6, 6); }
    }
    ctx.fillStyle = hot ? '#ff5a4f' : M.c; ctx.fillRect(rx - 5, at(road.lead) - 4, 10, 12);
    const jy = at(roadD(P.y)); ctx.fillStyle = '#7fe3ff'; ctx.beginPath(); ctx.moveTo(rx + 13, jy - 5); ctx.lineTo(rx + 4, jy); ctx.lineTo(rx + 13, jy + 5); ctx.closePath(); ctx.fill();
    // the convoy or its attackers are below the screen
    const ly = roadY(road.lead);
    if (ly > H + 20) edgeMark(clamp(roadX(road.lead) - camX, 90, W - 150), hot ? '#ff5a4f' : M.c, `CONVOY ${Math.round((ly - P.y) / 10)}m`);
    else if (enemies.some(e => e.mv === 'raider' && e.y > H)) edgeMark(clamp(roadX(road.lead - 400) - camX, 90, W - 150), Math.floor(gameT * 6) % 2 ? '#ff5a4f' : '#ffcc33', 'RAIDERS BEHIND');
    // and the next roadblock is above it
    const nb = road.marks.find(m => m.up && m.d > road.lead);
    if (nb && roadY(nb.d) < -20 && nb.d - road.lead < 900) {
      const bx = clamp(roadX(nb.d) - camX, 80, W - 80);
      ctx.fillStyle = '#ff5a4f'; ctx.font = '800 11px Orbitron, sans-serif'; ctx.textAlign = 'center';
      ctx.beginPath(); ctx.moveTo(bx, 134); ctx.lineTo(bx - 9, 146); ctx.lineTo(bx + 9, 146); ctx.closePath(); ctx.fill();
      ctx.fillText('ROADBLOCK', bx, 160);
    }
    return true;
  },
};

function edgeMark(x, c, txt) {
  const y = H - 156; // clear of the radio box
  ctx.font = '800 12px Orbitron, sans-serif'; ctx.textAlign = 'center';
  const w = ctx.measureText(txt).width + 34;
  panel(x - w / 2, y - 17, w, 26, 8);
  ctx.fillStyle = c; ctx.fillText(txt, x + 7, y);
  const ax = x - w / 2 + 14, b = Math.sin(gameT * 8) * 2; ctx.beginPath(); ctx.moveTo(ax - 6, y - 9 + b); ctx.lineTo(ax + 6, y - 9 + b); ctx.lineTo(ax, y + b); ctx.closePath(); ctx.fill();
}

// an air raid on the convoy, or raiders coming up the road behind it
function callRaid(r) {
  const off = road.cam - road.lead;
  if (r.w === 'raiders') {
    const d0 = Math.min(road.lead - 2 * TRUCK_GAP - 480, roadD(H + 70));
    for (let i = 0; i < r.n; i++) {
      const e = spawn({ type: 'tank', mv: 'raider', x: W / 2, y: H + 70, tgt: 1 });
      e.d = d0 - i * 70; e.slot = Math.floor(i / 2); e.lane = r.n === 1 ? 0 : i % 2 ? 26 : -26; e.road = true; e.x = e.x0 = roadX(e.d); e.y = roadY(e.d);
    }
    banner = { a: 'RAIDERS BEHIND', b: 'Drop back and cover the trucks', t: 2.2, warn: true }; SND.warn(); chatter('raiders', 1);
    return;
  }
  const evs = [], R = rng(r.n);
  addWave(evs, r.w, levelT, R, LV.s); widen(evs);
  for (const e of evs) {
    if (e.ty != null) e.ty += off;
    e.y = e.y == null ? Math.min(-40, off - 40) : e.y + off;
    e.tgt = r.w === 'divers' || R() < .5;
    if (r.extra) e.counted = false;
  }
  LV.tl = LV.tl.concat(evs).sort((a, b) => a.t - b.t);
}

// scenery that has dropped off the bottom waits here, because the camera can come back for it
function stashTerrain() {
  const keep = [];
  for (const o of terrain) if (o.y - o.ext > H + 40) { o.d = roadD(o.y); road.stash.push(o); } else keep.push(o);
  let back = false;
  road.stash = road.stash.filter(o => {
    o.y = roadY(o.d);
    if (o.y - o.ext <= H + 30) { keep.push(o); back = true; return false; }
    return o.d > road.lead - 1400;
  });
  terrain = keep;
  if (back) terrain.sort((a, b) => (a.layer || 1) - (b.layer || 1));
  clearVerge();
}
// nothing stands on the road: new scenery is moved to the roomier side of it
function clearVerge() {
  for (const o of terrain) {
    if (o.verge) continue;
    o.verge = true;
    if (o.beh === 'tall') { o.beh = 'low'; o.h = 46; } // no solid towers: the camera would throw you into them
    let r = o.r || 40; if (o.pts) for (const p of o.pts) r = Math.max(r, Math.abs(p[0]));
    let lo = 1e9, hi = -1e9; for (let y = -r; y <= r; y += r / 3) { const x = roadX(roadD(o.y + y)); lo = Math.min(lo, x); hi = Math.max(hi, x); }
    const m = r + 58;
    if (o.x > lo - m && o.x < hi + m) o.x = lo - XL > XR - hi ? lo - m : hi + m;
  }
}

/* ------------------------------ DRAWING ------------------------------ */
const ROAD_LOOK = {
  isles: { bank: '#5d584a', edge: '#8e8468', top: '#77705e', rut: 'rgba(50,44,34,.35)', line: 'rgba(240,226,170,.55)', rim: 'rgba(232,255,255,.28)' }, // rubble causeway over the shallows
  seas:  { bank: '#7fa3b8', edge: '#eef8fd', top: '#c3dbe8', rut: 'rgba(90,130,155,.4)', line: null, rim: 'rgba(10,30,46,.35)' },                      // packed ice, marked with flags
  storm: { bank: '#2a241c', edge: '#5b4c39', top: '#4a3d2e', rut: 'rgba(20,14,8,.45)', line: null, rim: 'rgba(0,0,0,.25)' },                          // moor track, mud and puddles
  core:  { bank: '#151926', edge: '#5fe0ff', top: '#343b4e', rut: 'rgba(12,14,24,.45)', line: 'rgba(176,107,255,.7)', rim: 'rgba(95,224,255,.14)' },   // transit deck with lit edges
};
const lookOf = () => ROAD_LOOK[BIOMES[curSector]] || ROAD_LOOK.isles;

function roadPath(dx = 0) {
  ctx.beginPath();
  for (let y = H + 40, first = true; y >= -40; y -= 20, first = false) { const x = roadX(roadD(y)) + dx; first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
}
function drawRoad() {
  const K0 = lookOf(), B = BIOMES[curSector];
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  const lay = (w, c, dx = 0) => { roadPath(dx); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); };
  lay(118, K0.rim);
  ctx.translate(5, 7); lay(98, 'rgba(0,0,0,.3)'); ctx.translate(-5, -7);
  lay(98, K0.bank); lay(86, K0.edge); lay(B === 'core' ? 80 : 76, K0.top);
  lay(9, K0.rut, -14); lay(9, K0.rut, 14);
  if (K0.line) { ctx.setLineDash([22, 24]); ctx.lineDashOffset = -(road.cam % 46); lay(3, K0.line); ctx.setLineDash([]); }
  // wear, puddles and markers, fixed to the road by their distance along it
  const step = 64, i0 = Math.floor(roadD(H + 40) / step), i1 = Math.ceil(roadD(-40) / step);
  for (let i = i0; i <= i1; i++) {
    const h = hash(i, 3), d = i * step + h * 30, x = roadX(d), y = roadY(d), side = hash(i, 7) < .5 ? -1 : 1;
    if (B === 'storm' && h < .5) { ctx.fillStyle = 'rgba(120,150,170,.35)'; ctx.beginPath(); ctx.ellipse(x + side * 16, y, 8 + h * 18, 6 + h * 9, 0, 0, 7); ctx.fill(); }
    else if (B === 'core') { ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(x - 38, y, 76, 2); }
    else if (h < .4) { ctx.fillStyle = B === 'seas' ? 'rgba(255,255,255,.4)' : 'rgba(30,26,20,.28)'; ctx.beginPath(); ctx.ellipse(x + side * 20, y, 6 + h * 16, 4 + h * 8, h * 6, 0, 7); ctx.fill(); }
    if (B === 'isles') { ctx.fillStyle = '#6f6956'; for (const sx of [-1, 1]) { const q = hash(i, sx + 11); ctx.beginPath(); ctx.arc(x + sx * (47 + q * 6), y + q * 30, 5 + q * 5, 0, 7); ctx.fill(); } }
    if (B === 'seas' && i % 3 === 0) for (const sx of [-1, 1]) { // marker poles
      ctx.fillStyle = '#3a2a22'; ctx.fillRect(x + sx * 50 - 1.5, y - 18, 3, 20);
      ctx.fillStyle = '#e8503a'; ctx.beginPath(); ctx.moveTo(x + sx * 50, y - 18); ctx.lineTo(x + sx * 50 + 12, y - 14); ctx.lineTo(x + sx * 50, y - 9); ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

function drawTruck(a) {
  ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ang);
  const w = a.hw, h = a.hh, lit = a.flash > 0, lead = a.i === 0;
  if (a.dead) {
    ctx.fillStyle = 'rgba(12,9,7,.85)'; rr(-w, -h, w * 2, h * 2, 4); ctx.fill();
    ctx.fillStyle = '#3a2d24'; ctx.fillRect(-w + 5, -h + 18, w * 2 - 10, 14); ctx.restore(); return;
  }
  if (!a.safe && (BIOMES[curSector] === 'storm' || BIOMES[curSector] === 'core')) { // headlights
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, -h, 0, -h - 90); g.addColorStop(0, 'rgba(255,236,180,.3)'); g.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-14, -h); ctx.lineTo(-34, -h - 90); ctx.lineTo(34, -h - 90); ctx.lineTo(14, -h); ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = 'rgba(0,0,0,.32)'; rr(-w + 6, -h + 9, w * 2, h * 2, 5); ctx.fill();
  ctx.fillStyle = '#1d222b'; for (const sy of [-h + 5, h - 34, h - 17]) for (const sx of [-w - 3, w - 4]) ctx.fillRect(sx, sy, 7, 15);
  // cab
  const cab = ctx.createLinearGradient(-w, 0, w, 0); cab.addColorStop(0, lead ? '#d9743a' : '#a9976c'); cab.addColorStop(1, lead ? '#8d3f1c' : '#6b5d3e');
  ctx.fillStyle = lit ? '#fff' : cab; rr(-w + 3, -h, w * 2 - 6, 21, 5); ctx.fill();
  ctx.fillStyle = '#a7dcff'; ctx.fillRect(-w + 7, -h + 8, w * 2 - 14, 6); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(-w + 9, -h + 9, 9, 2);
  ctx.fillStyle = '#fff3c4'; ctx.fillRect(-w + 5, -h, 6, 3); ctx.fillRect(w - 11, -h, 6, 3);
  // canvas-covered bed
  const bed = ctx.createLinearGradient(-w, 0, w, 0); bed.addColorStop(0, '#d8c69b'); bed.addColorStop(.45, '#bba87a'); bed.addColorStop(1, '#7c6c48');
  ctx.fillStyle = lit ? '#fff' : bed; rr(-w, -h + 23, w * 2, h * 2 - 23, 4); ctx.fill();
  ctx.fillStyle = 'rgba(60,48,26,.35)'; for (let y = -h + 32; y < h - 4; y += 11) ctx.fillRect(-w + 1, y, w * 2 - 2, 2);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 8, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#2fa866'; ctx.fillRect(-3, 0, 6, 16); ctx.fillRect(-8, 5, 16, 6);
  ctx.restore();
}

function drawBlock(e) {
  ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(Math.atan(roadSlope(roadD(e.y))));
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(-50, -8, 108, 30);
  for (const sx of [-34, 0, 34]) { // concrete blocks under a striped beam
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#6d7480'; rr(sx - 16, -14, 32, 28, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(sx - 14, -13, 28, 5);
  }
  ctx.save(); ctx.beginPath(); ctx.rect(-54, -6, 108, 13); ctx.clip();
  ctx.fillStyle = e.flash > 0 ? '#fff' : '#d8402a'; ctx.fillRect(-54, -6, 108, 13);
  ctx.fillStyle = '#f3ead8'; for (let x = -60; x < 60; x += 24) { ctx.beginPath(); ctx.moveTo(x, 7); ctx.lineTo(x + 12, 7); ctx.lineTo(x + 22, -6); ctx.lineTo(x + 10, -6); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  const on = Math.floor(gameT * 4) % 2; for (const sx of [-1, 1]) { ctx.fillStyle = (sx > 0) === !!on ? '#ff4d3a' : '#7a2418'; ctx.beginPath(); ctx.arc(sx * 48, 0, 6, 0, 7); ctx.fill(); }
  ctx.restore();
}
function drawLandmine(e) {
  const on = Math.floor(gameT * 3 + e.x0) % 2;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(e.x + 2, e.y + 3, 14, 0, 7); ctx.fill();
  ctx.fillStyle = e.flash > 0 ? '#fff' : '#3d434d'; ctx.beginPath(); ctx.arc(e.x, e.y, 13, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc(e.x, e.y, 10, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = on ? '#ff4d3a' : '#7a2418'; ctx.beginPath(); ctx.arc(e.x, e.y, 4.5, 0, 7); ctx.fill();
}
function drawGate() { // the depot: the convoy is safe past this line
  const y = roadY(road.len); if (y < -80 || y > H + 80) return;
  const x = roadX(road.len);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x - 84, y - 2, 180, 34);
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#4b5563'; rr(x + sx * 72 - 20, y - 24, 40, 48, 4); ctx.fill();
    ctx.fillStyle = '#6b7686'; rr(x + sx * 72 - 15, y - 20, 30, 36, 3); ctx.fill();
    ctx.fillStyle = Math.floor(gameT * 2) % 2 ? '#4cdf8a' : '#2a7a4c'; ctx.beginPath(); ctx.arc(x + sx * 72, y - 4, 7, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#2f3947'; ctx.fillRect(x - 54, y - 12, 108, 22);
  ctx.fillStyle = '#4cdf8a'; ctx.font = '800 13px Orbitron, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('DEPOT', x, y + 4);
}
