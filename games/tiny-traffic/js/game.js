/* Game — run lifecycle, modes, objectives, difficulty and events. No DOM, audio or drawing in here. */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});
  const D = TT.DIFFICULTY;

  const AUTO_PHASES = [6.2, 1.8, 0.8, 6.2, 1.8, 0.8];

  class Game {
    constructor(storage) {
      this.storage = storage;
      this.traffic = new TT.TrafficManager();
      this.collision = new TT.CollisionManager();
      this.score = new TT.ScoreManager();
      this.listeners = {};
      this.state = 'attract';      // attract | playing | paused | crash | over
      this.mode = 'attract';
      this.challenge = null;
      this.time = 0; this.tier = 0; this.crashT = 0;
      this.result = null; this.night = false;
      this.auto = { phase: -1, t: 0 };
      const t = this.traffic;
      t.onLight = (d, state) => this.emit('light', { d, state });
      t.onPass = c => this.handlePass(c);
      t.onAngry = c => this.handleAngry(c);
      t.onSpawn = c => { if (c.type === 'emergency') this.emit('emergency', { car: c }); };
      this.applyPalette();
      this.startAttract();
    }

    /* ---- tiny event emitter ---- */
    on(evt, fn) { (this.listeners[evt] = this.listeners[evt] || []).push(fn); return this; }
    emit(evt, data) { const l = this.listeners[evt]; if (l) for (const fn of l) fn(data); }

    applyPalette() {
      const colors = TT.PALETTES[this.storage.equipped('palette')].colors;
      this.traffic.palette = colors;
      for (const c of this.traffic.cars) if (c.type !== 'emergency') c.color = colors[Math.floor(Math.random() * colors.length)];
    }

    /* ---- attract mode (animated menu background) ---- */
    startAttract() {
      this.state = 'attract'; this.mode = 'attract'; this.challenge = null; this.night = false;
      this.traffic.reset(); this.traffic.assist = true;
      const p = TT.getDifficulty(8);
      Object.assign(p, { interval: 1.7, speed: 66, turn: 0.2, heavy: 0.12, special: 0.04, patience: 999, weights: D.baseWeights.slice(), rush: false, burst: false });
      this.traffic.params = p;
      this.auto = { phase: -1, t: 0 };
      this.score.reset(); this.time = 0; this.result = null;
    }
    autoLights(dt) {
      const a = this.auto, T = this.traffic;
      a.t += dt;
      if (a.phase < 0 || a.t >= AUTO_PHASES[a.phase]) {
        a.phase = (a.phase + 1) % AUTO_PHASES.length; a.t = 0;
        const ns = [0, 2], ew = [1, 3];
        if (a.phase === 0) { ns.forEach(d => T.setLight(d, 'green')); }
        if (a.phase === 1) { ns.forEach(d => T.setLight(d, 'yellow')); }
        if (a.phase === 3) { ew.forEach(d => T.setLight(d, 'green')); }
        if (a.phase === 4) { ew.forEach(d => T.setLight(d, 'yellow')); }
      }
    }

    /* ---- starting / stopping runs ---- */
    startRun(modeId, challengeId) {
      this.mode = modeId;
      this.challenge = modeId === 'challenge' ? TT.CHALLENGES.find(c => c.id === challengeId) || TT.CHALLENGES[0] : null;
      this.night = !!(this.challenge && this.challenge.theme === 'night');
      const T = this.traffic;
      T.reset(); this.applyPalette();
      T.assist = !!this.storage.setting('assist');
      T.spawnEnabled = true;
      this.score.reset(); this.time = 0; this.tier = 0; this.crashT = 0; this.result = null;
      this.updateParams();
      T.setLight(0, 'green'); T.setLight(2, 'green');
      T.lights.forEach(l => (l.since = 9));
      this.state = 'playing';
      this.emit('start', { mode: this.mode, challenge: this.challenge });
    }
    restart() { this.startRun(this.mode, this.challenge && this.challenge.id); }
    pause() { if (this.state === 'playing') { this.state = 'paused'; this.emit('pause'); } }
    resume() { if (this.state === 'paused') { this.state = 'playing'; this.emit('resume'); } }
    quitToMenu() { this.startAttract(); }

    get duration() {
      if (this.mode === 'timeattack') return TT.MODES.timeattack.duration;
      if (this.challenge) return this.challenge.objective.time;
      return 0;
    }
    get timeLeft() { return this.duration ? Math.max(0, this.duration - this.time) : 0; }
    get target() { return this.challenge && this.challenge.objective.type === 'pass' ? this.challenge.objective.target : 0; }
    get progress() { return this.mode === 'timeattack' ? this.time * D.timeAttackRate : this.score.points; }

    updateParams() {
      let P;
      if (this.challenge) {
        const c = this.challenge.cfg;
        P = Object.assign({ tier: 2, name: this.challenge.level, tierCount: D.tiers.length, frac: 0 }, c);
        P.burst = !!c.burst;
      } else {
        P = TT.getDifficulty(this.progress);
        P.weights = D.baseWeights.slice();
        P.rush = P.tier >= 1;
        P.burst = P.tier >= 2;
      }
      this.traffic.params = P;
      if (P.tier > this.tier && !this.challenge) { this.tier = P.tier; this.emit('tier', { tier: P.tier, name: P.name }); }
      this.params = P;
    }

    /* ---- input ---- */
    tapLight(d) {
      if (this.state !== 'playing') return null;
      const r = this.traffic.tap(d);
      this.emit('tap', { d, result: r });
      return r;
    }

    /* ---- simulation ---- */
    update(dt) {
      const st = this.state;
      if (st === 'paused' || st === 'over') return;
      dt = Math.min(dt, 0.05);
      if (st === 'attract') { this.autoLights(dt); this.simulate(dt); return; }
      if (st === 'crash') {
        this.crashT -= dt;
        this.simulate(dt * 0.15);
        if (this.crashT <= 0) this.finish(this.crashReason);
        return;
      }
      // playing
      this.time += dt;
      const bonus = this.score.tick(dt, this.mode === 'classic' ? D.survivalBonusEvery : 0);
      if (bonus) this.emit('bonus', { points: bonus });
      this.updateParams();
      this.simulate(dt);
      if (this.state !== 'playing') return;
      if (this.mode === 'timeattack' && this.time >= this.duration) return this.finish('time');
      if (this.challenge) {
        const o = this.challenge.objective;
        if (o.type === 'pass' && this.score.cars >= o.target) return this.finish('win');
        if (this.time >= o.time) return this.finish(o.type === 'survive' ? 'win' : 'timeup');
      }
    }
    simulate(dt) {
      const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        this.traffic.update(h);
        if (this.state === 'playing') {
          const hit = this.collision.check(this.traffic.cars);
          if (hit) { this.crash(hit); break; }
        }
      }
    }

    handlePass(car) {
      if (this.state !== 'playing') return;
      const pts = this.score.addCar(car);
      this.emit('pass', { car, x: car.x, y: car.y, points: pts, total: this.score.points });
    }
    handleAngry(car) {
      if (this.state !== 'playing') return;
      car.angry = true;
      this.beginFail('patience', { x: car.x, y: car.y, car });
    }
    crash(hit) {
      hit.a.crashed = hit.b.crashed = true;
      hit.a.v = hit.b.v = 0;
      this.beginFail('collision', { x: hit.x, y: hit.y, a: hit.a, b: hit.b });
    }
    beginFail(reason, info) {
      this.state = 'crash';
      this.traffic.spawnEnabled = false;
      this.crashReason = reason;
      this.crashT = reason === 'collision' ? 1.3 : 1.1;
      this.crashInfo = info;
      this.emit('crash', Object.assign({ reason }, info));
    }

    finish(reason) {
      const s = this.score, st = this.storage;
      const res = { reason, mode: this.mode, challenge: this.challenge, score: s.points, cars: s.cars, time: s.time,
        timeBonus: s.timeBonus, newRecord: false, best: 0, coins: 0, stars: 0, gainedStars: 0, win: false };
      if (this.mode === 'classic' || this.mode === 'timeattack') {
        res.best = st.best(this.mode);
        if (s.points > 0 && s.points > res.best) { res.newRecord = true; st.submitBest(this.mode, s.points); res.best = s.points; }
        res.coins = TT.ScoreManager.coinsFor(s.points, s.time, res.newRecord);
        res.win = reason === 'time';
      } else if (this.challenge) {
        res.win = reason === 'win';
        res.stars = TT.ScoreManager.starsFor(this.challenge, res.win, s.cars, s.time);
        const prev = st.challenge(this.challenge.id);
        res.best = Math.max(prev.best || 0, s.cars);
        res.gainedStars = res.win ? st.submitChallenge(this.challenge.id, res.stars, s.cars) : 0;
        if (!res.win) st.submitChallenge(this.challenge.id, 0, s.cars);
        res.coins = Math.floor(s.cars * 0.5) + (res.win ? 20 + res.gainedStars * 10 : 0);
      }
      st.addCoins(res.coins);
      st.recordRun(s.cars, s.time);
      this.result = res;
      this.state = 'over';
      this.emit('over', res);
    }
  }

  TT.Game = Game;
})();
