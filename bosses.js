'use strict';
/* =====================================================================
   A BOSS FOR EACH LEVEL TYPE
   The classic missions and the six sector bosses keep the scrolling fight in game.js. Defend, Escort,
   Evacuation, Night Raid and the Speed Runs each end with their own boss, fought with that level type's
   own controls:

     Defend      THE ENCIRCLER   circles the camp outside your ring; break its siege cannon before it fires
     Escort      THE JUGGERNAUT  a road train ahead of the trucks; wreck it car by car, from the back
     Evacuation  THE BLOODHOUND  charges across the open map; armoured in front, open behind
     Night Raid  THE NIGHTWATCH  hunts for you with searchlights; hit it from the dark, then move
     Speed Run   THE BLACK COMET a runaway flying ahead of you; put out its engines before your clock runs down

   Each boss is an ordinary entry in `enemies` that brings its own upd(e, dt), paint(e) and soak(e, damage),
   which game.js calls in place of the vanguard's. Loaded last.
   The house rule still holds: every attack is announced and can be avoided without taking a hit.
   ===================================================================== */
const STYLE_BOSS = {
  defend: { name: 'THE ENCIRCLER', tag: '— SIEGE ENGINE —', sub: 'It only needs one clear shot at the camp',
    say: ['Perimeter established. You are inside it.', 'I go round. You go round. The camp does not.'], down: ['J', 'The ring is ours. Get that airlift moving.'] },
  escort: { name: 'THE JUGGERNAUT', tag: '— ROAD TRAIN —', sub: 'Wreck it from the back, one car at a time',
    say: ['This road is Legion freight only. Reversing.', 'You are following too closely. Allow me to correct that.'], down: ['B', 'It\'s off the road! Floor it, everybody, FLOOR IT!'] },
  evac: { name: 'THE BLOODHOUND', tag: '— HUNTER —', sub: 'All armour in front. Get behind it',
    say: ['Scent acquired. Run. It is better when you run.', 'The lift does not leave. I have not finished.'], down: ['J', 'The sky is clear. Lift is away, and everybody is on it.'] },
  night: { name: 'THE NIGHTWATCH', tag: '— SEARCHLIGHT SHIP —', sub: 'It can only shoot what it can see',
    say: ['Something moved. Something always moves.', 'Lights on. Come out, little shadow.'], down: ['W', 'Its lights just went out. All of them. Go home, quietly.'] },
  speed: { name: 'THE BLACK COMET', tag: '— RUNAWAY —', sub: 'Put out its engines before the clock runs down',
    say: ['Nothing catches the Comet.', 'You are fast. I am leaving.'], down: ['P', 'YOU CAUGHT IT! NOBODY CATCHES IT!'] },
};
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
// time between attacks: slower on Cadet and in the first two sectors, quicker on the higher tiers
const sbPace = () => [1.3, 1.08, .94][save.diff] * (LV.s <= 1 && !LV.tier ? 1.28 : LV.s <= 1 ? 1.1 : 1) / Math.sqrt(TM.fire);
const sbText = (x, y, s, c = '#ffd34d', t = 1.2, sz = 15) => texts.push({ x: clamp(x, camX + 120, camX + W - 120), y, s, c, t, sz });
const sbShot = (e, x, y, a, sp) => { shotTag = 'boss'; const b = eShoot(x, y, a, sp); shotTag = null; return b; };
function sbNag(e, s, c = '#9fb4c8') { if (gameT - (e.nagT ?? -9) > 1.7) { e.nagT = gameT; sbText(e.x, e.y + (e.style === 'night' ? 96 : -e.r - 16), s, c, 1, 12); } }

function styleBoss(kind, o) {
  const B = STYLE_BOSS[kind], hp = 620 * (1 + LV.L * .55 + LV.s * .06) * TM.hp * TH.hp * [.85, 1, 1.1][save.diff] * o.hp;
  boss = { type: 'boss', boss: true, style: kind, major: false, x: W / 2, y: -200, x0: 0, hx: 0, hy: 0, t: 0, r: 46, flash: 0, spin: 0, counted: false, ground: false, neutral: false,
    stars: Math.round(130 * (1 + LV.L * .2) * TM.stars), name: B.name, st: 'in', stT: 0, n: 0, dir: Math.random() < .5 ? -1 : 1, fire: 1.5, in: 0, ...o, hp, maxHp: hp };
  enemies.push(boss);
  banner = null; radio.q = []; if (radio.cur) radio.cur.t = radio.cur.dur;
  say(BOSS_VOICE[LV.s], pick(B.say), B.name, { delay: LV.speed ? .4 : CINE_LEN - .6 });
  if (!LV.speed) cine = { t: 0, name: B.name, sub: B.sub, tag: B.tag, major: false };
  SND.warn(); setTimeout(() => SND.bossIntro && SND.bossIntro(false), 650); SND.music('boss', LV.L * 13 + 7, [0, -2, 2, -1, 1, -3][LV.s]);
  return boss;
}
function sbDown(kind) { const d = STYLE_BOSS[kind].down; say(castJoined(d[0]) || d[0] === 'B' ? d[0] : 'J', d[1], null, { now: true }); }
// a destructible piece of a boss. It sits ahead of the boss in the list, so shots on the overlap hit the piece
function sbPart(b, share, o) {
  const hp = b.maxHp * share, q = { type: 'sbpart', x: b.x, y: b.y, x0: 0, hx: 0, hy: 0, t: 0, r: 24, flash: 0, counted: false, ground: false, neutral: false, stars: Math.round(b.stars * .12), fire: 1.5, ...o, hp, maxHp: hp };
  enemies.splice(enemies.indexOf(b), 0, q); (b.parts = b.parts || []).push(q); b.armored = true;
  return q;
}
function sbState(e, st, T) { e.st = st; e.stT = e.stT0 = T; }

/* ---- drawing helpers. Everything is drawn nose down (+y) and turned to face its heading */
const sbC = (e, c, k = 1) => SHADOW ? '#000' : shade(c, e.flash > 0 ? k + .14 : k);
function sbHull(e, pts, c, k = 1) { poly(pts); ctx.fillStyle = SHADOW ? '#000' : sbGrad(e, 60, c, k); ctx.fill(); if (!SHADOW) { ctx.strokeStyle = 'rgba(8,10,16,.75)'; ctx.lineWidth = 2; ctx.stroke(); } }
function sbGrad(e, r, c, k = 1) { const f = e.flash > 0 ? .12 : 0, g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, shade(c, 1.3 * k + f)); g.addColorStop(.45, shade(c, k + f)); g.addColorStop(1, shade(c, .5 * k + f)); return g; }
const sbMirror = pts => pts.concat(pts.slice().reverse().map(([x, y]) => [-x, y]));
function sbCell(x, y, r, hot = .7, c = '#ff4fd8') { // power cell: magenta is the colour of boss fire everywhere in the game
  if (SHADOW) return;
  ctx.fillStyle = '#14161c'; ctx.beginPath(); ctx.arc(x, y, r * 1.35, 0, 7); ctx.fill();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = hot; ctx.drawImage(SPR.sun, x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8); ctx.restore();
  ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(x - r * .25, y - r * .25, r * .4, 0, 7); ctx.fill();
}
function sbFlame(x, y, w, l, a = .8) { if (SHADOW) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a; ctx.drawImage(SPR.fire, x - w / 2, y - l, w, l * 1.25); ctx.restore(); }
function sbHurt(e, spread = .8) { // smoke and fire as the hull fails
  if (SHADOW) return; const k = 1 - e.hp / e.maxHp;
  if (k > .5 && Math.random() < .08) parts.push({ kind: 'smoke', x: e.x + rand(-e.r, e.r) * spread, y: e.y + rand(-e.r, e.r) * spread, vx: rand(-14, 14), vy: rand(-26, -8), t: 1.1, max: 1.1, sz: rand(8, 14), grow: 24, drag: .94 });
  if (k > .75 && Math.random() < .08) parts.push({ kind: 'fire', x: e.x + rand(-e.r, e.r) * spread, y: e.y + rand(-e.r, e.r) * spread, vx: 0, vy: -14, t: .22, max: .22, sz: rand(10, 16), grow: 12 });
}
function sbBar(x, y, w, k, c) { ctx.fillStyle = 'rgba(6,10,18,.75)'; ctx.fillRect(x - w / 2 - 2, y - 2, w + 4, 9); ctx.fillStyle = c; ctx.fillRect(x - w / 2, y, w * clamp(k, 0, 1), 5); }
function sbLabel(x, y, s, c, sz = 12) { ctx.font = `800 ${sz}px Orbitron, sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(4,8,16,.8)'; ctx.strokeText(s, x, y); ctx.fillStyle = c; ctx.fillText(s, x, y); }

/* =====================================================================
   DEFEND: THE ENCIRCLER
   ===================================================================== */
const ENC = { d: 275, need: .085 };
function ringBoss() {
  const c = ring.camp;
  c.hp = Math.max(c.hp, c.max * .6); LV.len = Math.min(LV.len, levelT);
  ring.boss = styleBoss('defend', { hp: 2, r: 44, ra: -Math.PI / 2, rd: 470, upd: encUpd, paint: encPaint, soak: encSoak, broke: 0 });
  ringPut(ring.boss, ring.boss.ra, ring.boss.rd);
}
function encUpd(e, dt) {
  e.spin += dt;
  const c = ring && ring.camp, p = sbPace();
  if (!ring || run.endT > 0) return;
  e.rd += (ENC.d - e.rd) * Math.min(1, dt * 1.6);
  if (e.st === 'in') { if (!cine && e.rd < ENC.d + 12) sbState(e, 'circle', 4); }
  else if (c.dead || P.dead) e.ra += e.dir * .2 * dt;
  else {
    e.stT -= dt;
    switch (e.st) {
      case 'circle': // rounds the camp, firing single aimed shots at you
        e.ra += e.dir * (.36 + LV.s * .02) * dt;
        if ((e.fire -= dt) <= 0) {
          e.fire = 1.5 * p; e.vol = (e.vol || 0) + 1; const a = Math.atan2(P.y - e.y, P.x - e.x), wide = LV.s >= 3 && e.vol % 2 === 0;
          for (const d of wide ? [-.3, 0, .3] : [0]) sbShot(e, e.x, e.y, a + d, 125);
          SND.volley(sndPan(e.x));
        }
        if (e.stT <= 0) { sbState(e, 'siege', [4.4, 3.8, 3.4][save.diff] * (e.hp < e.maxHp * .5 ? .88 : 1)); e.broke = 0; SND.charge(); }
        break;
      case 'siege': // stands still and winds up on the camp: enough damage jams the gun
        if (e.broke >= e.maxHp * ENC.need) {
          sbState(e, 'jam', 2.6); boom(e.x - Math.cos(e.ra) * 34, e.y - Math.sin(e.ra) * 34, 26); SND.boom(30, sndPan(e.x)); shake = 8; stopFor(.05);
          sbText(e.x, e.y - 60, 'CANNON JAMMED', '#4cdf8a', 1.4, 17);
        } else if (e.stT <= 0) {
          sbState(e, 'blast', .55); shake = 14; flash = .25; SND.strike(sndPan(e.x)); hurtAlly(c, c.max * .3);
          if (Math.abs(angDiff(ring.a, e.ra)) < .17) hurtPlayer(16);
        }
        break;
      case 'jam': case 'blast': if (e.stT <= 0) encPods(e); break;
      case 'pods': // hides behind its shield while drones come at the other side of the camp
        e.ra += e.dir * .12 * dt;
        if (e.stT <= 0) { e.dir = Math.random() < .5 ? -1 : 1; sbState(e, 'dash', .9); SND.flyby(); }
        break;
      case 'dash': e.ra += e.dir * 1.8 * Math.sin(Math.PI * clamp(e.stT / .9, 0, 1)) * dt; if (e.stT <= 0) { e.n++; sbState(e, 'circle', 3.4 * p); e.fire = .8; } break;
    }
  }
  e.ra = angDiff(e.ra, 0); ringPut(e, e.ra, e.rd);
}
function encPods(e) {
  sbState(e, 'pods', 4.6); SND.shield();
  const two = e.hp < e.maxHp * .5 && LV.s >= 2, list = two ? [Math.PI * .66, -Math.PI * .66] : [Math.PI], kinds = LV.s >= 3 ? ['scout', 'diver', 'scout', 'diver'] : ['scout', 'scout', 'scout'];
  const n = kinds.length + (LV.tier || 0) - (save.diff === 0 ? 1 : 0);
  for (const off of list) for (let i = 0; i < n; i++) ring.q.push({ ev: { type: kinds[i % kinds.length], a: e.ra + off + (i - (n - 1) / 2) * .16, counted: false }, warn: ring.ease.warn + .2 + Math.abs(i - (n - 1) / 2) * .2 });
}
function encSoak(e, d) {
  if (e.st === 'in') return d * .3;
  if (e.st === 'pods') { sbNag(e, 'SHIELDED · WATCH THE OTHER SIDE', '#7fe3ff'); return d * .1; }
  if (e.st === 'siege') e.broke += d;
  return e.st === 'jam' ? d * 1.5 : d;
}
function encPaint(e) {
  const S = SECTORS[LV.s].enemy, siege = e.st === 'siege', k = siege ? 1 - e.stT / e.stT0 : 0;
  if (!SHADOW && (siege || e.st === 'blast')) { // the line of fire, thickening as the gun winds up
    const x2 = ring ? RING.x : e.x, y2 = ring ? RING.y : e.y; ctx.save(); ctx.lineCap = 'round';
    if (siege) { ctx.strokeStyle = `rgba(255,80,60,${.15 + .35 * k})`; ctx.lineWidth = 4 + k * 22; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(x2, y2); ctx.stroke(); ctx.strokeStyle = 'rgba(255,200,180,.9)'; ctx.lineWidth = 2; ctx.setLineDash([9, 7]); ctx.lineDashOffset = -gameT * 60; ctx.stroke(); }
    else { ctx.globalAlpha = clamp(e.stT / .55, 0, 1); for (const [w, c] of [[44, 'rgba(255,79,216,.45)'], [24, '#ff9de9'], [10, '#fff']]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(x2, y2); ctx.stroke(); } }
    ctx.restore();
  }
  ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.ra + Math.PI / 2);
  for (const s of [-1, 1]) sbFlame(s * 46, -18, 18, 34 + Math.random() * 14, .7);
  // two curved arms that follow the ring, with a thruster pod on each
  for (const s of [-1, 1]) {
    ctx.strokeStyle = sbC(e, '#2f3540'); ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(s * 18, -6); ctx.quadraticCurveTo(s * 44, -8, s * 60, 14); ctx.stroke();
    if (!SHADOW) { ctx.strokeStyle = sbC(e, '#5b6575'); ctx.lineWidth = 5; ctx.stroke(); }
    ctx.save(); ctx.translate(s * 50, -2); sbHull(e, sbMirror([[7, -22], [13, -12], [12, 18], [6, 26]]), S); if (!SHADOW) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(-10, -4, 20, 4); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(-8, -14, 4, 28); } ctx.restore();
  }
  // siege cannon, pointing at the camp
  const kick = e.st === 'blast' ? -14 * clamp(e.stT / .55, 0, 1) : 0, jam = e.st === 'jam';
  ctx.save(); ctx.translate(0, kick); if (jam) ctx.rotate(.22 + Math.sin(gameT * 30) * .02);
  sbHull(e, sbMirror([[12, 10], [10, 46], [15, 48], [15, 60]]), '#3a414e'); if (!SHADOW) for (let i = 0; i < 3; i++) { ctx.fillStyle = siege && k > i / 3 ? '#ff4fd8' : 'rgba(0,0,0,.4)'; ctx.fillRect(-9, 20 + i * 10, 18, 4); }
  if (siege) sbCell(0, 62, 4 + k * 9, .5 + .5 * k);
  ctx.restore();
  sbHull(e, sbMirror([[14, -40], [32, -24], [37, 4], [25, 27], [10, 34]]), '#465062');
  sbHull(e, sbMirror([[9, -31], [23, -18], [27, 3], [17, 20]]), S);
  if (!SHADOW) { ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-21, -16); ctx.lineTo(-9, -28); ctx.lineTo(9, -28); ctx.stroke(); }
  sbCell(0, -4, 10, .55 + .25 * Math.sin(gameT * 5));
  if (!SHADOW && e.st === 'pods') { // shield
    ctx.globalAlpha = .55 + .2 * Math.sin(gameT * 9); ctx.strokeStyle = '#7fe3ff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 64, 0, 7); ctx.stroke(); ctx.globalAlpha = .13; ctx.fillStyle = '#7fe3ff'; ctx.fill();
  }
  ctx.restore();
  if (!SHADOW) {
    sbHurt(e);
    if (siege) { const y = e.y > RING.y + 60 ? e.y + 62 : e.y - 66; const x = clamp(e.x, 15, W - 15); sbLabel(x, y - 6, 'BREAK THE CANNON', k > .6 && Math.floor(gameT * 8) % 2 ? '#ff5a4f' : '#ffd34d', 11); sbBar(x, y, 88, 1 - e.broke / (e.maxHp * ENC.need), '#ffd34d'); }
  }
}

/* =====================================================================
   ESCORT: THE JUGGERNAUT
   ===================================================================== */
const JUG = { gap: 330, car: 88, cam: 130, need: .1 };
function roadBoss() {
  const cars = LV.s === 0 ? ['mines', 'guns'] : LV.s < 4 ? ['mines', 'drones', 'guns'] : ['mines', 'drones', 'guns', 'mines'];
  LV.tl = []; road.raids = []; LV.len = Math.min(LV.len, levelT);
  const b = road.boss = styleBoss('escort', { hp: 1.2, r: 40, ground: true, d: 0, off: 760, back: 0, upd: jugUpd, paint: jugPaint, soak: jugSoak, nohit: true, mineT: 2, broke: 0 });
  cars.forEach((kind, i) => sbPart(b, .3, { kind, i, ground: true, r: 36, nohit: i > 0, upd: jugCar, paint: jugCarPaint, soak: (q, d) => b.st === 'in' ? d * .3 : d, fire: 1 + i * .5 }));
  b.total = () => { let n = b.hp, m = b.maxHp; for (const q of b.parts) { n += q.dead ? 0 : q.hp; m += q.maxHp; } return n / m; }; // the plate shows the whole train
  b.slot = cars.length; jugPlace(b); for (const q of b.parts) jugCar(q, 0);
}
const jugTail = b => b.parts.find(q => !q.dead) || null;
function jugPlace(b) { b.d = road.lead + JUG.gap + b.off + b.slot * JUG.car - b.back; b.x = roadX(b.d); b.y = roadY(b.d); b.rot = Math.atan(roadSlope(b.d)); }
function jugMine(q) {
  if (road.lead + 170 > q.d) return;
  const m = spawn({ type: 'landmine', x: q.x + rand(-13, 13), y: q.y + 36, counted: false }); m.road = true; m.stars = 0; SND.mine && SND.mine();
}
function jugUpd(e, dt) {
  e.spin += dt;
  if (!road || road.done) { e.y += SCROLL * dt; return; }
  const p = sbPace(), tail = jugTail(e);
  // the train closes up as cars are lost, so the next one is always in reach
  const slot = tail ? e.parts.length - tail.i : 0;
  e.slot += clamp(slot - e.slot, -1.1 * dt, 1.1 * dt);
  e.off += (0 - e.off) * Math.min(1, dt * 1.2); if (e.off < 1) e.off = 0;
  if (e.st === 'in') { if (!cine && e.off < 30) sbState(e, 'cars', 0); }
  else if (!tail && e.st === 'cars' && e.slot < .05) { e.nohit = false; e.armored = false; e.exposed = true; sbState(e, 'run', 3); banner = { a: 'ENGINE EXPOSED', b: 'Break it when it tries to ram the trucks', t: 2.2, warn: true }; SND.warn(); flash = .3; }
  else if (!tail && !P.dead && run.endT <= 0) {
    e.stT -= dt;
    if (e.st === 'run') { // drives ahead, dropping mines and firing back
      e.back += (0 - e.back) * Math.min(1, dt * 2);
      if ((e.fire -= dt) <= 0) { e.fire = 1.7 * p; const a = Math.atan2(P.y - e.y, P.x - e.x); for (const i of LV.s >= 3 ? [-2, -1, 1, 2] : [-1, 0, 1]) sbShot(e, e.x, e.y + 20, a + i * .24, 160); SND.volley(sndPan(e.x)); }
      if ((e.mineT -= dt) <= 0) { e.mineT = 3.2 * p; jugMine(e); }
      if (e.stT <= 0) { sbState(e, 'horn', 1.3); e.broke = 0; SND.charge(); }
    } else if (e.st === 'horn' || e.st === 'ram') { // brakes hard into the lead truck: enough damage turns it away
      const lead = allies.find(a => !a.dead), goal = lead ? JUG.gap - (lead.d - road.lead) - 78 : 0;
      if (e.broke >= e.maxHp * JUG.need) { sbState(e, 'stun', 2.2); shake = 9; boom(e.x, e.y + 20, 28); stopFor(.05); sbText(e.x, e.y - 50, 'RAM BROKEN', '#4cdf8a', 1.4, 17); }
      else if (e.st === 'horn') { if (e.stT <= 0) sbState(e, 'ram', 3); }
      else { e.back += (90 + (3 - e.stT) * 90) * dt; if (e.back >= goal) { e.back = goal; if (lead) hurtAlly(lead, lead.max * .5); shake = 14; SND.clang(sndPan(e.x)); sbState(e, 'run', 4.2 * p); } }
    } else if (e.st === 'stun') { e.back += (0 - e.back) * Math.min(1, dt * .8); if (e.stT <= 0) sbState(e, 'run', 3.8 * p); }
  }
  jugPlace(e);
}
function jugCar(q, dt) {
  const b = boss; if (!road || !b || b.dead) { q.dead = true; return; }
  // cars hang behind the engine at fixed spacing
  q.d = b.d - (b.parts.length - q.i) * JUG.car; q.x = roadX(q.d); q.y = roadY(q.d); q.rot = Math.atan(roadSlope(q.d));
  const tail = jugTail(b) === q; q.nohit = !tail;
  if (!tail || b.st === 'in' || P.dead || run.endT > 0) return;
  const p = sbPace(); if ((q.fire -= dt) > 0) return;
  switch (q.kind) {
    case 'mines': q.fire = 2.5 * p; jugMine(q); break;
    case 'guns': { q.fire = 1.5 * p; const a = Math.atan2(P.y - q.y, P.x - q.x); for (const i of [-1, 0, 1]) sbShot(q, q.x, q.y + 14, a + i * .24, 165); SND.volley(sndPan(q.x)); break; }
    case 'drones': q.fire = 3.4 * p; for (const s of [-1, 1]) { const m = spawn({ type: 'diver', x: q.x + s * 40, y: q.y, tgt: 1, counted: false }); m.stars = 1; } SND.launch && SND.launch(); break;
  }
}
function jugSoak(e, d) { if (e.st === 'horn' || e.st === 'ram') e.broke += d; return e.st === 'stun' ? d * 1.4 : d; }
function jugFrame(e, w, h) { // shadow, wheels and chassis shared by the engine and its cars
  ctx.fillStyle = 'rgba(0,0,0,.36)'; rr(-w + 8, -h + 11, w * 2, h * 2, 6); ctx.fill();
  ctx.fillStyle = '#15181e'; for (let y = -h + 6; y < h - 12; y += 19) for (const s of [-1, 1]) { rr(s * (w + 1) - 5, y, 10, 15, 3); ctx.fill(); }
  ctx.fillStyle = sbGrad(e, 45, '#3a4250'); rr(-w, -h, w * 2, h * 2, 6); ctx.fill(); ctx.strokeStyle = 'rgba(8,10,16,.8)'; ctx.lineWidth = 2; ctx.stroke();
}
function jugCarPaint(q) {
  if (SHADOW || q.y < -80) return;
  const b = boss, S = SECTORS[LV.s].enemy; ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot || 0);
  ctx.fillStyle = '#20242c'; ctx.fillRect(-5, -52, 10, 16); // coupling
  jugFrame(q, 31, 39);
  if (q.kind === 'mines') {
    ctx.fillStyle = '#22262f'; rr(-24, -31, 48, 62, 4); ctx.fill();
    for (const [x, y] of [[-12, -19], [12, -19], [-12, 3], [12, 3]]) { ctx.fillStyle = '#4b535f'; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fill(); ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = Math.floor(gameT * 3 + x) % 2 ? '#ff4d3a' : '#7a2418'; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#ffb347'; for (let i = -2; i < 3; i++) { ctx.beginPath(); ctx.moveTo(i * 10 - 4, 31); ctx.lineTo(i * 10 + 1, 31); ctx.lineTo(i * 10 + 5, 22); ctx.lineTo(i * 10, 22); ctx.fill(); }
  } else if (q.kind === 'guns') {
    ctx.fillStyle = sbGrad(q, 40, S); rr(-25, -32, 50, 64, 5); ctx.fill();
    ctx.save(); ctx.rotate(Math.atan2(P.y - q.y, P.x - q.x) - Math.PI / 2 - (q.rot || 0)); ctx.fillStyle = '#20242c'; for (const x of [-11, 0, 11]) ctx.fillRect(x - 3, 8, 6, 30);
    ctx.fillStyle = sbGrad(q, 22, '#5a6474'); ctx.beginPath(); ctx.arc(0, 0, 19, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(8,10,16,.8)'; ctx.stroke(); ctx.restore(); sbCell(0, 0, 6);
  } else {
    ctx.fillStyle = sbGrad(q, 40, S, .8); rr(-25, -32, 50, 64, 5); ctx.fill();
    for (const s of [-1, 1]) { ctx.fillStyle = '#14171d'; rr(s * 13 - 9, -24, 18, 46, 4); ctx.fill(); ctx.fillStyle = `rgba(255,150,70,${.4 + .3 * Math.sin(gameT * 6)})`; ctx.fillRect(s * 13 - 6, -19, 12, 3); ctx.fillStyle = '#ff6a4a'; ctx.beginPath(); ctx.moveTo(s * 13, 16); ctx.lineTo(s * 13 - 6, -4); ctx.lineTo(s * 13 + 6, -4); ctx.fill(); }
  }
  if (q.nohit) { ctx.fillStyle = 'rgba(10,14,22,.4)'; rr(-31, -39, 62, 78, 6); ctx.fill(); }
  ctx.restore();
  if (!q.nohit) { sbHurt(q); sbBar(q.x, q.y + 46, 62, q.hp / q.maxHp, '#ff4fd8'); }
}
function jugPaint(e) {
  if (SHADOW || e.y < -110) return;
  const S = SECTORS[LV.s].enemy, ram = e.st === 'horn' || e.st === 'ram';
  if (ram) { const lead = allies.find(a => !a.dead); if (lead) { ctx.strokeStyle = `rgba(255,70,50,${.35 + .3 * Math.sin(gameT * 18)})`; ctx.lineWidth = 60; ctx.beginPath(); for (let d = e.d - 40; d > lead.d; d -= 16) ctx.lineTo(roadX(d), roadY(d)); ctx.stroke(); } }
  ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.rot || 0);
  jugFrame(e, 36, 50);
  // rear ram plate with hazard teeth
  sbHull(e, [[-44, 40], [44, 40], [38, 58], [19, 50], [0, 62], [-19, 50], [-38, 58]], ram ? '#ff5a4f' : '#6a7382');
  ctx.fillStyle = sbGrad(e, 46, S); rr(-28, -44, 56, 80, 8); ctx.fill(); ctx.strokeStyle = 'rgba(8,10,16,.7)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,.35)'; for (let y = -34; y < -8; y += 8) ctx.fillRect(-20, y, 40, 4);
  ctx.fillStyle = '#bfe9ff'; rr(-20, -44, 40, 7, 3); ctx.fill();
  for (const s of [-1, 1]) { ctx.fillStyle = '#20242c'; ctx.beginPath(); ctx.arc(s * 25, -20, 8, 0, 7); ctx.fill(); ctx.fillStyle = '#ff9a3d'; ctx.beginPath(); ctx.arc(s * 25, -20, 4, 0, 7); ctx.fill(); if (Math.random() < .25) parts.push({ kind: 'smoke', x: e.x + s * 25, y: e.y - 20, vx: rand(-10, 10), vy: rand(-50, -20), t: .9, max: .9, sz: rand(7, 12), grow: 22, drag: .97 }); }
  sbCell(0, 12, 12, e.nohit ? .25 : .7, e.nohit ? '#5a4a58' : '#ff4fd8');
  ctx.restore();
  if (!e.nohit) sbHurt(e);
  if (ram) { const y = e.y + 80; sbLabel(e.x, y - 5, 'STOP THE RAM', '#ffd34d', 11); sbBar(e.x, y, 88, 1 - e.broke / (e.maxHp * JUG.need), '#ffd34d'); }
}
function roadBossDown() { // the convoy surges past the wreck and through the gate
  road.done = true; YB = H; road.len = road.cam + HOME + 620;
  const live = allies.filter(a => !a.dead); for (const a of live) a.safe = true;
  banner = { a: 'CONVOY THROUGH', b: live.length === 3 ? 'All three trucks made the gate' : `${live.length} of 3 trucks made the gate`, t: 2.6 }; SND.rescue(); sbDown('escort');
}

/* =====================================================================
   EVACUATION: THE BLOODHOUND
   ===================================================================== */
const BLD = { turn: 1.05, keep: 215, v: 620, wide: 50 };
function evacBoss() {
  const a = Math.random() * 6.283;
  EV.boss = styleBoss('evac', { hp: 1.15, r: 46, barR: 418, x: P.x + Math.cos(a) * 760, y: P.y + Math.sin(a) * 760, vx: 0, vy: 0, head: a + Math.PI, orb: a, upd: bldUpd, paint: bldPaint, soak: bldSoak, runs: 0 });
  LV.len += 25; // par time for the rank allows for the fight
}
function bldUpd(e, dt) {
  e.spin += dt; if (run.endT > 0) return;
  const p = sbPace(), dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1, to = Math.atan2(dy, dx), half = e.hp < e.maxHp * .5;
  const turn = r => { e.head += clamp(evTurn(to, e.head), -r * dt, r * dt); };
  const go = (vx, vy, k) => { const g = Math.min(1, dt * k); e.vx += (vx - e.vx) * g; e.vy += (vy - e.vy) * g; e.x += e.vx * dt; e.y += e.vy * dt; };
  e.stT -= dt;
  if (P.dead) { go(0, 0, 2); return; }
  switch (e.st) {
    case 'in': turn(3); go(Math.cos(to) * 330, Math.sin(to) * 330, 3); if (d < 330) sbState(e, 'stalk', 3); break;
    case 'stalk': { // circles you with its armour turned your way, slowly enough to be flanked
      turn(BLD.turn + LV.s * .06); e.orb += e.dir * .35 * dt;
      const ax = P.x + Math.cos(e.orb) * BLD.keep - e.x, ay = P.y + Math.sin(e.orb) * BLD.keep - e.y, m = Math.hypot(ax, ay) || 1, sp = Math.min(1, m / 120) * (d > 420 ? 300 : 125);
      go(ax / m * sp, ay / m * sp, 2);
      if (!cine && d < 520 && (e.fire -= dt) <= 0) {
        e.fire = 1.45 * p; const n = LV.s >= 4 ? 5 : LV.s >= 2 ? 4 : 3;
        e.vol = (e.vol || 0) + 1;
        if (LV.s >= 2 && e.vol % 3 === 0) { const m = 10 + LV.s; for (let i = 0; i < m; i++) sbShot(e, e.x, e.y, e.head + (i + .5) / m * 6.283, 120); } // a ring, for anyone sitting comfortably behind it
        else for (let i = 0; i < n; i++) sbShot(e, e.x + Math.cos(e.head) * 40, e.y + Math.sin(e.head) * 40, e.head + (i - (n - 1) / 2) * .3, 150);
        SND.volley(sndPan(e.x));
      }
      const onScreen = e.x > 30 && e.x < W - 30 && e.y > 150 && e.y < H - 60; // never lines up from somewhere you can't see it
      if (e.stT <= 0 && !cine && onScreen) { e.runs = half ? 2 : 1; sbState(e, 'wind', [1.3, 1.1, .95][save.diff]); SND.charge(); }
      break; }
    case 'wind': // lines up, then the lane locks for the last part: step out of it
      go(0, 0, 5); if (e.stT > .6) turn(3.2);
      if (e.stT <= 0) { sbState(e, 'charge', clamp((d + 260) / BLD.v, .75, 1.25)); e.hitT = 0; SND.flyby(); shake = 5; }
      break;
    case 'charge':
      e.vx = Math.cos(e.head) * BLD.v; e.vy = Math.sin(e.head) * BLD.v; e.x += e.vx * dt; e.y += e.vy * dt;
      if (LV.s >= 3 && (e.side = (e.side || 0) - dt) <= 0) { e.side = .3; for (const s of [-1, 1]) sbShot(e, e.x, e.y, e.head + s * Math.PI / 2, 95); }
      if (e.stT <= 0) { if (--e.runs > 0) { sbState(e, 'wind', 1.15); SND.charge(); } else { sbState(e, 'spent', [3.4, 2.9, 2.5][save.diff]); sbText(e.x, e.y - 66, 'OVERHEATED', '#4cdf8a', 1.4, 17); } }
      break;
    case 'spent': go(0, 0, 3); if (Math.random() < dt * 24) parts.push({ kind: 'smoke', x: e.x - Math.cos(e.head) * 30, y: e.y - Math.sin(e.head) * 30, vx: rand(-20, 20), vy: rand(-50, -20), t: .8, max: .8, sz: rand(8, 13), grow: 26, drag: .96 });
      if (e.stT <= 0) { e.orb = Math.atan2(-dy, -dx); e.dir = -e.dir; sbState(e, 'stalk', 3.6 * p); e.fire = .9; }
      break;
  }
  // it can't leave the map
  const mx = clamp(e.x + EV.cx, 60, MAP_W - 60) - EV.cx, my = clamp(e.y + EV.cy, 60, MAP_H - 60) - EV.cy;
  if ((mx !== e.x || my !== e.y) && e.st === 'charge') e.stT = Math.min(e.stT, .05);
  e.x = mx; e.y = my;
  if ((dx * dx + dy * dy) < (e.r * .7 + P.r) ** 2) hurtPlayer(e.st === 'charge' ? 24 : 12);
}
const bldFront = e => Math.abs(evTurn(Math.atan2(P.y - e.y, P.x - e.x), e.head)) < 1.15;
function bldSoak(e, d) {
  if (e.st === 'spent') return d * 1.35;
  if (!bldFront(e)) return d;
  sbNag(e, 'FRONT ARMOUR · GET BEHIND IT'); return d * .25;
}
function bldPaint(e) {
  const S = SECTORS[LV.s].enemy, spent = e.st === 'spent', wind = e.st === 'wind';
  if (!SHADOW && wind) { // the lane it is about to run down
    const lock = e.stT <= .6; ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.head); const g = ctx.createLinearGradient(0, 0, 760, 0); g.addColorStop(0, `rgba(255,70,50,${lock ? .42 : .2})`); g.addColorStop(1, 'rgba(255,70,50,0)');
    ctx.fillStyle = g; ctx.fillRect(0, -BLD.wide * .9, 760, BLD.wide * 1.8);
    ctx.fillStyle = lock ? 'rgba(255,235,225,.9)' : 'rgba(255,150,130,.6)'; for (let i = 0; i < 5; i++) { const x = 90 + ((i * 110 + gameT * 340) % 550); ctx.beginPath(); ctx.moveTo(x, -16); ctx.lineTo(x + 18, 0); ctx.lineTo(x, 16); ctx.lineTo(x + 7, 0); ctx.fill(); }
    ctx.restore();
  }
  ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.head - Math.PI / 2); if (wind) ctx.translate(rand(-1.5, 1.5), 0);
  const burn = e.st === 'charge' ? 95 : wind ? 60 : spent ? 0 : 34; if (burn) for (const s of [-1, 0, 1]) sbFlame(s * 17, -36, 20, burn * (.85 + Math.random() * .3), .85);
  for (const s of [-1, 1]) { // swept wings
    ctx.save(); ctx.scale(s, 1); sbHull(e, [[14, -14], [70, -44], [78, -30], [62, -6], [22, 18]], S); if (!SHADOW) { ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(28, -8); ctx.lineTo(66, -28); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.2)'; poly([[20, 12], [60, -10], [62, -6], [22, 18]]); ctx.fill(); } ctx.restore();
  }
  sbHull(e, sbMirror([[10, -40], [25, -34], [29, -6], [20, 24], [8, 38]]), '#3c4452');
  // engine block at the back: this is where it is soft
  if (!SHADOW) for (const s of [-1, 0, 1]) { ctx.fillStyle = '#12151b'; rr(s * 17 - 7, -42, 14, 20, 3); ctx.fill(); ctx.fillStyle = spent ? `rgba(255,${120 + 60 * Math.sin(gameT * 14)},60,1)` : 'rgba(255,79,216,.85)'; ctx.fillRect(s * 17 - 4, -38, 8, 12); }
  if (spent && !SHADOW) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .5; ctx.drawImage(SPR.sun, -46, -78, 92, 92); ctx.restore(); }
  // ram prow
  sbHull(e, sbMirror([[34, 2], [40, 16], [26, 38], [8, 56]]), e.st === 'charge' || wind ? '#d8503c' : '#7b8698');
  if (!SHADOW) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-36, 16); ctx.lineTo(-23, 36); ctx.lineTo(-6, 53); ctx.stroke(); ctx.fillStyle = '#ffcf5a'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 9, 26); ctx.lineTo(s * 21, 18); ctx.lineTo(s * 19, 27); ctx.fill(); } }
  sbCell(0, -10, 8, spent ? 1 : .5);
  ctx.restore();
  if (!SHADOW) sbHurt(e);
}

/* =====================================================================
   NIGHT RAID: THE NIGHTWATCH
   ===================================================================== */
const NWT = { R: 640, half: .15, shots: 82, hot: [3.4, 3.8, 4.1] };
function nightBoss() {
  N.boss = 1; N.hunt = []; ST.speed = N.speed * .85; SND.duck(false); LV.len += 40; // par time for the rank allows for the fight
  const n = LV.s >= 3 ? 3 : 2;
  N.sb = styleBoss('night', { hp: 1, r: 56, y: -150, upd: nwtUpd, paint: nwtPaint, soak: nwtSoak, hot: 0, sus: 0, mt: 0,
    lamps: Array.from({ length: n }, (_, i) => ({ ox: (i - (n - 1) / 2) * 84, ang: Math.PI / 2, ph: i * 2.3, w: .62 + i * .13, look: 0, wait: 0, tx: 0, ty: 0, on: 0 })) });
  if (!N.alarms) { N.sb.hp *= .8; N.sb.quiet = 1; } // it never heard you coming
}
const nwtLoud = () => N.sb.hot > 0 || N.sb.st === 'in';
const nwtLamp = (e, l) => ({ x: e.x + l.ox, y: e.y + 26 });
function nwtSees(e) {
  if (P.dead || P.cloak > 0 || N.blackout > 0) return false;
  return e.lamps.some(l => { const q = nwtLamp(e, l), d = Math.hypot(P.x - q.x, P.y - q.y); return l.on >= 1 && d < NWT.R && Math.abs(wrapA(Math.atan2(P.y - q.y, P.x - q.x) - l.ang)) < NWT.half; });
}
function nwtHear(x, y) { // a shot: the nearest free light comes round to where you fired from
  const e = N.sb; if (!e || e.dead || e.hot > 0 || e.st === 'in') return;
  let best = null, bd = 1e9; for (const l of e.lamps) { const q = nwtLamp(e, l), d = Math.abs(wrapA(Math.atan2(y - q.y, x - q.x) - l.ang)) + (l.look > 0 ? 2 : 0); if (d < bd) { bd = d; best = l; } }
  if (best.look <= 0) best.wait = [.8, .6, .45][save.diff];
  best.look = 1.7; best.tx = x; best.ty = y;
}
function nwtUpd(e, dt) {
  e.spin += dt; if (run.endT > 0) return;
  if (e.y < 215) e.y += (e.y < 150 ? 105 : 50) * dt;
  if (e.st === 'in') { if (!cine && e.y > 170) { sbState(e, 'hunt', 0); P.lasOn = 0; pb = []; SND.toggle && SND.toggle(); banner = { a: 'STAY DARK', b: 'Fire, then move before the light comes round', t: 2.8 }; } return; }
  e.mt += dt; e.x += (W / 2 + Math.sin(e.mt * .32) * 95 - e.x) * Math.min(1, dt * 2);
  const half = e.hp < e.maxHp * .5, seen = nwtSees(e), dark = N.blackout > 0, p = sbPace();
  for (const l of e.lamps) {
    l.on = dark ? 0 : Math.min(1, l.on + dt * 1.2); const q = nwtLamp(e, l);
    if (dark) continue;
    if (e.hot > 0) l.ang = nightTurn(l.ang, Math.atan2(P.y - q.y, P.x - q.x) + l.ox * .0016, .55 * dt); // tracks you, slowly enough to outrun
    else if (l.look > 0) { l.look -= dt; if (l.wait > 0) l.wait -= dt; else l.ang = nightTurn(l.ang, Math.atan2(l.ty - q.y, l.tx - q.x), (half ? 1.15 : .95) * dt); }
    else l.ang = nightTurn(l.ang, Math.PI / 2 + Math.sin(e.mt * l.w * (half ? 1.25 : 1) + l.ph) * .75, .8 * dt);
  }
  if (P.dead) return;
  if (e.hot > 0) { // it has you: shutters closed, guns open, until you are out of the light long enough
    if (dark) e.hot = 0; else e.hot -= dt * (seen ? .35 : 1);
    if ((e.fire -= dt) <= 0) {
      e.fire = 1.15 * p; e.vol = (e.vol || 0) + 1; const a = Math.atan2(P.y - e.y - 20, P.x - e.x), n = LV.s >= 3 ? 5 : 3;
      if (e.vol % 3 === 0) { const m = 12 + LV.s; for (let i = 0; i < m; i++) sbShot(e, e.x, e.y + 20, i / m * 6.283 + e.vol, 125); }
      else for (let i = 0; i < n; i++) sbShot(e, e.x, e.y + 20, a + (i - (n - 1) / 2) * .21, 170);
      SND.volley(sndPan(e.x));
    }
    if (e.hot <= 0) { e.sus = 0; eb = []; pb = []; P.lasOn = 0; sbText(e.x, e.y + 100, 'IT LOST YOU', '#9fb8ff', 1.5, 17); for (const l of e.lamps) l.look = 0; ST.speed = N.speed * .85; }
    return;
  }
  if (seen) {
    if (e.sus < .05) SND.aim();
    e.sus += dt * [1.15, 1.45, 1.75][save.diff];
    if (e.sus >= 1) { e.sus = 1; e.hot = e.hot0 = NWT.hot[save.diff]; e.fire = .7; ST.speed = N.speed; SND.spotted(sndPan(e.x)); SND.warn(); buzz(60, .7); flash = .15; banner = { a: 'SPOTTED', b: 'Get out of the light', t: 1.5, warn: true }; }
  } else e.sus = Math.max(0, e.sus - dt * .5);
}
function nwtSoak(e, d) { // from the dark, shots are counted rather than weighed, so stealth plays the same on any loadout
  if (e.st === 'in') return 0;
  if (e.hot > 0) { sbNag(e, 'SHUTTERS CLOSED · GET OUT OF THE LIGHT'); return d * .12; }
  return e.maxHp / (NWT.shots * (e.lamps.length > 2 ? .72 : 1)); // a third light leaves fewer chances to shoot
}
function nwtBeam(g, e, l) { const q = nwtLamp(e, l); g.beginPath(); g.moveTo(q.x, q.y); g.arc(q.x, q.y, NWT.R, l.ang - NWT.half, l.ang + NWT.half); g.closePath(); }
function nwtHoles(n) { const e = N.sb; if (!e || e.dead) return; for (const l of e.lamps) if (l.on > 0) { n.fillStyle = `rgba(0,0,0,${.62 * l.on})`; nwtBeam(n, e, l); n.fill(); } }
function nwtOver() { // the lights, drawn over the dark
  const e = N.sb; if (!e || e.dead) return;
  const c = e.hot > 0 ? '255,70,50' : e.sus > .05 ? `255,${Math.round(215 - e.sus * 130)},80` : '255,243,196';
  for (const l of e.lamps) if (l.on > 0) {
    const q = nwtLamp(e, l), g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, NWT.R); g.addColorStop(0, `rgba(${c},${.5 * l.on})`); g.addColorStop(1, `rgba(${c},.08)`);
    nwtBeam(ctx, e, l); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = `rgba(${c},${.4 * l.on})`; ctx.lineWidth = 1.5; ctx.stroke();
    if (l.look > 0 && e.hot <= 0) { const r = 26 + Math.sin(gameT * 9) * 4; ctx.strokeStyle = 'rgba(255,179,71,.85)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(l.tx, l.ty, r, 0, 7); ctx.stroke(); ctx.setLineDash([]); } // where it is about to look
  }
  if (P.dead || run.endT > 0) return;
  const k = e.hot > 0 ? e.hot / e.hot0 : e.sus;
  if (k > .03) { ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(P.x, P.y, 44, 0, 7); ctx.stroke(); ctx.strokeStyle = e.hot > 0 || k > .75 ? '#ff5a4f' : k > .4 ? '#ffb347' : '#ffe08a'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(P.x, P.y, 44, -Math.PI / 2, -Math.PI / 2 + 6.283 * k); ctx.stroke(); }
}
function nwtHud() {
  const e = N.sb; if (!e || e.dead || e.st === 'in' || run.endT > 0 || P.dead) return;
  objectivePlate(e.hot > 0 ? 'SPOTTED: LEAVE THE LIGHT' : e.sus > .05 ? 'IT SEES SOMETHING' : 'HIDDEN: OPEN FIRE', e.hot > 0 ? e.hot / e.hot0 : 1 - e.sus, e.hot > 0 ? '#ff5a4f' : MODES.night.c);
}
function nwtPaint(e) {
  const S = SECTORS[LV.s].enemy, shut = e.hot > 0 || e.st === 'in';
  ctx.save(); ctx.translate(e.x, e.y);
  for (const s of [-1, 1]) { // outriggers with ducted fans
    sbHull(e, [[s * 40, -10], [s * 92, -22], [s * 96, -8], [s * 44, 12]], '#323a48');
    ctx.fillStyle = sbC(e, '#262c37'); ctx.beginPath(); ctx.arc(s * 98, -14, 25, 0, 7); ctx.fill();
    if (!SHADOW) { ctx.strokeStyle = sbC(e, S); ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = 'rgba(200,215,235,.45)'; ctx.lineWidth = 4; ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = gameT * 16 * s + i * 2.094; ctx.moveTo(s * 98, -14); ctx.lineTo(s * 98 + Math.cos(a) * 20, -14 + Math.sin(a) * 20); } ctx.stroke(); }
  }
  sbHull(e, sbMirror([[14, -58], [38, -42], [54, -8], [46, 24], [22, 42]]), '#404a5b'); // envelope
  sbHull(e, sbMirror([[8, -46], [26, -34], [38, -6], [31, 16], [14, 28]]), S, .85);
  if (!SHADOW) { ctx.strokeStyle = 'rgba(8,10,16,.4)'; ctx.lineWidth = 2; ctx.beginPath(); for (const y of [-26, -6, 14]) { ctx.moveTo(-36, y); ctx.quadraticCurveTo(0, y + 8, 36, y); } ctx.stroke(); }
  if (shut && !SHADOW) { ctx.fillStyle = sbGrad(e, 22, '#6b7688'); ctx.beginPath(); ctx.arc(0, -4, 20, 0, 7); ctx.fill(); ctx.strokeStyle = '#1a1e26'; ctx.lineWidth = 2.5; for (let i = 0; i < 6; i++) { const a = i * 1.047; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 20, -4 + Math.sin(a) * 20); ctx.lineTo(Math.cos(a + 1.6) * 6, -4 + Math.sin(a + 1.6) * 6); ctx.stroke(); } }
  else sbCell(0, -4, 15, .7 + .25 * Math.sin(gameT * 4));
  for (const l of e.lamps) { ctx.save(); ctx.translate(l.ox, 26); ctx.rotate(l.ang - Math.PI / 2); sbHull(e, sbMirror([[9, -11], [14, 9]]), '#2b313d'); if (!SHADOW) { ctx.fillStyle = l.on > 0 ? e.hot > 0 ? '#ff8a7a' : '#fff6d0' : '#4a4d52'; rr(-12, 7, 24, 6, 2); ctx.fill(); } ctx.restore(); }
  ctx.restore();
  if (!SHADOW) sbHurt(e);
}

/* =====================================================================
   SPEED RUN: THE BLACK COMET
   ===================================================================== */
const COM = { x: 424, gap: 82, lane: 25, clock: 22, ring: 1.45 };
function speedBoss() {
  sr.lineClock = sr.clock; sr.clock = Math.max(sr.clock, COM.clock); sr.ev = []; sr.rings = sr.rings.filter(r => r.done);
  const th = threat(LV.L, 0, ST).hp;
  const b = sr.boss = styleBoss('speed', { hp: [3, 1.9, 2.2, 2.2, 2.5, 2.9][LV.s] * th, r: 34, x: W + 260, y: 418, y0: 418, mt: 0, upd: comUpd, paint: comPaint, soak: (e, d) => e.st === 'in' ? d * .2 : e.armored ? d * .12 : d, lanes: [], ringT: .4, ringY: 418, wallT: 5, fire: 2.2 });
  b.stars = Math.round(420 * (1 + LV.s * .9));
  for (const i of [-1, 0, 1]) sbPart(b, .24, { i, r: 25, upd: comPod, paint: comPodPaint, soak: (q, d) => b.st === 'in' ? d * .2 : d });
  flash = .3; banner = { a: 'LINE CROSSED', b: `${srTime(sr.time)} banked. Now catch the Black Comet`, t: 2.8, warn: true }; SND.cache();
}
function comZap(e) { // lane shot: costs time and speed, like a crash
  if (P.inv > 0 || sr.boost > 0) return;
  P.inv = 1.2; sr.thr = Math.max(0, sr.thr - .15); sr.clock = Math.max(.1, sr.clock - SR.CRASH_T); shake = 11; stopFor(.05); buzz(80, .9); SND.hurt(sndPan(P.x));
  texts.push({ x: P.x + 40, y: P.y - 40, s: `HIT -${SR.CRASH_T.toFixed(1)}s`, c: '#ff5a4f', t: 1, sz: 18 });
}
function comUpd(e, dt) {
  e.spin += dt;
  if (e.st === 'gone') { e.x += 520 * dt; e.y -= 60 * dt; return; }
  if (run.endT > 0) return;
  e.x += (COM.x - e.x) * Math.min(1, dt * 1.5);
  if (e.st === 'in') { if (e.x < COM.x + 14) sbState(e, 'run', 0); }
  e.mt += dt; e.y = 418 + Math.sin(e.mt * .62) * 150;
  const p = sbPace();
  if (e.st !== 'run') return;
  // guns: a lane lights up, then fires straight back along it
  if ((e.fire -= dt) <= 0) {
    const live = e.parts.filter(q => !q.dead), from = live.length ? live : [e], n = (e.hp < e.maxHp * .5 || LV.s >= 3) && live.length > 1 ? 2 : 1; e.fire = 2.3 * p;
    const near = from.slice().sort((a, b) => Math.abs(a.y - P.y) - Math.abs(b.y - P.y)).slice(0, n);
    for (const q of near) e.lanes.push({ y: q.y, x: q.x - 20, t: [1.15, 1, .85][save.diff], on: 0 }); SND.aim();
  }
  for (const l of e.lanes) {
    if (l.on > 0) { l.on -= dt; if (Math.abs(P.y - l.y) < COM.lane && P.x < l.x) comZap(e); if (l.on <= 0) l.dead = true; }
    else if ((l.t -= dt) <= 0) { l.on = .32; SND.snipe ? SND.snipe(sndPan(l.x)) : SND.volley(0); shake = Math.max(shake, 4); }
  }
  e.lanes = e.lanes.filter(l => !l.dead);
  // it sheds fuel drums, and the rings keep coming: they are what keeps you in the chase
  if ((e.wallT -= dt) <= 0) { e.wallT = 5.2 * p; const y = clamp(P.y, 240, 600); for (let i = 0; i < 4; i++) srSpawn({ wx: sr.d + e.x - 30 + (i % 2) * 18, y: clamp(y + (i - 1.5) * 44, SR.TOP + 10, SR.BOT - 20), type: 'drum', vx: 0 }); }
  if ((e.ringT -= dt) <= 0) { e.ringT = COM.ring; e.ringY = clamp(e.ringY + rand(-170, 170), 230, 610); sr.rings.push({ wx: sr.d + W + 90, y0: e.ringY, y: e.ringY, r: 58, amp: 0, ph: 0, extra: 1 }); }
}
function comPod(q, dt) {
  const b = boss; if (!b || b.dead) { q.dead = true; return; }
  q.x = b.x - 66 + Math.abs(q.i) * 16; q.y = b.y + q.i * COM.gap;
  if (b.armored && b.parts.every(o => o === q ? false : o.dead) && q.hp <= 0) b.armored = false;
}
function speedBossTick() { // called each frame after hits have landed
  const e = sr.boss; if (!e || sr.finished) return;
  if (e.armored && e.parts.every(q => q.dead)) { e.armored = false; e.exposed = true; e.r = 46; banner = { a: 'CORE EXPOSED', b: 'Finish it', t: 1.8, warn: true }; SND.warn(); flash = .3; }
  if (e.dead) { sr.finished = true; sr.caught = true; e.lanes = []; sbDown('speed'); banner = { a: 'CAUGHT IT!', b: 'The Black Comet is scrap', t: 2.8 }; }
}
function speedBossAway() { // out of time: the race still counts, only the prize gets away
  const e = sr.boss; sr.clock = 0; sr.finished = true; run.endT = 2.6; e.lanes = []; e.st = 'gone'; e.nohit = true; for (const q of e.parts) q.nohit = true;
  banner = { a: 'IT GOT AWAY', b: `Your ${srTime(sr.time)} still counts`, t: 2.6 }; SND.flyby();
}
function comPodPaint(q) {
  const S = SECTORS[LV.s].enemy; ctx.save(); ctx.translate(q.x, q.y);
  const l = (70 + Math.random() * 26); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .75; ctx.drawImage(SPR.fire, -22 - l, -15, l + 14, 30); ctx.restore();
  sbHull(q, [[-26, -17], [10, -21], [30, -10], [30, 10], [10, 21], [-26, 17]], '#3b4352'); ctx.fillStyle = sbC(q, S); ctx.fillRect(-8, -19, 9, 38);
  ctx.fillStyle = '#14161c'; ctx.beginPath(); ctx.ellipse(-26, 0, 7, 17, 0, 0, 7); ctx.fill(); sbCell(-26, 0, 6, .9);
  if (q.hp < q.maxHp) sbBar(4, -33, 46, q.hp / q.maxHp, '#ff4fd8');
  ctx.restore(); sbHurt(q);
}
function comPaint(e) {
  const S = SECTORS[LV.s].enemy;
  for (const l of e.lanes) {
    if (l.on > 0) for (const [w, c] of [[COM.lane * 2, 'rgba(255,79,216,.4)'], [24, '#ff9de9'], [9, '#fff']]) { ctx.fillStyle = c; ctx.fillRect(-20, l.y - w / 2, l.x + 20, w); }
    else { ctx.fillStyle = `rgba(255,70,50,${.12 + .1 * Math.sin(gameT * 26)})`; ctx.fillRect(-20, l.y - COM.lane, l.x + 20, COM.lane * 2); ctx.strokeStyle = 'rgba(255,120,100,.9)'; ctx.lineWidth = 2; ctx.setLineDash([12, 9]); ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(-10, l.y); ctx.stroke(); ctx.setLineDash([]); }
  }
  ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(Math.cos(e.mt * .62) * .05);
  ctx.strokeStyle = '#262c37'; ctx.lineWidth = 13; ctx.beginPath(); for (const s of [-1, 1]) { ctx.moveTo(6, s * 14); ctx.lineTo(-46, s * COM.gap); } ctx.stroke(); // struts out to the engines
  sbHull(e, [[-44, -26], [10, -40], [70, -30], [150, -4], [150, 8], [70, 30], [10, 38], [-44, 24]], '#2b313d');
  sbHull(e, [[-30, -20], [12, -32], [66, -24], [120, -3], [10, -4], [-30, -4]], S);
  sbHull(e, [[6, -34], [36, -74], [58, -74], [48, -30]], '#3a4250'); sbHull(e, [[6, 32], [30, 62], [50, 62], [46, 26]], '#3a4250');
  ctx.fillStyle = '#9fe6ff'; poly([[74, -20], [108, -6], [82, -5]]); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(-28, 6, 120, 3);
  sbCell(-34, 0, e.armored ? 8 : 15, e.armored ? .3 : 1, e.armored ? '#6a5064' : '#ff4fd8');
  ctx.restore(); sbHurt(e);
}
function comHud() {
  const e = sr.boss; if (!e || e.dead || e.st === 'gone') return;
  panel(40, 114, W - 80, 27, 8); ctx.font = '700 11px Orbitron, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#f4f9ff'; ctx.fillText(e.name, 50, 127);
  e.parts.forEach((q, i) => { ctx.fillStyle = q.dead ? 'rgba(255,255,255,.15)' : '#ff4fd8'; ctx.beginPath(); ctx.arc(W - 78 + i * 11, 123, 3.5, 0, 7); ctx.fill(); });
  const tot = e.parts.reduce((a, q) => a + Math.max(0, q.hp), Math.max(0, e.hp)), max = e.parts.reduce((a, q) => a + q.maxHp, e.maxHp);
  ctx.fillStyle = 'rgba(16,34,52,.9)'; ctx.fillRect(50, 131, W - 100, 5); ctx.fillStyle = '#ff5a4f'; ctx.fillRect(50, 131, (W - 100) * tot / max, 5);
}
