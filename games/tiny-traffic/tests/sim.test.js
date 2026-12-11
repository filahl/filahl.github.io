/* Headless simulation tests for Tiny Traffic. Run: node tests/sim.test.js */
const { load, mulberry32 } = require('./harness');

let failures = 0;
function check(name, ok, info) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  -> ' + info : ''));
  if (!ok) failures++;
}
const DT = 1 / 60;

/** A reasonable human-like player: serves the busiest axis, waits for the crossing to clear. */
function makeBot(game, TT) {
  const T = game.traffic;
  const st = { target: null, since: 0, tick: 0 };
  const axes = { ns: [0, 2], ew: [1, 3] };
  const demand = ax => axes[ax].reduce((s, d) => s + T.queue[d] + 4 * T.urgency[d], 0);
  const greenAxis = () => {
    const ns = axes.ns.some(d => T.lights[d].state === 'green');
    const ew = axes.ew.some(d => T.lights[d].state === 'green');
    return ns ? 'ns' : ew ? 'ew' : null;
  };
  return function step(dt) {
    st.tick += dt; st.since += dt;
    if (st.tick < 0.2) return;
    st.tick = 0;
    const L = T.lights;
    const g = greenAxis();
    const other = ax => (ax === 'ns' ? 'ew' : 'ns');
    const anyYellow = L.some(l => l.state === 'yellow');
    if (anyYellow) return;
    if (!g) {
      // all red: open the busier axis once the crossing is clear
      const want = demand('ns') >= demand('ew') ? 'ns' : 'ew';
      if (demand(want) + demand(other(want)) === 0) return;
      const cf = axes[other(want)];
      if (!T.dangerFrom(cf)) { axes[want].forEach(d => { if (L[d].state === 'red') game.tapLight(d); }); st.since = 0; }
      return;
    }
    const o = other(g);
    const minGreen = 4.5;
    if (st.since > minGreen && (demand(o) > demand(g) + 0.5 || (demand(g) === 0 && demand(o) > 0))) {
      axes[g].forEach(d => { if (L[d].state === 'green') game.tapLight(d); });
    }
  };
}

function runBot(seed, mode, challengeId, maxSeconds, assist) {
  const { TT } = load(seed);
  const storage = new TT.StorageManager();
  storage.setSetting('assist', !!assist);
  const game = new TT.Game(storage);
  const log = { passes: 0, over: null, crash: null, redRunners: 0, overlaps: 0, maxTier: 0, tiers: [] };
  game.on('pass', () => log.passes++);
  game.on('over', r => (log.over = r));
  game.on('crash', c => (log.crash = c.reason));
  game.on('tier', t => log.tiers.push([t.name, Math.round(game.time)]));
  game.startRun(mode, challengeId);
  const bot = makeBot(game, TT);
  const crossed = new Set();
  let t = 0;
  while (game.state !== 'over' && t < maxSeconds) {
    bot(DT);
    game.update(DT);
    t += DT;
    // lights respected? cars that crossed the line must have had green/yellow (or commit)
    for (const c of game.traffic.cars) {
      if (c.passedStop && !crossed.has(c.id)) {
        crossed.add(c.id);
        const L = game.traffic.lights[c.approach];
        if (L.state === 'red' && L.since > 0.5 && !c.committed) log.redRunners++;
      }
    }
    if (game.state === 'playing' && game.collision.anyOverlap(game.traffic.cars, 0.97)) log.overlaps++;
  }
  return { game, log, t };
}

/* 1. geometry sanity */
(function () {
  const { TT } = load(1);
  const g = TT.G;
  let ok = true;
  for (let d = 0; d < 4; d++) {
    for (const k of ['S', 'R']) {
      const r = TT.ROUTES[d][k], p = {};
      r.at(r.spawnDist - 200, p);
      const q = {}; r.at(r.total - 1, q);
      // endpoints must be off-screen
      const s0 = {}; r.at(0, s0);
      if (!(s0.x < 0 || s0.x > g.W || s0.y < 0 || s0.y > g.H)) ok = false;
      if (!(q.x < 0 || q.x > g.W || q.y < 0 || q.y > g.H)) ok = false;
    }
  }
  check('routes start and end off-screen', ok);
  // right turn: heading rotates by +90deg and exit lane matches the lane of next approach
  let ok2 = true;
  for (let d = 0; d < 4; d++) {
    const r = TT.ROUTES[d].R, e = {};
    r.at(r.arcEnd + 5, e);
    const h = g.HEAD[(d + 1) % 4];
    const lane = (e.x - g.CX) * -h[1] + (e.y - g.CY) * h[0];
    if (Math.abs(lane - g.LANE) > 0.01) ok2 = false;
  }
  check('right-turn routes land exactly in the next lane', ok2);
})();

/* 2. safe lights (assist on): no collisions, no overlaps, lights respected */
(function () {
  let col = 0, ov = 0, red = 0, passes = 0, patience = 0;
  for (const seed of [1, 2, 3, 4]) {
    const { log } = runBot(seed, 'classic', null, 240, true);
    if (log.crash === 'collision') col++;
    if (log.crash === 'patience') patience++;
    ov += log.overlaps; red += log.redRunners; passes += log.passes;
  }
  check('assist ON: no collisions (4 runs x 4 min)', col === 0, col);
  check('cars never overlap while following each other', ov === 0, ov);
  check('cars respect red lights', red === 0, red);
  check('bot scored points', passes > 60, passes);
  console.log('     (runs that ended on patience: ' + patience + '/4)');
})();

/* 3. human-style play without assist also survives: the difficulty is fair */
(function () {
  const rows = [];
  for (const seed of [11, 12, 13, 14, 15, 16]) {
    const { game, log, t } = runBot(seed, 'classic', null, 420, false);
    rows.push({ seed, t: Math.round(t), score: game.score.points, cars: game.score.cars, over: log.over && log.over.reason, tiers: log.tiers.map(x => x[0] + '@' + x[1]).join(' ') });
  }
  rows.forEach(r => console.log('     ', JSON.stringify(r)));
  const col = rows.filter(r => r.over === 'collision').length;
  check('assist OFF bot never crashes by itself', col === 0, col);
  check('bot survives into Medium difficulty or beyond (fairness)', rows.filter(r => r.score >= 25).length >= 5, rows.map(r => r.score).join(','));
})();

/* 4. recklessly flipping lights does cause a collision and ends the run */
(function () {
  const { TT } = load(7);
  const game = new TT.Game(new TT.StorageManager());
  let over = null, crash = null;
  game.on('over', r => (over = r)); game.on('crash', c => (crash = c));
  game.startRun('classic');
  const rnd = mulberry32(99);
  let t = 0;
  while (game.state !== 'over' && t < 240) {
    if (rnd() < 0.02) game.tapLight(Math.floor(rnd() * 4));
    game.update(DT); t += DT;
  }
  check('reckless play ends the run', !!over, over && (over.reason + ' @' + Math.round(t) + 's'));
  check('crash event fired before game over', !!crash, crash && crash.reason);
  // direct collision: two perpendicular cars forced into the box
  const g2 = new TT.Game(new TT.StorageManager());
  g2.startRun('classic'); g2.traffic.spawnEnabled = false;
  const a = new TT.Vehicle(0, 'S', 'sedan', '#fff', 80, 20), b = new TT.Vehicle(1, 'S', 'sedan', '#fff', 80, 20);
  a.s = a.route.spawnDist - 16; b.s = b.route.spawnDist + 16; a.pose(); b.pose(); // both reach the crossing point
  g2.traffic.cars.push(a, b);
  const hit = g2.collision.check(g2.traffic.cars);
  check('collision detector finds crossing cars', !!hit);
  const c = new TT.Vehicle(0, 'S', 'sedan', '#fff', 80, 20), d = new TT.Vehicle(2, 'S', 'sedan', '#fff', 80, 20);
  c.s = c.route.spawnDist; d.s = d.route.spawnDist; c.pose(); d.pose();
  check('opposing lanes (N vs S straight) do not collide', !g2.collision.check([c, d]));
})();

/* 5. scoring is exact: points == sum of vehicle values passed (+ survival bonus) */
(function () {
  const { TT } = load(21);
  const game = new TT.Game(new TT.StorageManager());
  let pts = 0, n = 0;
  game.on('pass', p => { pts += p.points; n++; });
  game.on('bonus', b => { pts += b.points; });
  game.startRun('classic');
  const bot = makeBot(game, TT);
  for (let i = 0; i < 60 * 90 && game.state === 'playing'; i++) { bot(DT); game.update(DT); }
  check('score equals passed points + survival bonus', pts === game.score.points, pts + ' vs ' + game.score.points);
  check('cars passed counter matches events', n === game.score.cars, n + ' vs ' + game.score.cars);
})();

/* 6. Time Attack ends at 60 s, persists best score */
(function () {
  const { TT, store } = load(31);
  const storage = new TT.StorageManager();
  const game = new TT.Game(storage);
  let res = null; game.on('over', r => (res = r));
  game.startRun('timeattack');
  const bot = makeBot(game, TT);
  let t = 0;
  while (game.state !== 'over' && t < 90) { bot(DT); game.update(DT); t += DT; }
  check('Time Attack finishes after 60 seconds', res && res.reason === 'time' && Math.abs(t - 60) < 0.5, t.toFixed(2));
  check('Time Attack stores best score', storage.best('timeattack') === res.score && res.score > 0, res && res.score);
  const again = new TT.StorageManager();
  check('best score persists across reloads', again.best('timeattack') === res.score);
  check('coins awarded & saved', again.coins === res.coins && res.coins > 0, res.coins);
})();

/* 7. Every challenge can be completed by the bot (objectives are achievable) */
(function () {
  for (const ch of ['morning', 'night', 'heavy', 'chaos', 'timing']) {
    let best = null;
    for (const seed of [41, 42, 43]) {
      const { game, log } = runBot(seed, 'challenge', ch, 200, false);
      if (!best || (log.over && log.over.win)) best = { win: log.over && log.over.win, stars: log.over && log.over.stars, reason: log.over && log.over.reason, cars: game.score.cars, t: Math.round(game.time) };
      if (best.win) break;
    }
    check('challenge "' + ch + '" is winnable', !!best.win, JSON.stringify(best));
  }
})();

/* 8. Storage: purchases & equip */
(function () {
  const { TT } = load(5);
  const s = new TT.StorageManager();
  check('cannot buy without coins', s.buy('palette', 'neon').ok === false);
  s.addCoins(500);
  const r = s.buy('palette', 'neon');
  check('buying deducts coins and unlocks', r.ok && s.coins === 350 && s.owns('palette', 'neon'));
  check('equip owned item', s.equip('palette', 'neon') && s.equipped('palette') === 'neon');
  check('cannot equip locked item', s.equip('env', 'snow') === false);
  const s2 = new TT.StorageManager();
  check('unlocks persist', s2.owns('palette', 'neon') && s2.equipped('palette') === 'neon');
})();

console.log(failures ? '\n' + failures + ' FAILURE(S)' : '\nAll simulation checks passed');
process.exit(failures ? 1 : 0);
