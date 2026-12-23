// Balance check for Defend (ring) missions. Load in the local preview, then e.g.
//   RINGBOT(5, 0, { up: .25, diff: 1 })  -> camp hull left, hull hits, kills, rescues, and what got through
// (mission index 5 / 12 / 18, tier; up = share of every upgrade bought; diff 0-2; react = seconds between decisions,
// wobble = how far off, in radians, it may steer).
// The bot swings to the drone that will reach the camp first, then to shooters, then to survivors and loot. It does
// not dodge. It stops when the airlift is done (or the mission fails) and restores the save. Pass idle: true to never move.
window.RINGBOT = function (L, tier, o = {}) {
  const bak = JSON.stringify(JF.save), react = o.react ?? .3, dt = 1 / 60;
  for (let s = 0; s < 6; s++) JF.save.seen['s' + s] = 1;
  JF.save.diff = o.diff ?? 1; JF.save.ship = 'ember'; JF.save.up = Object.fromEntries(UPG.map(u => [u.id, Math.round(u.max * (o.up ?? .3))]));
  let next = 0, hull = 1; const crash = {}, realAlly = window.hurtAlly;
  window.hurtAlly = (a, d) => { crash.dmg = (crash.dmg || 0) + d; if (d === 10) crash.bullets = (crash.bullets || 0) + 1; else crash.rams = (crash.rams || 0) + 1; return realAlly(a, d); };
  try {
    JF.startLevel(L, tier); state = 'play'; paused = false;
    for (let f = 0; f < 60 * 140 && ring && ring.phase !== 'out' && !run.failT; f++) {
      if (ring.phase === 'on' && (next -= dt) <= 0 && !o.idle) {
        next = react; let best = null, bs = -1e9;
        for (const e of enemies) {
          if (e.dead || e.rd == null) continue;
          const turn = Math.abs(angDiff(e.ra, ring.a)); let sc;
          if (e.type === 'survivor') sc = e.rd < RING.r + 60 ? 55 : -50;
          else if (e.rd < RING.r + 8) continue; // already past the guns
          else if (e.neutral) sc = 5;
          else sc = 100 - (e.rd - RING.r) * .22 + (/scout|diver|mini|splitter|mine/.test(e.type) ? 20 : 0);
          sc -= turn * 22; if (sc > bs) { bs = sc; best = e.ra; }
        }
        for (const p of pickups) { const a = Math.atan2(p.y - RING.y, p.x - RING.x), sc = 20 - Math.abs(angDiff(a, ring.a)) * 22; if (sc > bs) { bs = sc; best = a; } }
        if (best != null) ring.want = best + (Math.random() - .5) * 2 * (o.wobble || 0);
      }
      JF.update(dt); hull = ring ? Math.max(0, ring.camp.hp / ring.camp.max) : hull;
    }
    return { L, tier, diff: JF.save.diff, up: o.up ?? .3, camp: +hull.toFixed(2), hp: +Math.max(0, P.hp / ST.maxHp).toFixed(2), hits: run.hits || 0, kills: `${run.kills}/${run.total}`, rescued: `${run.rescued}/${LV.survivors}`, stars: +(run.baseCollected / Math.max(1, run.baseDropped)).toFixed(2), bullets: crash.bullets || 0, rams: crash.rams || 0, why: run.objFail || (P.dead ? 'shot down' : 'held') };
  } finally {
    window.hurtAlly = realAlly;
    const keep = JSON.parse(bak); for (const k in JF.save) delete JF.save[k]; Object.assign(JF.save, keep); persist(); state = 'menu';
  }
};
