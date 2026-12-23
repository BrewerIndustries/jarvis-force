// Evacuation balance check: a bot that flies the rescue run through the same stick input a player uses.
// Load it in the local preview with the page's own loop idle (state 'menu'), then e.g.:  EVBOT(2, 0, .1)
// (mission index, tier, share of every upgrade bought; o.diff defaults to Pilot, o.seed fixes the dice).
// o.pace below 1 flies slower than flat out, like someone still learning the map.
// It re-decides every o.react (0.25) s, goes for the most urgent flare it can still reach, turns back when full or when the
// next flare is too far, and sidesteps bullets unless o.dodge is false. Saves and restores the save. Returns one line of results.
window.EVBOT = function (L, tier = 0, up = 0, o = {}) {
  const bak = JSON.stringify(JF.save), rnd = Math.random;
  if (o.seed != null) Math.random = rng(o.seed);
  for (let s = 0; s < 6; s++) JF.save.seen['s' + s] = 1;
  JF.save.diff = o.diff ?? 1; JF.save.ship = o.ship || 'ember'; if (o.ship) JF.save.ships[o.ship] = [1, 1, 1, 1];
  for (const u of UPG) JF.save.up[u.id] = Math.round(u.max * up);
  let out;
  try {
    startLevel(L, tier); state = 'play'; paused = false;
    const dt = 1 / 60, max = (o.secs || 300) * 60; let dec = 0, trips = 0, last = 0, f = 0, struck = 0, inv = 9, spare = 99;
    for (; f < max && !run.done; f++) {
      if ((dec -= dt) <= 0 && !P.dead) {
        dec = o.react ?? .25;
        const speed = FLY_SP * ST.speed * (1 - LOAD_DRAG * EV.aboard), lit = EV.surv.filter(q => q.state === 'lit');
        const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), lift = { x: EV.lift.x - EV.cx, y: EV.lift.y - EV.cy };
        let goal = lift, gs = 1e9;
        if (EV.aboard < seats() && !(EV.aboard && dist(P, lift) < PAD_R)) for (const q of lit) {
          const t = dist(P, q) / speed; if (t > q.life - 1) continue;
          const sc = t + q.life * .25; if (sc < gs && !(EV.aboard && t > dist(P, lift) / speed * 1.6)) { gs = sc; goal = q; }
        }
        const gd = dist(P, goal), hold = gd < 30, ga = Math.atan2(goal.y - P.y, goal.x - P.x);
        let bs = -1e9;
        for (let c = 0; c < 17; c++) {
          const a = c / 16 * Math.PI * 2, k = c < 16 ? 1 : 0, vx = Math.cos(a) * speed * k, vy = Math.sin(a) * speed * k;
          let mc = 60;
          for (let t = .1; t <= .7; t += .1) {
            const x = P.x + vx * t, y = P.y + vy * t;
            for (const b of eb) mc = Math.min(mc, Math.hypot(b.x + b.vx * t - x, b.y + b.vy * t - y) - 13);
            for (const e of enemies) if (!e.ground && !e.neutral) mc = Math.min(mc, Math.hypot(e.x + (e.run > 0 ? Math.cos(e.head) * 340 * t : 0) - x, e.y + (e.run > 0 ? Math.sin(e.head) * 340 * t : 0) - y) - e.r - 10);
          }
          const want = hold ? (k ? -20 : 0) : k ? Math.cos(a - ga) * 26 : -10;
          const sc = (o.dodge === false ? 0 : Math.min(mc, 26) * 1.6) + want; if (sc > bs) { bs = sc; pad.x = Math.cos(a) * k * (o.pace ?? 1); pad.y = Math.sin(a) * k * (o.pace ?? 1); }
        }
        if (P.hp < ST.maxHp * .35 && eb.length > 8) useBomb();
        if (P.abT <= 0 && enemies.length > 4) useAbility();
      }
      if (EV.aboard < last && !EV.aboard) trips++; last = EV.aboard;
      const lives = EV.surv.map(q => q.state === 'lit' ? q.life : 0); inv = P.inv;
      update(dt); if (P.inv > inv) struck++;
      EV.surv.forEach((q, i) => { if (lives[i] && q.state === 'aboard') spare = Math.min(spare, lives[i]); });
      if (o.render && f % o.render === 0) render();
    }
    out = { L, tier, up, ok: run.done && !run.failed && !run.objFail, t: Math.round(f / 60), saved: `${run.rescued}/${LV.survivors}`, lost: run.lost, hits: run.hits || 0, struck, spare: Math.round(spare), hp: Math.round(P.hp / ST.maxHp * 100), kills: `${run.kills}/${run.total}`, stars: Math.round(run.stars), trips, dead: P.dead };
  } finally {
    Math.random = rnd; pad.x = pad.y = 0;
    const keep = JSON.parse(bak); for (const k in JF.save) delete JF.save[k]; Object.assign(JF.save, keep); persist(); state = 'menu';
  }
  return out;
};
