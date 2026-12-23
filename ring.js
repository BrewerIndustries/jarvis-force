/* Defend missions: the ring. A survivor camp sits in the middle of the screen and the jet circles it on a fixed
   ring with its guns facing outward, while the Legion comes in from every side. Anything that slips past the ring
   is behind your guns and hits the camp. When the airlift is done the jet breaks off, the world scrolls again and
   the vanguard arrives as in any other mission.
   Plugs into game.js through the play-style hooks (see PLAY there). */
const RING = { x: W / 2, y: 470, r: 180, z: .82, warn: 1.4, keySpin: 3.2, ptrSpin: 5 };
const RING_CAMP = { r: 74, hp: 300 }; // hp grows 45% per sector and 25% per tier, as enemy fire does
// 2-2 on Mk I is where you learn the ring: fewer waves from one side at a time, slower and softer drones that
// fire less often, and longer warnings. Everything else flies at full strength.
const RING_FULL = { gap: 1, hp: .9, pace: 1, fire: 1, warn: RING.warn, pincers: true };
const RING_FIRST = { gap: 1.2, hp: .6, pace: .87, fire: 1.4, warn: 2, pincers: false };
const ringEase = lv => lv.L === 5 && !lv.tier ? RING_FIRST : RING_FULL;
// what a drone does to the camp if it gets through
const RING_CRASH = { scout: 12, mini: 6, diver: 20, fighter: 22, splitter: 26, mine: 24, heli: 20, gunship: 40, sniper: 20, bomber: 30 };
const TAU = Math.PI * 2;
const angDiff = (a, b) => { const d = (a - b) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };
let ring = null; // { phase: 'in' | 'on' | 'out', a, r, want, q: [incoming], camp, hold }

// distance from the camp to the edge of the visible world in a direction. The screen is tall, so the sides are close.
const ringEdge = a => Math.min(W / 2 / RING.z / Math.max(1e-3, Math.abs(Math.cos(a))), (Math.sin(a) < 0 ? RING.y : H - RING.y) / RING.z / Math.max(1e-3, Math.abs(Math.sin(a))));
const ringPost = a => Math.min(ringEdge(a) - 40, 335); // where shooters hold and fire from
const ringPut = (e, a, d) => { e.x = RING.x + Math.cos(a) * d; e.y = RING.y + Math.sin(a) * d; };

/* ---- the level: seeded waves, each from its own direction */
function ringWave(tl, w, t, a, R, s) {
  const add = (type, dt = 0, da = 0, o = {}) => tl.push({ t: t + dt, type, a: a + da, ...o });
  switch (w) {
    case 'vee': for (let i = -2; i <= 2; i++) add('scout', Math.abs(i) * .22, i * .13); break;
    case 'spiral': { const dir = R() < .5 ? 1 : -1; for (let i = 0; i < 6; i++) add('scout', i * .38, 0, { mv: 'spiral', dir }); break; }
    case 'divers': for (let i = 0; i < 3; i++) add('diver', i * .5, (R() - .5) * .9); break;
    case 'fighters': for (let i = 0; i < 2 + (s >= 2 ? 1 : 0); i++) add('fighter', i * .3, (i - .5) * .42); break;
    case 'helis': add('heli', 0, -.3); add('heli', .4, .3); break;
    case 'gunship': add('gunship'); break;
    case 'splitters': add('splitter', 0, -.2); add('splitter', .7, .25); break;
    case 'snipers': add('sniper', 0, -.35); add('sniper', .4, .35); break;
    case 'tanks': add('tank', 0, -.2); add('tank', .8, .2); break;
    case 'mines': for (let i = 0; i < 4; i++) add('mine', i * .35, (i - 1.5) * .3); break;
    case 'bomber': add('bomber', 0, 0, { dir: R() < .5 ? 1 : -1 }); break;
  }
}
function ringGen(lv, R) {
  const { s, tier, len } = lv, first = 6, ez = ringEase(lv);
  // keep the mission's survivors, caches and crates, now arriving from any side; the waves are all new
  const extras = lv.tl.filter(e => e.type === 'survivor' || e.type === 'cache' || e.type === 'salvage');
  extras.forEach(e => { e.t = first + 1 + clamp(e.t / len, 0, 1) * (len - first - 22); e.a = R() * TAU; });
  const tl = extras, pool = ['vee', 'vee', 'spiral', 'fighters', 'helis', 'mines', 'divers', 'gunship'];
  if (ez === RING_FIRST) pool.splice(pool.indexOf('gunship'), 1);
  else if (s >= 1) pool.push('splitters', 'tanks', 'divers');
  if (s >= 2) pool.push('snipers', 'fighters', 'bomber');
  if (s >= 4) pool.push('gunship', 'splitters');
  const deck = []; // deal the pool like cards, so no wave type repeats itself for long
  const deal = () => { if (!deck.length) deck.push(...pool); return deck.splice(Math.floor(R() * deck.length), 1)[0]; };
  let a = R() * TAU, n = 0;
  for (let t = first; t < len - 7; t += (Math.max(2, 3.1 - s * .22) + R() * .7) * ez.gap, n++) {
    a += (R() < .5 ? -1 : 1) * (1 + R() * 1.7); // always a different side from the last one
    ringWave(tl, n < 2 ? 'vee' : deal(), t, a, R, s);
    if (ez.pincers && t > len * .4 && n % 3 === 0) ringWave(tl, 'vee', t + .5, a + Math.PI, R, s); // pincers, late on
  }
  const R2 = rng(lv.L * 7919 + 13 + tier * 101), more = Math.round(len / 6 * TIERS[tier].extra);
  for (let i = 0; i < more; i++) ringWave(tl, pool[Math.floor(R2() * pool.length)], first + 3 + R2() * (len - first - 11), R2() * TAU, R2, s);
  tl.sort((x, y) => x.t - y.t);
  lv.tl = tl;
}

function ringStart() {
  const hp = RING_CAMP.hp * (1 + LV.s * .45) * (1 + (LV.tier || 0) * .25);
  const camp = { kind: 'camp', x: RING.x, y: -110, hw: RING_CAMP.r * .8, hh: RING_CAMP.r * .8, hp, max: hp };
  allies.push(camp);
  ring = { ease: ringEase(LV), phase: 'in', a: Math.PI / 2, r: RING.r, want: null, vx: 0, vy: 0, q: [], camp, hold: null, dash: 0, hit: 0 };
}

/* ---- every frame */
function ringUpdate(dt) {
  if (!ring) return;
  const c = ring.camp;
  view.x = RING.x; view.y = RING.y;
  if (ring.phase === 'in') {
    // clear ground for the camp, and nothing solid or tall enough to hide a drone
    terrain = terrain.filter(o => !o.beh || Math.abs(o.x - c.x) > 150 || Math.abs(o.y - c.y) > 150);
    for (const o of terrain) if (o.beh && o.beh !== 'low') { o.beh = 'low'; o.h = Math.min(o.h, 46); }
    view.z += (RING.z - view.z) * Math.min(1, dt * 1.6);
    SCROLL = clamp((RING.y - c.y) * 1.5, 24, 230); c.y += SCROLL * dt;
    if (c.y >= RING.y) {
      c.y = RING.y; SCROLL = 0; view.z = RING.z; ring.phase = 'on'; ring.hold = Math.max(20, LV.len - levelT);
      ring.a = Math.atan2(P.y - RING.y, P.x - RING.x); ring.r = Math.hypot(P.x - RING.x, P.y - RING.y);
      ring.vx = P.x - RING.x; ring.vy = P.y - RING.y; ring.want = null; P.tx = null;
      banner = { a: 'HOLD THE RING', b: `Airlift in ${Math.ceil(ring.hold)} seconds. Watch every side`, t: 2.8, warn: true }; SND.warn();
    }
  } else if (ring.phase === 'on') {
    ring.hold -= dt;
    if (ring.boss ? ring.boss.dead : ring.hold <= 0 && !c.dead) ring.boss ? (ringRelease(), sbDown('defend')) : ringBoss(); // the airlift can't land until its boss is dead: bosses.js
  } else {
    view.z += (1.004 - view.z) * Math.min(1, dt * 1.8); if (view.z > 1) view.z = 1;
    P.rot += angDiff(0, P.rot) * Math.min(1, dt * 4); if (Math.abs(P.rot) < .01) P.rot = 0;
    SCROLL += ((c.y < H + 130 ? 210 : 70) - SCROLL) * Math.min(1, dt * 1.6); c.y += SCROLL * dt;
    if (view.z === 1 && P.rot === 0 && c.y >= H + 140) { ring = null; YT = 0; YB = H; return; }
  }
  // the visible world is taller than the screen while zoomed out
  YT = view.y - view.y / view.z; YB = view.y + (H - view.y) / view.z;
  if (ring.hit > 0) ring.hit -= dt;
  if (c.flash > 0) ring.hit = .35;
  for (const w of ring.q) if ((w.warn -= dt) <= 0) spawn(w.ev);
  ring.q = ring.q.filter(w => w.warn > 0);
}
function ringRelease() {
  const c = ring.camp, v = Math.round((120 + LV.L * 20) * DIFFS[save.diff].stars * TM.stars * (c.hp / c.max + .5));
  run.stars += v; run.rescueStars += v; c.safe = true; SND.rescue();
  banner = { a: 'AIRLIFT COMPLETE', b: `Camp evacuated · +${v}★`, t: 2.4 };
  for (let i = 0; i < 10; i++) sparks(c.x + rand(-60, 60), c.y + rand(-60, 60), '#4cdf8a', 3);
  ring.phase = 'out'; ring.out = gameT; ring.q = []; LV.tl = []; P.tx = null;
  if (pointer) { const w = toWorld(pointer.p); pointer.ox = P.x - w.x; pointer.oy = P.y - w.y; }
}

/* ---- the jet: push toward the side you want to defend and it swings round the short way */
function ringMove(dt) {
  if (!ring || ring.phase !== 'on') return false;
  const kx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0), ky = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
  let want = ring.want, spin = RING.ptrSpin;
  if (kx || ky) { want = Math.atan2(ky, kx); spin = RING.keySpin; ring.want = null; }
  else if (Math.hypot(pad.x, pad.y) > .3) { want = Math.atan2(pad.y, pad.x); spin = RING.keySpin; ring.want = null; }
  let da = 0;
  if (ring.dash) { da = Math.sign(ring.dash) * Math.min(Math.abs(ring.dash), 9 * dt); ring.dash = Math.abs(ring.dash) > 9 * dt ? ring.dash - da : 0; if (ring.want != null) ring.want += da; }
  else if (want != null) { const m = spin * ST.speed * dt; da = clamp(angDiff(want, ring.a), -m, m); }
  ring.a = angDiff(ring.a + da, 0);
  ring.r += (RING.r - ring.r) * Math.min(1, dt * 5);
  P.x = RING.x + Math.cos(ring.a) * ring.r; P.y = RING.y + Math.sin(ring.a) * ring.r; P.tx = null;
  P.rot = angDiff(P.rot + angDiff(ring.a + Math.PI / 2, P.rot) * Math.min(1, dt * 14), 0);
  P.vx += (clamp(da / Math.max(dt, 1e-3) * RING.r, -700, 700) - P.vx) * Math.min(1, dt * 12);
  camX += (0 - camX) * Math.min(1, dt * 5);
  return true;
}
function ringPoint(p, prev) {
  if (!ring || ring.phase !== 'on') return false;
  if (prev && !(pointer && pointer.mouse)) { // touch: drag from anywhere, as in the scroller, so your thumb never covers the jet
    if (ring.want == null) { ring.vx = Math.cos(ring.a) * RING.r; ring.vy = Math.sin(ring.a) * RING.r; }
    ring.vx += (p.x - prev.x) * 1.7; ring.vy += (p.y - prev.y) * 1.7;
    const m = Math.hypot(ring.vx, ring.vy); if (m > RING.r) { ring.vx *= RING.r / m; ring.vy *= RING.r / m; }
    if (m > 24) ring.want = Math.atan2(ring.vy, ring.vx);
  } else { // mouse: the jet goes to the side the pointer is on
    const x = p.x - RING.x, y = p.y - RING.y; if (Math.hypot(x, y) > 14) ring.want = Math.atan2(y, x);
  }
  return true;
}
function ringDash() {
  if (!ring || ring.phase !== 'on') return false;
  const dir = P.vx < -40 ? -1 : 1; ring.dash = dir * 1;
  for (let i = 0; i < 5; i++) { const a = ring.a + dir * i / 5; parts.push({ ghost: true, x: RING.x + Math.cos(a) * RING.r, y: RING.y + Math.sin(a) * RING.r, vx: 0, vy: 0, t: .2 + i * .05, max: .45 }); }
  P.inv = Math.max(P.inv, .45); SND.shot();
  return true;
}

/* ---- the Legion. e.ra and e.rd are the drone's bearing and distance from the camp */
function ringSpawn(e, ev) {
  if (!ring || ring.phase !== 'on' || e.boss) return;
  if (ev.a != null) { e.ra = ev.a; e.rd = ringEdge(ev.a) + 45; ringPut(e, e.ra, e.rd); e.x0 = e.x; }
  else { e.ra = Math.atan2(e.y - RING.y, e.x - RING.x); e.rd = Math.hypot(e.x - RING.x, e.y - RING.y); } // split off another drone
  e.rmv = ev.mv || e.type; e.sw = e.ra; e.side = Math.random() < .5 ? -1 : 1;
  if (e.type === 'mini') e.kick = ev.vx / 170;
  e.ally = Math.random() < .55; // who its guns go for: the camp, or you
  if (e.type === 'survivor') { e.flare = 1; e.life = e.life0 = 14; }
  if (!e.neutral) { e.hp *= ring.ease.hp; e.maxHp = e.hp; e.fireRate *= ring.ease.fire; } // your guns only cover one side at a time
}
function ringEnemy(e, dt) {
  if (!ring || e.ra == null) return false;
  if (ring.phase === 'out') {
    if (e.neutral) { e.y += SCROLL * dt; return true; }
    e.inRange = false; e.aiming = e.burst = 0; e.rd += 260 * dt; ringPut(e, e.ra, e.rd); e.rot = angDiff(e.ra - Math.PI / 2, 0); // they break off
    if (e.rd > ringEdge(e.ra) + 60) e.dead = true;
    return true;
  }
  dt *= ring.ease.pace;
  const post = ringPost(e.ra), t = e.t;
  const hold = (d, k = 2) => { e.rd += (d - e.rd) * Math.min(1, dt * k); };
  const leave = () => { e.rd += 170 * dt; if (e.rd > ringEdge(e.ra) + 60) e.dead = true; };
  switch (e.rmv) {
    case 'scout': e.rd -= 105 * dt; break;
    case 'spiral': e.rd -= 66 * dt; e.ra += e.dir * .5 * dt; break;
    case 'mini': e.rd -= 95 * dt; e.ra += (e.kick || 0) * .9 * dt; e.kick *= Math.pow(.3, dt); break;
    case 'diver': if (t < 1.3) hold(post, 3); else e.rd -= Math.min(330, (t - 1.3) * 700) * dt; break;
    case 'fighter': // strafes from its post, then makes a run at the camp
      if (t < 8) { hold(post); e.ra = e.sw + Math.sin(t * 1.2) * .16; } else e.rd -= Math.min(170, (t - 8) * 130) * dt;
      break;
    case 'heli':
      if (t > 12) { leave(); break; }
      hold(post, 1.8);
      if ((e.retT = (e.retT ?? .8) - dt) <= 0) { e.retT = rand(1.4, 2.4); e.sw = e.ra + rand(-.6, .6); }
      e.ra += clamp(angDiff(e.sw, e.ra) * 1.6, -.5, .5) * dt; break;
    case 'gunship': if (e.rd > post) e.rd -= 60 * dt; else if (e.rd > RING.r + 70) e.rd -= 7 * dt; break;
    case 'splitter': e.rd -= 42 * dt; break;
    case 'sniper': if (t > 13) leave(); else { hold(post + 10); if (!(e.aiming > 0 || e.burst > 0)) e.ra += e.side * .06 * dt; } break;
    case 'bomber': if (t > 13) leave(); else { hold(post, 1.5); e.ra += e.dir * .38 * dt; } break;
    case 'tank': if (e.rd > post) e.rd -= 45 * dt; else { e.ra += e.side * .1 * dt; hold(post, 1); } break;
    case 'mine': e.rd -= 48 * dt; break;
    case 'survivor': // rows in as far as the ring, then waits under a flare
      if (e.rd > RING.r) e.rd = Math.max(RING.r, e.rd - 75 * dt);
      else if ((e.life -= dt) <= 0) { e.dead = true; run.lost++; texts.push({ x: e.x, y: e.y - 24, s: 'SURVIVOR LOST', c: '#ff5a4f', t: 1.3, sz: 14 }); chatter('lost', .8); return true; }
      break;
    case 'cache': case 'salvage': if (e.rd > RING.r + 72) e.rd -= 60 * dt; break; // stops in front of your guns
  }
  ringPut(e, e.ra, e.rd);
  if (!e.neutral) e.rot = angDiff(e.ra + Math.PI / 2, 0); // nose toward the camp
  e.inRange = e.rd < ringEdge(e.ra) - 8 && e.rd > RING.r + 20;
  if (!e.neutral && !ring.camp.dead && e.rd < RING_CAMP.r + e.r * .4) {
    e.dead = true; boom(e.x, e.y, e.r); SND.boom(e.r, sndPan(e.x)); shake = Math.max(shake, 4); hurtAlly(ring.camp, RING_CRASH[e.type] || 15);
  } else if (e.rd < 20) e.dead = true;
  return true;
}

/* ---- pickups gather on the ring, in the jet's path, and burn out if you leave them */
function ringPickup(p, dt) {
  if (!ring) return false;
  if (ring.phase === 'in') return false;
  const keep = p.kind === 'part' || p.kind === 'intel';
  if (ring.phase === 'out') { const d = Math.hypot(P.x - p.x, P.y - p.y) || 1; p.vx = (P.x - p.x) / d * 700; p.vy = (P.y - p.y) / d * 700; p.hide = false; return true; }
  const dx = p.x - RING.x, dy = p.y - RING.y, d = Math.hypot(dx, dy) || 1, v = clamp((RING.r - d) * 2.5, -130, 130), k = Math.min(1, dt * 3);
  p.vx += (dx / d * v - p.vx) * k; p.vy += (dy / d * v - p.vy) * k;
  if (!keep) { p.hide = p.t > 9 && Math.floor(gameT * 8) % 2 === 1; if (p.t > 12) p.dead = true; }
  return true;
}

/* ---- drawing */
function ringUnder() {
  if (!ring) return;
  const k = ring.phase === 'in' ? clamp((view.z - 1) / (RING.z - 1), 0, 1) : ring.phase === 'on' ? 1 : clamp(1 - (gameT - ring.out) * 1.5, 0, 1);
  if (k <= 0) return;
  ctx.save(); ctx.translate(RING.x, RING.y); ctx.globalAlpha = k;
  ctx.strokeStyle = 'rgba(6,14,24,.4)'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(0, 0, RING.r, 0, 7); ctx.stroke();
  ctx.save(); ctx.rotate(gameT * .06); ctx.strokeStyle = 'rgba(140,255,210,.85)'; ctx.lineWidth = 3; ctx.setLineDash([14, 14.27]); ctx.beginPath(); ctx.arc(0, 0, RING.r, 0, TAU); ctx.stroke(); ctx.restore();
  if (ring.phase === 'on' && !P.dead) { ctx.strokeStyle = 'rgba(150,255,215,.85)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, RING.r, ring.a - .3, ring.a + .3); ctx.stroke(); }
  if (ring.hit > 0) { ctx.strokeStyle = `rgba(255,90,79,${ring.hit * 2})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, RING_CAMP.r + 14 + (.35 - ring.hit) * 40, 0, 7); ctx.stroke(); }
  ctx.restore();
}
function ringAllies() {
  if (!ring) return true;
  const a = ring.camp; if (a.dead) return true;
  const R = RING_CAMP.r, wet = BIOMES[curSector] === 'isles' || BIOMES[curSector] === 'seas';
  ctx.save(); ctx.translate(a.x, a.y);
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.arc(8, 11, R + 8, 0, 7); ctx.fill();
  ctx.fillStyle = wet ? '#6b6250' : '#5b4a36'; ctx.beginPath(); ctx.arc(0, 0, R + 5, 0, 7); ctx.fill();
  ctx.fillStyle = '#75634a'; ctx.beginPath(); ctx.arc(0, 0, R - 5, 0, 7); ctx.fill();
  for (let i = 0; i < 30; i++) { // sandbag wall
    ctx.save(); ctx.rotate(i / 30 * TAU); ctx.fillStyle = a.flash > 0 ? '#ffd0c0' : i % 2 ? '#a08a66' : '#8d7857'; rr(R - 5, -7, 11, 14, 4); ctx.fill(); ctx.restore();
  }
  for (let i = 0; i < 8; i++) { // tents round a landing pad
    const t = i / 8 * TAU + .39, x = Math.cos(t) * 50, y = Math.sin(t) * 50;
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(x - 9, y - 5, 24, 17);
    ctx.fillStyle = a.flash > 0 ? '#fff' : '#ddd3b6'; ctx.fillRect(x - 12, y - 9, 24, 9);
    ctx.fillStyle = a.flash > 0 ? '#fff' : '#a99d7c'; ctx.fillRect(x - 12, y, 24, 9);
    if (i % 4 === 1) { ctx.fillStyle = '#4cdf8a'; ctx.fillRect(x - 1.5, y - 6, 3, 12); ctx.fillRect(x - 6, y - 1.5, 12, 3); }
  }
  ctx.fillStyle = '#4a4f58'; ctx.beginPath(); ctx.arc(0, 0, 28, 0, 7); ctx.fill();
  ctx.strokeStyle = '#e9d27a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 24, 0, 7); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillRect(-9, -10, 4, 20); ctx.fillRect(5, -10, 4, 20); ctx.fillRect(-6, -2, 12, 4);
  ctx.restore();
  // the airlift: settles on the pad for the last seconds, then climbs away with the camp aboard
  const inb = ring.boss && ring.phase === 'on' ? 0 : ring.phase === 'on' ? clamp(1 - ring.hold / 6, 0, 1) : ring.phase === 'out' ? 1 : 0;
  if (inb > 0) {
    const up = ring.phase === 'out' ? (gameT - ring.out) : 0, h = (1 - inb) * 1.1 + up * .5, y = a.y - (1 - inb) * 190 - up * up * 150;
    ctx.save(); ctx.globalAlpha = Math.min(1, inb * 2.5); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(a.x + 8 + h * 40, y + 12 + h * 60, 15, 34, 0, 0, 7); ctx.fill();
    ctx.translate(a.x, y); ctx.scale(1 + h * .4, 1 + h * .4);
    ctx.fillStyle = '#3f6b57'; rr(-12, -36, 24, 72, 10); ctx.fill(); ctx.fillStyle = '#5b9379'; rr(-8, -33, 11, 64, 6); ctx.fill();
    ctx.fillStyle = '#bfe9ff'; rr(-8, -33, 16, 9, 4); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(-3, -9, 6, 18); ctx.fillRect(-9, -3, 18, 6);
    for (const ry of [-26, 26]) { ctx.fillStyle = 'rgba(220,235,240,.16)'; ctx.beginPath(); ctx.arc(0, ry, 30, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(20,26,30,.6)'; ctx.lineWidth = 3; ctx.beginPath(); for (const k of [0, Math.PI / 2]) { const t = gameT * 27 + k + ry; ctx.moveTo(Math.cos(t) * 30, ry + Math.sin(t) * 30); ctx.lineTo(-Math.cos(t) * 30, ry - Math.sin(t) * 30); } ctx.stroke(); }
    ctx.restore();
  }
  return true;
}
// where the next wave is coming from: red for the Legion, green for survivors, gold for crates
function ringOver() {
  if (!ring || ring.phase !== 'on') return;
  const seen = [];
  for (const w of ring.q) {
    const a = w.ev.a, good = w.ev.type === 'survivor' ? '#4cdf8a' : w.ev.type === 'cache' || w.ev.type === 'salvage' ? '#ffcc33' : null;
    if (seen.some(o => o.good === good && Math.abs(angDiff(o.a, a)) < .1)) continue;
    seen.push({ a, good });
    const top = RING.y - 138, bot = H - 185 - RING.y, d = Math.min((W / 2 - 24) / Math.max(1e-3, Math.abs(Math.cos(a))), (Math.sin(a) < 0 ? top : bot) / Math.max(1e-3, Math.abs(Math.sin(a))));
    const pulse = .5 + .5 * Math.sin(gameT * 16), s = 1 + pulse * .18;
    ctx.save(); ctx.translate(RING.x + Math.cos(a) * d, RING.y + Math.sin(a) * d); ctx.rotate(a + Math.PI); ctx.scale(s, s);
    ctx.globalAlpha = .55 + .45 * pulse; ctx.lineJoin = 'round';
    for (const off of [0, -11]) { ctx.beginPath(); ctx.moveTo(off - 5, -13); ctx.lineTo(off + 9, 0); ctx.lineTo(off - 5, 13); ctx.strokeStyle = 'rgba(20,4,6,.75)'; ctx.lineWidth = 9; ctx.stroke(); ctx.strokeStyle = good || '#ff5a4f'; ctx.lineWidth = 4.5; ctx.stroke(); }
    ctx.restore();
  }
}
function ringHud() {
  if (!ring || ring.camp.dead || (ring.phase === 'out' && gameT - ring.out > 3)) return true;
  objectivePlate(ring.phase === 'in' ? 'CAMP AHEAD' : ring.boss && ring.phase === 'on' ? 'HOLD THE CAMP' : ring.phase === 'on' ? `AIRLIFT IN ${Math.max(0, Math.ceil(ring.hold))}s` : 'CAMP SAFE', ring.camp.hp / ring.camp.max, MODES.defend.c);
  return true;
}

PLAY.defend = {
  gen: ringGen,
  start: ringStart,
  // nothing spawns directly: each arrival is held back for a moment while its marker shows
  pre() {
    if (!ring) return;
    while (LV.tl.length && LV.tl[0].t <= levelT) ring.q.push({ ev: LV.tl.shift(), warn: ring.ease.warn });
  },
  update: ringUpdate, move: ringMove, point: ringPoint, dash: ringDash, spawn: ringSpawn, enemy: ringEnemy, pickup: ringPickup,
  hold: () => !!ring && ring.phase !== 'out',
  gone: e => ring && e.ra != null ? false : undefined,
  allies(dt) { // the camp's movement is in ringUpdate; here it only cools its hit flash and is dropped once it's off screen
    for (const a of allies) if (a.flash > 0) a.flash -= dt;
    if (!ring) { allies = []; SCROLL += (70 - SCROLL) * Math.min(1, dt * 1.2); if (Math.abs(SCROLL - 70) < .05) SCROLL = 70; }
    return true;
  },
  under: ringUnder, drawAllies: ringAllies, over: ringOver, hud: ringHud,
};
