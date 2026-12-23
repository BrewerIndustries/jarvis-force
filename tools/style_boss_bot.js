// Balance check for the bosses that end each level type (bosses.js). Load in the local preview with the page idle, then e.g.
//   SBOT('defend', 5, 0, { up: .15, diff: 1, react: .6 })  -> seconds, times hit, hull left, what's left of the camp / trucks / clock
// kind: defend (missions 5, 12, 18), escort (1, 8, 17, 22), evac (2, 10, 16, 21), night (4, 9, 14, 20), speed (sector 0-5 in place of L).
// It skips straight to the boss. react = seconds between decisions, spd = how fast it moves (px/s), dodge: false never sidesteps,
// aimErr = how far off it lines up (px), alarm: 1 reaches the Nightwatch after an alarm. god: 1 counts hits without losing hull.
window.SBOT = function (kind, L, tier = 0, o = {}) {
  const bak = JSON.stringify(JF.save), react = o.react ?? .3, spd = o.spd ?? 300, dt = 1 / 60, max = (o.secs || 150) * 60, out = { kind, L, tier };
  for (let s = 0; s < 6; s++) JF.save.seen['s' + s] = 1;
  JF.save.diff = o.diff ?? 1; JF.save.ship = 'ember'; JF.save.up = Object.fromEntries(UPG.map(u => [u.id, Math.round(u.max * (o.up ?? .2))]));
  const clear = () => { for (const k of ['KeyF']) keys[k] = false; pad.x = pad.y = 0; };
  let hits = 0, zaps = 0, by = {}; const real = window.hurtPlayer;
  window.hurtPlayer = d => { if (P.inv > 0 || P.dead || run.endT > 0) return; hits++; const k = boss ? boss.st : '-'; by[k] = (by[k] || 0) + 1; if (o.god) { P.inv = .5; return; } real(d); };
  try {
    if (kind === 'speed') { startSpeed(L); for (let i = 0; i < 70; i++) JF.update(dt); sr.ev = []; sr.rings = []; sr.stars = []; enemies = []; sr.clock = o.clock ?? 12; sr.time = 40; sr.d = LV.dist - P.x - 1; }
    else {
      startLevel(L, tier); state = 'play'; paused = false;
      if (kind === 'defend') { for (let i = 0; i < 3000 && ring.phase !== 'on'; i++) JF.update(dt); LV.tl = []; enemies = []; ring.q = []; ring.hold = 0; ring.camp.hp = ring.camp.max * (o.camp ?? .6); }
      if (kind === 'escort') { road.items = []; road.raids = []; road.marks = []; enemies = []; road.lead = road.goal - 20; road.cam = road.lead + 60; for (const a of allies) a.hp = a.last = a.max * (o.trucks ?? .7); }
      if (kind === 'evac') { for (const q of EV.surv) q.state = 'saved'; run.rescued = LV.survivors; EV.wave = 9; EV.guards = []; enemies = []; }
      if (kind === 'night') { N.route = []; enemies = []; N.dist = LV.end; run.kills = LV.need; N.alarms = o.alarm ? 1 : 0; }
      levelT = Math.max(levelT, 5);
    }
    state = 'play'; let next = 0, v = [0, 0], t0 = null, f = 0, spots = 0, hot = false;
    for (; f < max && !run.done && !(run.failT > 0); f++) {
      if (boss && t0 == null && !cine && boss.st !== 'in') t0 = f;
      if (boss && (boss.dead || boss.st === 'gone')) break;
      if (boss && (next -= dt) <= 0 && !P.dead) {
        next = react; const err = (Math.random() - .5) * 2 * (o.aimErr ?? 12);
        // where to be
        let tx = P.x, ty = P.y;
        if (kind === 'defend') {
          let tgt = boss.ra, near = boss.st === 'siege' || boss.st === 'jam' ? 1e9 : 1e9;
          if (boss.st === 'pods' || boss.st === 'dash') for (const e of enemies) if (!e.dead && !e.boss && !e.neutral && e.rd > RING.r + 8 && e.rd < near) { near = e.rd; tgt = e.ra; }
          let off = 0; if (o.dodge !== false) { let bs = -1e9; for (const c of [0, -.16, .16, -.3, .3]) { const a = tgt + c, x = RING.x + Math.cos(a) * RING.r, y = RING.y + Math.sin(a) * RING.r; let m = 60; for (const b of eb) for (let t = .05; t < .7; t += .06) m = Math.min(m, Math.hypot(b.x + b.vx * t - x, b.y + b.vy * t - y) - 13); if (boss.st === 'siege' && boss.stT < react + .2 && Math.abs(angDiff(a, boss.ra)) < .22) m = -20; const s = Math.min(m, 14) * 4 - Math.abs(c) * 60; if (s > bs) { bs = s; off = c; } } }
          ring.want = tgt + off + err / 180; continue;
        }
        if (kind === 'escort') { const T = enemies.filter(e => e.type === 'landmine' && !e.dead && e.y < P.y - 20).sort((a, b) => b.y - a.y)[0] || enemies.filter(e => e.type === 'diver' && !e.dead && e.y < P.y - 20).sort((a, b) => b.y - a.y)[0] || boss.parts.find(q => !q.dead) || boss; tx = T.x + err; ty = Math.min(H - 60, Math.max(H * .76, T.y + 120)); }
        if (kind === 'evac') {
          const e = boss, d = Math.hypot(P.x - e.x, P.y - e.y) || 1;
          if (e.st === 'wind' || e.st === 'charge') { const s = Math.sign(Math.sin(Math.atan2(P.y - e.y, P.x - e.x) - e.head)) || 1; tx = P.x + Math.cos(e.head + s * Math.PI / 2) * 200; ty = P.y + Math.sin(e.head + s * Math.PI / 2) * 200; }
          else { const a = e.head + Math.PI + (e.st === 'spent' ? 0 : wrapA(Math.atan2(P.y - e.y, P.x - e.x) - e.head - Math.PI) * .45); tx = e.x + Math.cos(a) * 190 + err; ty = e.y + Math.sin(a) * 190 + err; }
        }
        if (kind === 'night') {
          const e = boss; ty = 560; tx = clamp(e.x + err, XL + 30, XR - 30);
          const lit = (x, y, pad) => e.lamps.some(l => { const q = nwtLamp(e, l); return Math.abs(wrapA(Math.atan2(y - q.y, x - q.x) - l.ang)) < NWT.half + pad; });
          let best = 1e9; for (let x = XL + 40; x < XR - 40; x += 24) { const hit = Math.abs(x - e.x) < 46 ? 0 : 60 + Math.abs(x - e.x); const s = hit + Math.abs(x - P.x) * .35 + (lit(x, ty, .1) ? 500 : 0) + e.lamps.reduce((a, l) => a + (l.look > 0 && Math.abs(l.tx - x) < 90 ? 260 : 0), 0); if (s < best) { best = s; tx = x; } }
          if (e.sus > .3) keys.KeyF = false; else keys.KeyF = Math.abs(P.x - e.x) < 58 && !lit(P.x, P.y, .06);
        }
        if (kind === 'speed') { const live = boss.parts.filter(q => !q.dead), T = (live.length ? live : [boss]).slice().sort((a, b) => Math.abs(a.y - P.y) - Math.abs(b.y - P.y))[0], r = sr.rings.find(r => !r.done && r.x > P.x); tx = 130; ty = T.y + err; if (r && r.x - P.x < 330 && o.rings !== false) ty = r.y0 + err; }
        // sidestep
        const sp = kind === 'evac' ? FLY_SP * ST.speed : spd; let bs = -1e9;
        for (let c = 0; c < 17; c++) {
          const a = c / 16 * 6.283, k = c < 16 ? 1 : 0, vx = Math.cos(a) * sp * k, vy = Math.sin(a) * sp * k; let m = 40;
          if (o.dodge !== false) for (let t = .08; t < .9; t += .09) {
            const u = Math.min(t, react * 1.4), x = P.x + vx * u, y = P.y + vy * u;
            for (const b of eb) m = Math.min(m, Math.hypot(b.x + b.vx * t - x, b.y + b.vy * t - y) - 13);
            if (kind === 'speed') { for (const l of boss.lanes) if (l.on > 0 || l.t < t + .2) m = Math.min(m, Math.abs(y - l.y) - 30); for (const e of enemies) if (e.type === 'drum') m = Math.min(m, Math.hypot(e.x - sr.v * t - x, e.y - y) - 38); }
            if (kind === 'evac') m = Math.min(m, Math.hypot(boss.x + boss.vx * t - x, boss.y + boss.vy * t - y) - 52);
          }
          const nx = P.x + vx * Math.max(react, .2), ny = P.y + vy * Math.max(react, .2), s = Math.min(m, 22) * 14 - Math.hypot(nx - tx, ny - ty);
          if (s > bs) { bs = s; v = [vx, vy]; }
        }
        const far = Math.hypot(tx - P.x, ty - P.y); if (far < sp * react && v[0] | v[1]) { const k = Math.max(.15, far / (sp * react)); if (kind !== 'evac') v = [v[0] * k, v[1] * k]; }
      }
      if (kind === 'evac') { const sp = FLY_SP * ST.speed; pad.x = v[0] / sp; pad.y = v[1] / sp; } else if (kind !== 'defend' && boss) { P.tx = null; P.x += v[0] * dt; P.y += v[1] * dt; }
      if (kind === 'night' && boss) { const h = boss.hot > 0; if (h && !hot) spots++; hot = h; }
      if (kind === 'speed' && P.inv === 1.2) zaps++;
      JF.update(dt); if (o.render && f % o.render === 0) render();
    }
    out.won = !!(boss && boss.dead); out.secs = t0 == null ? null : Math.round((f - t0) / 60); out.hits = hits; out.hull = Math.round(Math.max(0, P.hp / ST.maxHp) * 100); out.by = by;
    if (kind === 'defend') out.camp = Math.round(ring.camp.hp / ring.camp.max * 100);
    if (kind === 'escort') out.trucks = allies.map(a => a.dead ? 'X' : Math.round(a.hp / a.max * 100)).join('/');
    if (kind === 'night') out.spotted = spots;
    if (kind === 'speed') { out.clock = +sr.clock.toFixed(1); out.zaps = run.hits || 0; }
    if (!out.won) { out.bossHp = boss ? Math.round(boss.hp / boss.maxHp * 100) : null; out.why = run.objFail || (P.dead ? 'shot down' : kind === 'speed' ? 'got away' : 'time'); }
    if (out.won && o.finish) { clear(); for (let i = 0; i < 600 && !run.done; i++) JF.update(dt); out.done = run.done && !run.failed; out.title = document.getElementById('resTitle').textContent; }
    return out;
  } finally {
    window.hurtPlayer = real; clear();
    if (!o.keep) { const keep = JSON.parse(bak); for (const k in JF.save) delete JF.save[k]; Object.assign(JF.save, keep); persist(); state = 'menu'; }
  }
};
