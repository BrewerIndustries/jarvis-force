/* Jarvis Force: Night Raid, the stealth play style.
 *
 * The guns stay quiet until you fire. You set the pace (fly up the screen to advance, hang back to hold
 * position), slip between searchlights and patrols, and shoot the marked targets. Anything that sees you for
 * long enough starts to radio in; shoot it before it finishes, or the alarm goes up and it's a loud fight until
 * you lose them. The raid ends with its own boss (bosses.js), which starts out damaged if you never raised the alarm.
 *
 * Loaded after game.js, which calls the PLAY.night hooks at the bottom of this file.
 */

Object.assign(ET, {
  lamp: { hp: 40, r: 17, stars: 5, mv: 'post', ground: 1, nocount: 1 },
  mark: { hp: 260, r: 34, stars: 0, mv: 'post', ground: 1 },
});
Object.assign(CHATTER, {
  spotted: [['J', 'We have been seen. Subtlety is over. Guns free.'], ['M', 'So much for quiet! Give \'em both barrels!'], ['W', 'Alarm\'s up on every channel. Break away and get out of the light.'], ['P', 'They saw you! GO GO GO!']],
  hidden: [['J', 'They have lost us. Quietly, now.'], ['W', 'Channels are settling down. They think you left.']],
  mark: [['J', 'Mark destroyed. That will have carried. Keep moving.'], ['M', 'There goes a year of their paperwork.'], ['W', 'One of their stations just dropped off the net.']],
  ghost: [['J', 'In and out. They will be blaming each other for weeks.'], ['W', 'Not one word on the Legion net. They never knew.'], ['P', 'You were like a NINJA!']],
});

const NIGHT = {
  range: 400,                  // how far the quiet guns reach
  shotNoise: 150, markNoise: 230, killNoise: 120,
  holdY: H * .76, runY: H * .4, pace: 135, // ship height that stops the world, height that runs it flat out, and that speed
  button: { x: W - 62, y: H - 240, r: 30 },
};
let N = null; // state of the current raid

const nightLoud = () => !N || N.alarm > 0 || (N.boss && nwtLoud()) || run.endT > 0;
const isWatcher = e => e.nv === 'lamp' || e.nv === 'patrol';
const nightTurn = (a, b, step) => { const d = ((b - a + Math.PI * 3) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + clamp(d, -step, step); };

/* ---------------------------- the route ---------------------------- */
// A raid is laid out by distance flown, not by time, because you choose the pace.
function nightRoute(lv, R) {
  const g = lv.s >= 5 ? 3 : Math.max(0, lv.s - 1), marks = g >= 2 ? 5 : 4, SEC = 600, route = [];
  const pay = lv.tl.reduce((a, e) => a + (ET[e.type] && !ET[e.type].neutral ? ET[e.type].stars : 0), 0) * (1 + lv.L * .15) * TIERS[lv.tier].stars;
  const lamp = (d, side, ph, o = {}) => route.push({ d, type: 'lamp', x: side < 0 ? XL + 34 : XR - 34, a0: side < 0 ? .85 : Math.PI - .85, am: .62, w: .8 + g * .08, ph, ...o });
  const sweep = (d, dir, o = {}) => route.push({ d, type: 'scout', path: 'sweep', x: W / 2, A: 205, sp: 85 + g * 9, ph: dir > 0 ? 0 : 1, ...o });
  const obstacle = [
    d => { lamp(d, -1, 0); lamp(d + 60, 1, 0); },
    d => { sweep(d, 1); if (g) sweep(d + 210, -1); },
    d => { for (const [x, ph] of [[120, 0], [420, 1]]) route.push({ d: d + 140, type: 'fighter', path: 'column', x, A: 130, sp: 80 + g * 8, ph }); },
    d => { lamp(d, R() < .5 ? -1 : 1, R() * 6); sweep(d + 190, 1); },
  ];
  let d = 420, last = -1;
  for (let k = 0; k < marks; k++) {
    let o = k === 0 ? 0 : Math.floor(R() * obstacle.length); if (o === last) o = (o + 1) % obstacle.length;
    last = o; obstacle[o](d); d += SEC;
    const side = R() < .5 ? -1 : 1, x = W / 2 + side * (70 + R() * 90);
    route.push({ d, type: 'mark', x, look: (lv.L + k) % 3, stars: Math.round(pay / marks) });
    lamp(d - 40, -side, R() * 6);
    if (k > 0 || g) route.push({ d, type: g >= 2 && k % 2 ? 'gunship' : 'fighter', path: 'orbit', x, A: 125, sp: 95 + g * 8, ph: R() * 6 });
    if (R() < TIERS[lv.tier].extra) sweep(d - 260, R() < .5 ? 1 : -1);
    d += SEC;
  }
  // survivors, caches and salvage keep their place along the way
  for (const e of lv.tl) if (ET[e.type] && ET[e.type].neutral) route.push({ ...e, d: 200 + clamp(e.t / lv.len, 0, 1) * (d - 500) });
  route.sort((a, b) => a.d - b.d);
  Object.assign(lv, { route, marks, need: Math.ceil(marks * .7), end: d + 560, pay, tl: [], len: (d + 560) / 62 });
}

function nightSpawn(ev) {
  if (ET[ev.type].neutral) { spawn({ ...ev, y: -50 }); return; }
  if (ev.type === 'mark') { const e = spawn({ type: 'mark', x: ev.x, y: -60 }); e.nv = 'mark'; e.look = ev.look; e.stars = ev.stars; return; }
  const e = spawn({ type: ev.type, x: ev.x, y: -50, counted: false });
  Object.assign(e, { sus: 0, call: 0, look: 0, A: ev.A, sp: ev.sp, ph: ev.ph });
  if (ev.type === 'lamp') { Object.assign(e, { nv: 'lamp', a0: ev.a0, am: ev.am, w: ev.w, ang: ev.a0, R: 350, half: .17 }); return; }
  Object.assign(e, { nv: 'patrol', path: ev.path, cx: ev.x, cy: ev.path === 'sweep' ? -50 : -50 - ev.A, pt: ev.ph * (ev.path === 'orbit' ? 1 : 2 * ev.A / ev.sp), R: 215, half: .4, fr0: e.fireRate, fireRate: 0, stars: e.stars * 3 });
  if (N.alarm > 0) nightRouse(e);
}

/* ---------------------------- watchers ---------------------------- */
function nightSees(e) {
  if (P.dead || P.cloak > 0 || N.blackout > 0 || e.y < -30) return 0;
  const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy);
  if (e.nv === 'patrol' && d < 48) return 1;
  if (d > e.R) return 0;
  return Math.abs(nightTurn(e.ang, Math.atan2(dy, dx), 9) - e.ang) < e.half ? 1 - .6 * d / e.R : 0;
}
// a sound at x,y: watchers in earshot turn to look. Noise alone never raises the alarm.
function nightNoise(x, y, r, sus) {
  if (nightLoud()) return;
  if (N.boss) nwtHear(x, y);
  parts.push({ ring: true, flat: false, x, y, r: r * .55, t: .3, c: 'rgba(160,200,255,.5)', spd: r * 1.5, lw: 1.5 });
  for (const e of enemies) if (isWatcher(e) && !e.dead && !e.call && e.y > -30 && Math.hypot(e.x - x, e.y - y) < r) {
    e.sus = Math.min(.85, Math.max(e.sus, 0) + sus); e.look = 1.8; e.nx = x; e.ny = y;
  }
}
function nightPatrolMove(e, dt) {
  e.cy += SCROLL * dt;
  if (e.look > 0 || e.call) { e.y += SCROLL * dt; e.back = 1; return; }
  e.pt += dt;
  let x, y, a;
  if (e.path === 'orbit') { const w = e.sp / e.A, t = e.pt * w; x = e.cx + Math.cos(t) * e.A; y = e.cy + e.A + Math.sin(t) * e.A * .8; a = Math.atan2(Math.cos(t) * .8, -Math.sin(t)); }
  else { // there and back, turning at each end; a sweep always turns through "down", towards you
    const T = 2 * e.A / e.sp, u = (e.pt / T) % 2, k = u < 1 ? u : 2 - u;
    if (e.path === 'sweep') { x = e.cx - e.A + 2 * e.A * k; y = e.cy; a = u < 1 ? 0 : Math.PI; } else { x = e.cx; y = e.cy + 2 * e.A * k; a = u < 1 ? Math.PI / 2 : -Math.PI / 2; }
  }
  if (e.back) { // rejoin the route after stopping to look
    const dx = x - e.x, dy = y - e.y, d = Math.hypot(dx, dy), m = (e.sp * 1.6 + 60) * dt;
    if (d > m) { e.x += dx / d * m; e.y += dy / d * m + SCROLL * dt; } else e.back = 0;
  }
  if (!e.back) { e.x = x; e.y = y; }
  if (e.path === 'sweep') { const h = clamp(Math.abs(((e.ang % 6.2832) + 6.2832) % 6.2832), 0, Math.PI); e.ang = clamp(h + Math.sign(a - h) * Math.min(Math.abs(a - h), 2.6 * dt), 0, Math.PI); }
  else e.ang = nightTurn(e.ang, a, 3 * dt);
}
function nightWatch(e, dt) {
  const tier = LV.tier || 0, k = nightSees(e);
  if (N.alarm > 0) { // lamps hunt for you while the alarm is up
    if (e.nv === 'lamp') { e.ang = nightTurn(e.ang, Math.atan2(P.y - e.y, P.x - e.x), .8 * dt); if (k) N.lit = .2; }
    return;
  }
  if (N.blackout > 0) return;
  if (e.call > 0) {
    e.ang = nightTurn(e.ang, Math.atan2(P.y - e.y, P.x - e.x), 5 * dt);
    if (P.dead || N.boss || run.endT > 0) return;
    e.call -= dt;
    if (e.call <= 0) nightAlarm();
    return;
  }
  if (e.look > 0) { e.look -= dt; e.ang = nightTurn(e.ang, Math.atan2(e.ny - e.y, e.nx - e.x), 2.2 * dt); }
  else if (e.nv === 'lamp') { e.pt = (e.pt || 0) + dt; e.ang = nightTurn(e.ang, e.a0 + e.am * Math.sin(e.pt * e.w + e.ph), 1.6 * dt); }
  if (k && !nightLoud()) {
    if (e.sus < .05) SND.aim();
    e.sus += dt * k * 1.75 * [.75, 1, 1.25][save.diff] * (1 + tier * .12);
    if (e.sus > .45) { e.look = Math.max(e.look, .7); e.nx = P.x; e.ny = P.y; }
    if (e.sus >= 1) { e.sus = 1; e.call = e.call0 = [1.8, 1.5, 1.25][save.diff] - tier * .1; SND.spotted(sndPan(e.x)); buzz(40, .5); }
  } else e.sus = Math.max(0, e.sus - dt * .4);
}

/* ---------------------------- the alarm ---------------------------- */
function nightRouse(e) { // a patrol joins the fight as an ordinary drone
  Object.assign(e, { nv: null, hunter: 1, mv: 'hover', t: 0, x0: e.x, ty: clamp(e.y, 110, 380), vy: 0, fireRate: (e.fr0 || 0) * .5, fire: .6 + Math.random(), ang: Math.PI / 2 });
}
function nightAlarm() {
  if (nightLoud()) return;
  const tier = LV.tier || 0;
  N.alarms++; N.alarm = N.alarm0 = 16 + Math.min(3, N.alarms - 1) * 2; N.blackout = 0; flash = .25; shake = 6;
  ST.speed = N.speed; SND.warn(); SND.duck(false); buzz(120, .9); chatter('spotted', 1, true);
  banner = { a: 'ALARM', b: 'Guns free. Stay out of the light to lose them', t: 2.2, warn: true };
  for (const e of enemies) { if (e.nv === 'patrol') nightRouse(e); else if (e.nv === 'lamp') { e.call = 0; e.sus = 0; e.look = 0; } }
  const pool = ['fighters', 'helis', 'fighters', 'vee']; if (LV.s >= 2) pool.push('divers', 'snipers'); if (LV.s >= 3) pool.push('gunship', 'splitters');
  N.hunt = [];
  const waves = 7 + Math.min(3, N.alarms - 1) + Math.floor(LV.s / 2) + tier;
  for (let i = 0; i < waves; i++) addWave(N.hunt, pool[Math.floor(Math.random() * pool.length)], .5 + i * (N.alarm0 - 4) / waves, Math.random, LV.s);
  widen(N.hunt); N.hunt.sort((a, b) => a.t - b.t); N.huntT = 0;
}
function nightLost() { // they've lost you: hunters peel off and it goes quiet again
  N.alarm = 0; N.hunt = []; pb = []; eb = []; P.lasOn = 0;
  for (const e of enemies) if (e.hunter) e.flee = 1;
  ST.speed = N.speed * .62; SND.duck(true); chatter('hidden', 1, true);
  banner = { a: 'YOU LOST THEM', b: 'Guns quiet again', t: 1.8 };
}

/* ---------------------------- each frame ---------------------------- */
function nightTick(dt) {
  if (!N) return;
  for (const o of terrain) if (o.beh === 'tall' || o.beh === 'dest') { o.beh = 'low'; o.h = Math.min(o.h, 46); } // no unlit towers to clip in the dark
  if (N.blackout > 0) N.blackout -= dt;
  if (N.boss) { SCROLL += (45 - SCROLL) * Math.min(1, dt * 2); if (N.sb.dead && !N.sbDone) { N.sbDone = 1; N.ghost = !N.alarms; sbDown('night'); if (N.ghost) banner = { a: 'CLEAN GETAWAY', b: 'No alarm was ever raised', t: 2.8 }; } return; }
  if (run.failT > 0) return;
  if (run.endT > 0) { SCROLL += (190 - SCROLL) * Math.min(1, dt * 2); return; }
  // you set the pace
  const want = P.dead ? 0 : NIGHT.pace * clamp((NIGHT.holdY - P.y) / (NIGHT.holdY - NIGHT.runY), 0, 1);
  SCROLL += (want - SCROLL) * Math.min(1, dt * 4); if (SCROLL < .5) SCROLL = 0;
  N.idle = SCROLL < 5 ? N.idle + dt : 0;
  N.dist += SCROLL * dt;
  while (N.route.length && N.route[0].d <= N.dist) nightSpawn(N.route.shift());
  if (N.alarm > 0) {
    N.huntT += dt;
    while (N.hunt.length && N.hunt[0].t <= N.huntT) { const e = spawn({ ...N.hunt.shift(), counted: false }); e.hunter = 1; e.fireRate *= .5; e.fire *= .5; e.stars = Math.ceil(e.stars * .4); } // they came looking for a fight
    if (N.lit > 0) N.lit -= dt;
    N.alarm -= dt * (N.lit > 0 ? .3 : 1);
    if (N.alarm <= 0) nightLost();
    return;
  }
  if (N.dist < LV.end || run.kills < LV.need) return;
  enemies = enemies.filter(e => !e.nv);
  nightBoss(); // bosses.js
}
function nightUnit(e, dt) {
  if (e.flee) { e.y -= 300 * dt; if (e.y < -70) e.dead = true; return true; }
  if (!e.nv) return false;
  if (e.nv === 'patrol') nightPatrolMove(e, dt); else e.y += SCROLL * dt;
  if (isWatcher(e)) nightWatch(e, dt);
  if (e.nv === 'patrol' && !P.dead && (e.x - P.x) ** 2 + (e.y - P.y) ** 2 < (e.r * .75 + P.r) ** 2) { e.sus = 1; if (!e.call && !nightLoud()) e.call = e.call0 = .8; } // game.js does the damage; it certainly noticed
  if (e.y > (e.nv === 'mark' ? H - 20 : H + 60)) { // a mark this low can't be got under any more
    e.dead = true;
    if (e.nv === 'mark') {
      N.missed++; texts.push({ x: camX + W / 2, y: H - 150, s: 'MARK MISSED', c: '#ff5a4f', t: 1.4, sz: 16 });
      if (LV.marks - N.missed < LV.need) failObjective('Too many marks were left standing.');
    }
  }
  return true;
}
const nightTrigger = () => keys.KeyF || keys.KeyJ || N.mouse || N.touch != null || pad.prev[1] || pad.prev[7];
function nightGuns(dt) {
  if (!N || nightLoud()) return false;
  P.fireT -= dt;
  if (nightTrigger() && P.fireT <= 0 && run.failT <= 0) {
    P.fireT = .15;
    for (const s of [-1, 1]) { addPB(P.x + s * 6, P.y - 24, 0, -950, ST.dmg, 5, 'w'); pb[pb.length - 1].life = NIGHT.range / 950; }
    SND.hush(); N.noisy = .25;
    if ((N.shotT -= .15) <= 0) { N.shotT = .45; nightNoise(P.x, P.y, NIGHT.shotNoise, .3); }
  }
  if (N.noisy > 0) N.noisy -= dt;
  return true;
}
function nightHit(e, d) { // quiet rounds count in shots, so stealth plays the same on any loadout
  if (!N || !e.nv) return d;
  const loud = nightLoud();
  if (e.nv === 'mark') return Math.max(d, e.maxHp / (loud ? 50 : 22));
  if (loud) return Math.max(d, e.maxHp / 10);
  if (!e.call && e.sus < .85) { e.sus = .85; e.look = 1.5; e.nx = P.x; e.ny = P.y; }
  return Math.max(d, e.maxHp / (e.type === 'gunship' ? 8 : 4));
}
function nightKill(e) {
  if (!N || !e.nv) return;
  if (e.nv === 'mark') {
    for (let i = 0; i < 4; i++) booms2.push({ x: e.x + rand(-34, 34), y: e.y + rand(-26, 26), r: rand(18, 30), t: .1 + i * .12 });
    shake = Math.max(shake, 7); chatter('mark', .6);
    texts.push({ x: e.x, y: e.y - 46, s: 'MARK DESTROYED', c: '#ffcf5a', t: 1.4, sz: 16 });
    nightNoise(e.x, e.y, NIGHT.markNoise, .6);
  } else {
    if (!nightLoud()) texts.push({ x: e.x, y: e.y - 26, s: e.call > 0 ? 'CALL CUT OFF' : e.nv === 'lamp' ? 'LIGHT OUT' : 'SILENT KILL', c: '#9fb8ff', t: 1, sz: 13 });
    nightNoise(e.x, e.y, NIGHT.killNoise, .4);
  }
}
function nightEmp() { // in the dark, an EMP is a blackout rather than a bomb
  if (!N || nightLoud()) return false;
  N.blackout = 5; flash = .2; SND.emp(); buzz(60, .6);
  for (const e of enemies) if (isWatcher(e)) { e.sus = 0; e.call = 0; e.look = 0; }
  parts.push({ ring: true, x: P.x, y: P.y, r: 10, t: .6, c: '#7ff', spd: 900 });
  texts.push({ x: P.x, y: P.y - 46, s: 'BLACKOUT', c: '#7ff', t: 1.2, sz: 16 });
  return true;
}

/* ---------------------------- drawing ---------------------------- */
function nightDraw(e) {
  if (!e.nv || SHADOW && e.nv !== 'patrol') return false;
  if (e.nv === 'patrol') { // drones are drawn nose-down; turn them to face the way they're flying
    if (e.turned) return false;
    e.turned = 1; ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.ang - Math.PI / 2); ctx.translate(-e.x, -e.y);
    try { drawEnemy(e); } finally { ctx.restore(); e.turned = 0; }
    return true;
  }
  const hit = e.flash > 0;
  ctx.save(); ctx.translate(e.x, e.y);
  if (e.nv === 'lamp') {
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(5, 7, 19, 0, 7); ctx.fill();
    ctx.fillStyle = hit ? '#fff' : '#3a414d'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, 7); ctx.fill();
    ctx.strokeStyle = '#6b7585'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.rotate(e.ang); ctx.fillStyle = hit ? '#fff' : '#1d222b'; ctx.fillRect(-9, -10, 18, 20);
    ctx.fillStyle = N && N.blackout > 0 ? '#4a4d52' : '#fff6d0'; ctx.fillRect(7, -9, 5, 18);
  } else {
    const pr = (x, y, w, h, c) => { ctx.fillStyle = hit ? '#fff' : c; ctx.fillRect(x, y, w, h); };
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(-36, -28, 82, 68);
    pr(-42, -34, 84, 68, '#4b4f58'); pr(-38, -30, 76, 60, '#5d626d');
    if (e.look === 0) { // fuel depot
      for (const [x, y] of [[-19, -13], [19, -13], [-19, 15], [19, 15]]) { ctx.fillStyle = hit ? '#fff' : '#a4522f'; ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.fill(); ctx.strokeStyle = '#d98a55'; ctx.lineWidth = 2; ctx.stroke(); }
    } else if (e.look === 1) { // radar dish
      pr(-28, -20, 56, 40, '#363b45'); ctx.save(); ctx.rotate(gameT * 1.2); ctx.fillStyle = hit ? '#fff' : '#b9c3d1'; ctx.beginPath(); ctx.arc(0, 0, 24, -1.2, 1.2); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#6b7585'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(26, 0); ctx.stroke(); ctx.restore();
    } else { // generator hall
      pr(-32, -22, 28, 44, '#2e333d'); pr(4, -22, 28, 44, '#2e333d');
      const a = .5 + .4 * Math.sin(gameT * 5); for (let i = 0; i < 4; i++) { pr(-28, -17 + i * 10, 20, 4, `rgba(255,170,70,${a})`); pr(8, -17 + i * 10, 20, 4, `rgba(255,170,70,${a})`); }
    }
  }
  ctx.restore();
  return true;
}

let nightCv = null;
function nightCone(g, e) { g.beginPath(); g.moveTo(e.x, e.y); g.arc(e.x, e.y, e.R, e.ang - e.half, e.ang + e.half); g.closePath(); }
function nightDark() { // the dark, with holes where there's light, then everything that must read clearly on top
  if (!N) return;
  if (!nightCv) nightCv = document.createElement('canvas');
  if (nightCv.width !== cv.width || nightCv.height !== cv.height) { nightCv.width = cv.width; nightCv.height = cv.height; }
  const n = nightCv.getContext('2d'), loud = nightLoud(), lights = N.blackout <= 0;
  n.setTransform(K, 0, 0, K, 0, 0); n.globalCompositeOperation = 'source-over'; n.clearRect(0, 0, W, H);
  n.fillStyle = loud ? 'rgba(12,5,16,.66)' : 'rgba(3,7,22,.74)'; n.fillRect(0, 0, W, H);
  n.globalCompositeOperation = 'destination-out'; n.translate(-camX, 0);
  if (lights) nwtHoles(n);
  const hole = (x, y, r, a) => { if (!(r > 0) || !isFinite(x + y)) return; const g = n.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); n.fillStyle = g; n.beginPath(); n.arc(x, y, r, 0, 7); n.fill(); };
  if (!P.dead) {
    hole(P.x, P.y, loud ? 120 : 190, loud ? 1 : .8);
    if (loud) { // headlight on once hiding is pointless
      n.save(); n.translate(P.x, P.y - 30); n.rotate(clamp(P.vx / 2500, -.25, .25));
      const g = n.createLinearGradient(0, 0, 0, -460); g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      n.fillStyle = g; n.beginPath(); n.moveTo(-18, 0); n.lineTo(-150, -460); n.lineTo(150, -460); n.lineTo(18, 0); n.closePath(); n.fill(); n.restore();
    }
  }
  for (const e of enemies) if (!e.dead && e.y > -60) {
    hole(e.x, e.y, e.r * (e.boss ? 3 : e.nv === 'mark' ? 2.6 : 2.4), e.boss ? .8 : .7);
    if (isWatcher(e) && lights) { n.fillStyle = e.nv === 'lamp' ? 'rgba(0,0,0,.6)' : 'rgba(0,0,0,.3)'; nightCone(n, e); n.fill(); }
  }
  for (const p of parts) if ((p.kind === 'fire' || p.kind === 'flash') && p.t > 0) hole(p.x, p.y, p.sz * 1.4, .7);
  for (const p of pickups) if (p.kind !== 'star' || p.v >= 5) hole(p.x, p.y, 30, .6);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(nightCv, 0, 0); ctx.restore();

  if (N.boss) { nwtOver(); return; }
  if (N.alarm > 0) { ctx.fillStyle = `rgba(255,40,30,${.05 + .05 * Math.sin(gameT * 7)})`; ctx.fillRect(XL, 0, WW, H); }
  let seen = 0;
  for (const e of enemies) {
    if (e.dead || !e.nv) continue;
    if (e.nv === 'mark') { // corner brackets
      const s = 48 + Math.sin(gameT * 4) * 3; ctx.strokeStyle = '#ffcf5a'; ctx.lineWidth = 3; ctx.beginPath();
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(e.x + i * s, e.y + j * (s - 14)); ctx.lineTo(e.x + i * s, e.y + j * s); ctx.lineTo(e.x + i * (s - 14), e.y + j * s); }
      ctx.stroke();
      if (e.hp < e.maxHp) { ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(e.x - 34, e.y - 62, 68, 5); ctx.fillStyle = '#ffcf5a'; ctx.fillRect(e.x - 34, e.y - 62, 68 * clamp(e.hp / e.maxHp, 0, 1), 5); }
      continue;
    }
    seen = Math.max(seen, e.call > 0 ? 1 : e.sus);
    if (lights) {
      const c = e.call > 0 || N.alarm > 0 ? '255,70,50' : e.sus > .05 ? `255,${Math.round(215 - e.sus * 130)},80` : e.nv === 'lamp' ? '255,243,196' : '150,195,255';
      const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.R); g.addColorStop(0, `rgba(${c},.42)`); g.addColorStop(1, `rgba(${c},.12)`);
      nightCone(ctx, e); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = `rgba(${c},.45)`; ctx.lineWidth = 1.5; ctx.stroke();
    }
    if (e.call > 0) { // radioing in: the ring is how long you have
      const y = e.y - e.r - 20;
      ctx.fillStyle = 'rgba(20,4,6,.85)'; ctx.beginPath(); ctx.arc(e.x, y, 14, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ff5a4f'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(e.x, y, 14, -Math.PI / 2, -Math.PI / 2 + 6.283 * clamp(e.call / e.call0, 0, 1)); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '900 17px Orbitron, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', e.x, y + 6);
    }
  }
  N.seen = seen;
  if (!loud && !P.dead) {
    if (N.noisy > 0) { ctx.strokeStyle = `rgba(160,200,255,${N.noisy * 1.6})`; ctx.lineWidth = 1.5; ctx.setLineDash([5, 7]); ctx.beginPath(); ctx.arc(P.x, P.y, NIGHT.shotNoise, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    if (seen > .03) { // how close you are to being spotted, round the jet
      ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(P.x, P.y, 44, 0, 7); ctx.stroke();
      ctx.strokeStyle = seen > .75 ? '#ff5a4f' : seen > .4 ? '#ffb347' : '#ffe08a'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(P.x, P.y, 44, -Math.PI / 2, -Math.PI / 2 + 6.283 * seen); ctx.stroke();
    }
  }
}
function nightFireButton() {
  if (!nightLoud()) {
    const b = NIGHT.button, on = nightTrigger();
    ctx.fillStyle = on ? 'rgba(90,120,200,.9)' : 'rgba(20,30,44,.9)'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
    ctx.strokeStyle = MODES.night.c; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '800 11px Orbitron, sans-serif'; ctx.fillText('FIRE', b.x, b.y + 4);
    keyBadge(b.x - 40, b.y - 22, { key: 'F', pad: 'B' }[inputMode]);
  }
}
function nightHud() {
  if (!N) return true;
  if (N.boss) { nwtHud(); nightFireButton(); return true; }
  const alarm = N.alarm > 0, w = 220, x = W / 2 - w / 2, y = 92;
  panel(x, y, w, 32, 7);
  ctx.textAlign = 'center'; ctx.font = '800 11px Orbitron, sans-serif'; ctx.fillStyle = alarm ? '#ff5a4f' : MODES.night.c;
  ctx.fillText(alarm ? (N.lit > 0 ? 'IN THE LIGHT: GET CLEAR' : `ALARM: LOSE THEM ${Math.ceil(N.alarm)}s`) : `MARKS ${run.kills}/${LV.marks} · ${LV.need} NEEDED`, W / 2, y + 16);
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x + 12, y + 22, w - 24, 4);
  ctx.fillStyle = alarm ? '#ff5a4f' : MODES.night.c; ctx.fillRect(x + 12, y + 22, (w - 24) * clamp(alarm ? N.alarm / N.alarm0 : N.dist / LV.end, 0, 1), 4);
  // the next mark, before it's on screen
  const nx = N.route.find(r => r.type === 'mark');
  if (nx && nx.d - N.dist < 420) {
    const mx = clamp(nx.x - camX, 24, W - 24), b = Math.sin(gameT * 6) * 3;
    ctx.fillStyle = '#ffcf5a'; ctx.beginPath(); ctx.moveTo(mx - 9, 146 + b); ctx.lineTo(mx + 9, 146 + b); ctx.lineTo(mx, 134 + b); ctx.closePath(); ctx.fill();
    ctx.font = '800 10px Orbitron, sans-serif'; ctx.fillText('MARK', mx, 160 + b);
  }
  if (run.endT > 0 || P.dead) return true;
  const calling = !alarm && enemies.some(e => e.call > 0 && !e.dead);
  const how = { key: 'Hold F or the mouse button to fire', pad: 'Hold B or RT to fire', touch: 'Hold FIRE, or a second finger, to shoot' }[inputMode];
  const hint = calling ? 'Shoot it before it radios in!' : alarm ? null : levelT > 3.4 && levelT < 9 || N.idle > 7 ? 'Fly up to advance, hang back to wait' : levelT >= 9 && levelT < 14 ? how : null;
  if (hint) { ctx.font = '700 19px Rajdhani, sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(3,6,16,.8)'; ctx.strokeText(hint, W / 2, 186); ctx.fillStyle = calling ? '#ff8a7a' : '#dbe9f7'; ctx.fillText(hint, W / 2, 186); }
  nightFireButton();
  return true;
}

/* ---------------------------- input ---------------------------- */
function nightTap(p, ev) {
  if (!N || nightLoud()) return false;
  const b = NIGHT.button, onFire = Math.hypot(p.x - b.x, p.y - b.y) < b.r + 8;
  const other = Math.hypot(p.x - (W - 62), p.y - (H - 72)) < 44 || Math.hypot(p.x - (W - 62), p.y - (H - 162)) < 36 || (p.x > W - 60 && p.y < 60);
  if (ev.pointerType === 'mouse') { if (!other) N.mouse = true; return false; }
  if (!onFire && (other || !pointer)) return false;
  N.touch = ev.pointerId; cv.setPointerCapture(ev.pointerId);
  return true;
}
const nightRelease = ev => { if (!N) return; if (ev.pointerType === 'mouse') N.mouse = false; if (N.touch === ev.pointerId) N.touch = null; };
addEventListener('pointerup', nightRelease); addEventListener('pointercancel', nightRelease);
addEventListener('blur', () => { if (N) { N.mouse = false; N.touch = null; keys.KeyF = keys.KeyJ = false; } });

PLAY.night = {
  gen: nightRoute,
  start() {
    N = { dist: 0, route: LV.route.slice(), alarm: 0, alarm0: 1, alarms: 0, hunt: [], huntT: 0, lit: 0, missed: 0, blackout: 0, boss: 0, ghost: 0, idle: 0, noisy: 0, shotT: 0, seen: 0, mouse: false, touch: null, speed: ST.speed };
    ST.speed *= .62; SCROLL = 0; SND.duck(true);
  },
  pre: nightTick,
  hold: () => !N.boss,
  allies: () => true, // the pace of the world is set in nightTick
  fire: nightGuns,
  enemy: nightUnit,
  hit: nightHit,
  kill: nightKill,
  emp: nightEmp,
  ability(id) { if (id === 'tempest' || id === 'stormcrow' || id === 'sovereign') nightNoise(P.x, P.y, 420, .85); },
  draw: nightDraw,
  dark: nightDark,
  hud: nightHud,
  tap: nightTap,
  medals: MEDALS.map((m, i) => ({ 0: { ic: '🎯', n: 'Hit 70% of marks' }, 1: { ic: '💥', n: 'Hit every mark' }, 6: { ic: '👻', n: 'Never raise the alarm', tier: 2 } })[i] || m),
  award(all) { all[6] = !N.alarms; },
  rank(parts) { parts[3] = ['Stealth', Math.max(0, 15 - 6 * N.alarms), 15]; },
  // stealth should never earn less than noise
  bonus: () => N.alarms ? [] : [['Never spotted', Math.round(LV.pay * (1 + (LV.tier || 0) * .5) * DIFFS[save.diff].stars)]],
};
