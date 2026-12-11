/* TrafficLight + TrafficManager — lights, fair spawning and the car-following simulation. */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});
  const G = TT.G, D = TT.DIFFICULTY;

  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const conflicting = d => [(d + 1) % 4, (d + 3) % 4];

  class TrafficLight {
    constructor(d) {
      this.d = d; this.state = 'red'; this.prev = 'red';
      this.timer = 0;        // yellow countdown
      this.since = 9;        // seconds since last state change (for animation)
      this.pending = false;  // "armed" by safe-switch assist
      this.pendingAt = 0;
    }
  }

  class TrafficManager {
    constructor() {
      this.lights = [0, 1, 2, 3].map(d => new TrafficLight(d));
      this.cars = [];
      this.palette = TT.PALETTES.classic.colors;
      this.params = TT.getDifficulty(0);
      this.params.weights = D.baseWeights.slice();
      this.assist = false;
      this.spawnEnabled = true;
      this.queue = [0, 0, 0, 0];
      this.urgency = [0, 0, 0, 0];
      this.onLight = null; this.onPass = null; this.onAngry = null; this.onSpawn = null;
      this.reset();
    }
    reset() {
      this.cars.length = 0;
      this.clock = 0;
      this.spawnTimer = 0.8;
      this.rushDir = -1; this.rushTimer = rand(D.rushEvery[0], D.rushEvery[1]);
      this.burstTimer = rand(D.burstEvery[0], D.burstEvery[1]);
      this.bursts = [];
      this.queue = [0, 0, 0, 0]; this.urgency = [0, 0, 0, 0];
      this.lights.forEach(l => { l.state = 'red'; l.prev = 'red'; l.timer = 0; l.since = 9; l.pending = false; });
    }

    /* ------------------------------- lights ------------------------------- */
    setLight(d, state) {
      const l = this.lights[d];
      if (l.state === state) return;
      l.prev = l.state; l.state = state; l.since = 0;
      l.timer = state === 'yellow' ? G.YELLOW : 0;
      if (state !== 'red') l.pending = false;
      if (this.onLight) this.onLight(d, state);
    }
    /** Cars past (or committed to pass) the stop line and not yet clear of the box, for the given approaches. */
    dangerFrom(list) {
      for (const c of this.cars) {
        if (list.includes(c.approach) && (c.passedStop || c.committed) && !c.cleared) return true;
      }
      return false;
    }
    hasConflict() {
      const L = this.lights;
      const ns = L[0].state !== 'red' || L[2].state !== 'red';
      const ew = L[1].state !== 'red' || L[3].state !== 'red';
      return ns && ew;
    }
    /** Player taps light d. Returns what happened: green | yellow | armed | cancel. */
    tap(d) {
      const l = this.lights[d];
      if (l.pending) { l.pending = false; return 'cancel'; }
      if (l.state === 'green') { this.setLight(d, 'yellow'); return 'yellow'; }
      if (this.assist) {
        const cf = conflicting(d);
        const blocked = cf.some(c => this.lights[c].state !== 'red') || this.dangerFrom(cf);
        if (blocked) { l.pending = true; l.pendingAt = this.clock; return 'armed'; }
      }
      this.setLight(d, 'green');
      return 'green';
    }
    updateLights(dt) {
      for (const l of this.lights) {
        l.since += dt;
        if (l.state === 'yellow') { l.timer -= dt; if (l.timer <= 0) this.setLight(l.d, 'red'); }
      }
      // safe-switch: armed lights wait until the crossing road is red and empty
      const armed = this.lights.filter(l => l.pending).sort((a, b) => a.pendingAt - b.pendingAt);
      for (const l of armed) {
        const cf = conflicting(l.d);
        let blocked = false;
        for (const c of cf) {
          const lc = this.lights[c];
          if (lc.pending && lc.pendingAt < l.pendingAt) { blocked = true; continue; }
          if (lc.state === 'green') { this.setLight(c, 'yellow'); blocked = true; }
          else if (lc.state === 'yellow') blocked = true;
        }
        if (!blocked && !this.dangerFrom(cf)) this.setLight(l.d, 'green');
      }
    }

    /* ------------------------------ spawning ------------------------------ */
    pickApproach() {
      const P = this.params, w = P.weights;
      const ws = [0, 1, 2, 3].map(d => w[d] * (d === this.rushDir ? D.rushBoost : 1));
      const total = ws.reduce((a, b) => a + b, 0);
      let r = Math.random() * total;
      for (let d = 0; d < 4; d++) { r -= ws[d]; if (r <= 0) return d; }
      return 3;
    }
    queueCount(d) {
      let n = 0;
      for (const c of this.cars) if (c.approach === d && !c.passedStop && c.v < 15 && c.s > 0) n++;
      return n;
    }
    pickType(d) {
      const P = this.params;
      const emergencyOk = !TT.CarSprites || TT.CarSprites.emergencyAllowed();
      if (emergencyOk && P.special > 0 && Math.random() < P.special && this.queueCount(d) <= 1) return 'emergency';
      if (Math.random() < P.heavy) return Math.random() < 0.35 ? 'bus' : 'van';
      const r = Math.random() * 9.5;
      return r < 3 ? 'compact' : r < 7 ? 'sedan' : 'suv';
    }
    spawnAt(d) {
      const P = this.params;
      const typeKey = this.pickType(d);
      const T = TT.TYPES[typeKey];
      const v0 = P.speed * T.speed * rand(0.94, 1.06);
      // custom artwork: each vehicle gets a random PNG sprite; its size follows the image's aspect ratio
      const sp = TT.CarSprites ? TT.CarSprites.pick(typeKey === 'emergency') : null;
      const len = sp ? sp.len : T.len;
      // fairness: never spawn into a car that is too close
      let minRear = Infinity, leaderV = 0;
      for (const c of this.cars) {
        if (c.approach === d && c.rearS < minRear) { minRear = c.rearS; leaderV = c.v; }
      }
      const startV = v0 * 0.9;
      const need = 12 + Math.max(0, (startV * startV - leaderV * leaderV) / 360) + 6;
      if (minRear - len / 2 < need) return null;
      const turn = Math.random() < P.turn ? 'R' : 'S';
      let color;
      if (typeKey === 'emergency') color = Math.random() < 0.5 ? '#F4F4F0' : '#E9EEF2';
      else color = this.palette[randInt(0, this.palette.length - 1)];
      const car = new TT.Vehicle(d, turn, typeKey, color, v0, P.patience);
      if (typeKey === 'emergency') car.variant = Math.random() < 0.5 ? 'ambulance' : 'police';
      if (sp) { car.sprite = sp.index; car.len = sp.len; car.wid = sp.wid; }
      this.cars.push(car);
      if (this.onSpawn) this.onSpawn(car);
      return car;
    }
    trySpawn() {
      const first = this.pickApproach();
      const order = [first, (first + 1) % 4, (first + 3) % 4, (first + 2) % 4];
      for (const d of order) if (this.spawnAt(d)) return true;
      return false;
    }
    updateSpawning(dt) {
      if (!this.spawnEnabled) return;
      const P = this.params;
      if (P.rush) {
        this.rushTimer -= dt;
        if (this.rushTimer <= 0) { this.rushDir = randInt(0, 3); this.rushTimer = rand(D.rushEvery[0], D.rushEvery[1]); }
      } else this.rushDir = -1;
      if (P.burst) {
        this.burstTimer -= dt;
        if (this.burstTimer <= 0) {
          this.burstTimer = rand(D.burstEvery[0], D.burstEvery[1]);
          const n = randInt(D.burstSize[0], D.burstSize[1]);
          this.bursts.push({ d: this.pickApproach(), n, t: 0, tries: 0 });
          this.spawnTimer += (n - 1) * P.interval * 0.7; // keep overall density fair
        }
      }
      for (const b of this.bursts) {
        b.t -= dt;
        if (b.t <= 0) {
          if (this.spawnAt(b.d)) { b.n--; b.t = 0.85; } else { b.tries++; b.t = 0.3; }
          if (b.tries > 10) b.n = 0;
        }
      }
      this.bursts = this.bursts.filter(b => b.n > 0);
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = this.trySpawn() ? P.interval * rand(0.75, 1.25) : 0.2;
      }
    }

    /* --------------------------- car simulation --------------------------- */
    update(dt) {
      this.clock += dt;
      this.updateLights(dt);
      this.updateSpawning(dt);
      this.stepCars(dt);
    }
    stepCars(dt) {
      const cars = this.cars;
      const n = cars.length;
      for (let i = 0; i < n; i++) {
        const c = cars[i];
        c._ln = c.lanes();
        c._co = c._ln.map(k => TT.laneCoords(c, k));
      }
      for (let i = 0; i < n; i++) {
        const c = cars[i];
        if (c.crashed) { c.v = 0; c.acc = 0; continue; }
        let gap = Infinity, vLead = 0;
        for (let li = 0; li < c._ln.length; li++) {
          const k = c._ln[li], cc = c._co[li];
          for (let j = 0; j < n; j++) {
            if (j === i) continue;
            const o = cars[j];
            const oi = o._ln.indexOf(k);
            if (oi < 0) continue;
            const oc = o._co[oi];
            const du = oc.u - cc.u;
            if (du <= 0) continue;
            if (Math.abs(oc.lat - cc.lat) >= cc.latExt + oc.latExt) continue;
            const g = du - oc.ext - cc.ext;
            if (g < gap) { gap = g; vLead = Math.max(0, oc.vel); }
          }
        }
        // traffic light acts as a virtual stopped car at the stop line
        const L = this.lights[c.approach];
        if (!c.passedStop && !c.committed && L.state !== 'green') {
          const dist = c.route.stopFront - c.frontS;
          if (dist > 0 && c.v > 30 && (c.v * c.v) / (2 * dist) > 210) c.committed = true; // too late to stop comfortably
          else {
            const wg = dist + c.s0;
            if (wg < gap) { gap = Math.max(wg, 0.5); vLead = 0; }
          }
        }
        c.acc = c.idm(c.desiredSpeed(), gap, vLead);
        c._gap = gap;
      }
      this.queue = [0, 0, 0, 0]; this.urgency = [0, 0, 0, 0];
      let angry = null;
      for (let i = n - 1; i >= 0; i--) {
        const c = cars[i];
        c.age += dt;
        if (!c.crashed) {
          c.v = Math.max(0, c.v + c.acc * dt);
          c.s += c.v * dt;
          c.pose();
        }
        c.braking = c.acc < -35 || (c.v < 6 && !c.passedStop);
        if (!c.passedStop && c.route.stopFront - c.frontS < -3) c.passedStop = true;
        if (!c.cleared && c.rearS > c.route.clearS) {
          c.cleared = true;
          if (!c.scored) { c.scored = true; if (this.onPass) this.onPass(c); }
        }
        const visible = c.x > -8 && c.x < G.W + 8 && c.y > -8 && c.y < G.H + 8;
        if (c.v < 12 && visible && !c.passedStop) {
          c.wait += dt;
          if (c.v < 12 && c.s > 0) this.queue[c.approach]++;
        } else if (c.v >= 20) c.wait = Math.max(0, c.wait - dt * 2);
        const ratio = c.wait / c.patience;
        if (ratio > this.urgency[c.approach]) this.urgency[c.approach] = ratio;
        if (ratio >= 1 && !angry && !c.crashed) angry = c;
        if (c.rearS > c.route.total) cars.splice(i, 1);
      }
      if (angry && this.onAngry) this.onAngry(angry);
    }
  }

  TT.TrafficLight = TrafficLight;
  TT.TrafficManager = TrafficManager;
  TT.conflicting = conflicting;
})();
