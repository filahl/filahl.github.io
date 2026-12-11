/* ScoreManager — points, cars passed, survival time and coin rewards. */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});

  class ScoreManager {
    constructor() { this.reset(); }
    reset() {
      this.points = 0; this.cars = 0; this.time = 0;
      this.timeBonus = 0; this.bonusAcc = 0; this.emergency = 0;
    }
    /** A car cleared the intersection. Returns the points it was worth. */
    addCar(car) {
      const v = car.def.value;
      this.points += v; this.cars++;
      if (car.type === 'emergency') this.emergency++;
      return v;
    }
    /** Advance survival time; returns a bonus point (1) when a survival bonus triggers. */
    tick(dt, bonusEvery) {
      this.time += dt;
      if (!bonusEvery) return 0;
      this.bonusAcc += dt;
      if (this.bonusAcc >= bonusEvery) {
        this.bonusAcc -= bonusEvery; this.points += 1; this.timeBonus += 1;
        return 1;
      }
      return 0;
    }
    /** Coins earned for a finished run. */
    static coinsFor(points, seconds, newRecord) {
      return Math.floor(points * 0.6) + Math.floor(seconds / 20) + (newRecord ? 15 : 0);
    }
    static starsFor(ch, win, cars, time) {
      if (!win || !ch) return 0;
      const o = ch.objective;
      if (o.type === 'pass') { const f = time / o.time; return f <= 0.6 ? 3 : f <= 0.8 ? 2 : 1; }
      return cars >= o.stars[2] ? 3 : cars >= o.stars[1] ? 2 : 1;
    }
  }

  TT.ScoreManager = ScoreManager;
})();
