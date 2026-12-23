// Escort road-run balance check. Load in the local preview, then e.g.:
//   ROADBOT.full({ L: 8, tier: 0, diff: 1, up: .35 })                     -> truck health left, halts, kills
// L: mission index (1, 8, 17, 22), diff 0-2, up: share of every upgrade owned. policy: 'smart' scouts and drops back
// (default), 'stay' never moves the camera, 'ahead' scouts all the time. boss: 1 flies on through the Juggernaut to the
// results page, god: 1 adds revives. It changes the save (upgrades, stars, medals), so use a throwaway browser profile.
window.ROADBOT = {
  init(c) {
    JF.save.diff = c.diff ?? 1; for (let s = 0; s < 6; s++) JF.save.seen['s' + s] = 1;
    for (const u of UPG) JF.save.up[u.id] = Math.round(u.max * (c.up || 0));
    this.c = c; JF.startLevel(c.L, c.tier || 0); paused = true; this.mode = c.policy || 'smart'; this.t = 0; this.halt = 0; this.off = 0;
  },
  // human-ish: 300px/s-limited, picks a job, lines up with the target from below and sidesteps bullets
  step(dt) {
    let tgt = null, wantY = H * .8;
    const cand = enemies.filter(e => !e.dead && !e.neutral && e.y > 30 && e.y < P.y - 30 && e.y > 0);
    const score = e => (e.mv === 'raider' ? -500 : 0) + (e.type === 'landmine' ? 100 : 0) + (e.type === 'block' ? -150 : 0) + (e.ally ? -120 : 0) + Math.abs(e.x - P.x) - e.y * .2;
    cand.sort((a, b) => score(a) - score(b)); tgt = cand[0]; if (this.tg && !this.tg.dead && cand.includes(this.tg) && score(this.tg) < score(tgt) + 90) tgt = this.tg; this.tg = tgt;
    const raid = enemies.some(e => e.mv === 'raider' && !e.dead);
    if (this.mode === 'ahead' && !road.done) wantY = road.cam < road.lead + 600 ? H * .4 : H * .7;
    if (this.mode === 'smart' && !road.done) {
      if (raid) wantY = H * .95;
      else if (road.hurtT > 0 && road.cam > road.lead + 60) wantY = H * .93;
      else { const m = road.marks.find(m => m.up && m.d > road.lead); if (m && m.d - road.lead < 900 && roadY(m.d) < H * .15) wantY = H * .36; else if (road.cam > road.lead + 30 && !m) wantY = H * .9; else if (road.cam > road.lead + 250 && !(m && roadY(m.d) > 0)) wantY = H * .92; }
    }
    let wx = tgt ? tgt.x : W / 2, best = null, bs = 1e9; const sp = 330;
    for (let i = 0; i < 17; i++) {
      const a = i / 16 * 6.283, vx = i < 16 ? Math.cos(a) * sp : 0, vy = i < 16 ? Math.sin(a) * sp : 0; let danger = 0;
      for (const t of [.1, .2, .3, .45]) { const x = P.x + vx * t, y = P.y + vy * t; for (const b of eb) { const d = Math.hypot(b.x + b.vx * t - x, b.y + b.vy * t - y); if (d < 34) danger += (34 - d) * 12; } for (const e of enemies) if (!e.ground && !e.neutral) { const d = Math.hypot(e.x - x, e.y + 120 * t - y); if (d < e.r + 30) danger += 200; } }
      const s = danger + Math.abs(P.x + vx * .25 - wx) + Math.abs(P.y + vy * .25 - wantY) * 1.2; if (s < bs) { bs = s; best = [vx, vy]; }
    }
    if ((this.dec = (this.dec || 0) - dt) <= 0) { this.dec = .15; this.v = best; }
    P.tx = null; P.x += this.v[0] * dt; P.y += this.v[1] * dt;
    if (this.mode === 'idle') { P.x = W / 2; P.y = H - 160; }
    this.halt += road.halt ? dt : 0; if (road.cam > road.lead + 250) this.off += dt;
    JF.update(dt);
  },
  until(t) { while (levelT < t && state === 'play') this.step(1 / 60); render(); render(); },
  full(c) {
    this.init(c); let arr = null, n = 0;
    if (c.god) P.rev = 99;
    while (state === 'play' && n++ < 60 * 260) { this.step(1 / 60); if (road.done && arr == null) { arr = Math.round(levelT); if (!c.boss) break; } }
    const r = { L: c.L, tier: c.tier || 0, diff: JF.save.diff, up: c.up || 0, pol: this.mode, arr, end: Math.round(levelT), st: state, trucks: allies.map(a => a.dead ? 'X' : Math.round(a.hp / a.max * 100)), hits: run.hits || 0, dead: P.dead, kills: run.kills + '/' + run.total, resc: run.rescued + '/' + LV.survivors, halt: Math.round(this.halt), scout: Math.round(this.off), clr: run.scouted || 0, fail: run.objFail, rank: !run.done && missionRank().pts };
    state = 'menu'; return r;
  }
};
