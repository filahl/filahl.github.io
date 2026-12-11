/* Vehicle, vehicle types and route geometry (straight / right-turn paths for each approach). */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});
  const G = TT.G;

  const TYPES = {
    compact:   { len: 24, wid: 15, speed: 1.08, acc: 1.15, value: 1, patience: 1 },
    sedan:     { len: 30, wid: 16, speed: 1.00, acc: 1.00, value: 1, patience: 1 },
    suv:       { len: 33, wid: 18, speed: 0.96, acc: 0.95, value: 1, patience: 1 },
    van:       { len: 38, wid: 18, speed: 0.90, acc: 0.85, value: 1, patience: 1 },
    bus:       { len: 54, wid: 19, speed: 0.82, acc: 0.70, value: 2, patience: 1.15 },
    emergency: { len: 34, wid: 17, speed: 1.12, acc: 1.20, value: 3, patience: TT.DIFFICULTY.emergencyPatience }
  };

  const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  const clamp01 = t => Math.min(1, Math.max(0, t));

  function line(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    return { t: 'L', x0, y0, x1, y1, len: Math.hypot(dx, dy), ang: Math.atan2(dy, dx), s0: 0 };
  }
  function arc(cx, cy, r, a0, a1) { return { t: 'A', cx, cy, r, a0, a1, len: Math.abs(a1 - a0) * r, s0: 0 }; }

  /** A path a car follows. s = arc length from the (off-screen) spawn point to the car centre. */
  class Route {
    constructor(approach, turn) {
      this.approach = approach; this.turn = turn;
      const h = G.HEAD[approach], r = [-h[1], h[0]], a = G.LANE;
      const sd = approach % 2 === 0 ? G.SPAWN_V : G.SPAWN_H;
      this.spawnDist = sd;
      const P = (u, v) => [G.CX + h[0] * u + r[0] * v, G.CY + h[1] * u + r[1] * v];
      const segs = [];
      this.arcStart = this.arcEnd = null;
      if (turn === 'S') {
        const s = P(-sd, a), e = P(sd, a);
        segs.push(line(s[0], s[1], e[0], e[1]));
        this.clearS = sd + G.HALF;
      } else {
        const Rt = G.TURN_R, sd2 = a + Rt;
        const S = P(-sd2, a);
        const O = [S[0] + r[0] * Rt, S[1] + r[1] * Rt];
        const E = [O[0] + h[0] * Rt, O[1] + h[1] * Rt];
        const st = P(-sd, a);
        segs.push(line(st[0], st[1], S[0], S[1]));
        const th0 = Math.atan2(S[1] - O[1], S[0] - O[0]);
        segs.push(arc(O[0], O[1], Rt, th0, th0 + Math.PI / 2));
        const exitDist = (approach + 1) % 2 === 0 ? G.SPAWN_V : G.SPAWN_H;
        const k = exitDist - (a + Rt);
        segs.push(line(E[0], E[1], E[0] + r[0] * k, E[1] + r[1] * k));
        this.arcStart = segs[0].len;
        this.arcEnd = this.arcStart + segs[1].len;
        this.clearS = this.arcEnd;
      }
      let acc = 0;
      for (const sg of segs) { sg.s0 = acc; acc += sg.len; }
      this.segs = segs; this.total = acc;
      this.stopFront = sd - G.STOP;   // front bumper rests here at a red light
      this.boxEnter = sd - G.HALF;
    }
    at(s, out) {
      out = out || { x: 0, y: 0, a: 0 };
      const segs = this.segs;
      let sg = segs[segs.length - 1];
      for (let i = 0; i < segs.length; i++) if (s < segs[i].s0 + segs[i].len) { sg = segs[i]; break; }
      const l = s - sg.s0;
      if (sg.t === 'L') {
        const k = l / sg.len;
        out.x = sg.x0 + (sg.x1 - sg.x0) * k; out.y = sg.y0 + (sg.y1 - sg.y0) * k; out.a = sg.ang;
      } else {
        const th = sg.a0 + l / sg.r;
        out.x = sg.cx + Math.cos(th) * sg.r; out.y = sg.cy + Math.sin(th) * sg.r; out.a = th + Math.PI / 2;
      }
      return out;
    }
  }

  const ROUTES = [0, 1, 2, 3].map(d => ({ S: new Route(d, 'S'), R: new Route(d, 'R') }));

  let NEXT_ID = 1;
  const tmp = { x: 0, y: 0, a: 0 };

  class Vehicle {
    constructor(approach, turn, typeKey, color, v0, patienceBase) {
      const T = TYPES[typeKey];
      this.id = NEXT_ID++;
      this.route = ROUTES[approach][turn];
      this.approach = approach; this.turn = turn;
      this.type = typeKey; this.def = T;
      this.len = T.len; this.wid = T.wid; this.color = color;
      this.s = 0; this.v = v0 * 0.9; this.acc = 0;
      this.v0 = v0;
      this.accMax = 85 * T.acc * (0.92 + Math.random() * 0.16);
      this.b = 130; this.T = 0.4; this.s0 = 7;
      this.wait = 0; this.patience = patienceBase * T.patience;
      this.committed = false; this.passedStop = false; this.cleared = false;
      this.crashed = false; this.braking = false; this.scored = false;
      this.age = 0; this.seed = Math.random() * 100;
      this.x = 0; this.y = 0; this.ang = 0;
      this.pose();
    }
    get frontS() { return this.s + this.len / 2; }
    get rearS() { return this.s - this.len / 2; }
    pose() {
      this.route.at(this.s, tmp);
      this.x = tmp.x; this.y = tmp.y; this.ang = tmp.a;
    }
    /** Lanes (heading ids) this car currently occupies. */
    lanes() {
      const r = this.route;
      if (this.turn === 'S') return [this.approach];
      if (this.frontS < r.arcStart) return [this.approach];
      if (this.rearS > r.arcEnd) return [(this.approach + 1) % 4];
      return [this.approach, (this.approach + 1) % 4];
    }
    /** Desired speed, slowed smoothly for corners. */
    desiredSpeed() {
      if (this.turn !== 'R') return this.v0;
      const r = this.route;
      const vt = Math.min(this.v0, TT.DIFFICULTY.turnSpeed);
      const blend = smooth((this.s - (r.arcStart - 70)) / 65) * (1 - smooth((this.s - r.arcEnd) / 30));
      return this.v0 + (vt - this.v0) * blend;
    }
    /** Intelligent Driver Model acceleration. gap<=0 or Infinity handled. */
    idm(v0, gap, vLead) {
      const free = 1 - Math.pow(Math.max(this.v, 0) / v0, 4);
      let inter = 0;
      if (gap !== Infinity) {
        const dv = this.v - vLead;
        const sStar = this.s0 + Math.max(0, this.v * this.T + (this.v * dv) / (2 * Math.sqrt(this.accMax * this.b)));
        inter = Math.pow(sStar / Math.max(gap, 0.5), 2);
      }
      return Math.max(-380, Math.min(this.accMax, this.accMax * (free - inter)));
    }
  }

  /** Position of car along lane axis k (heading id), lateral offset from lane centre, and extents. */
  function laneCoords(car, k, out) {
    const h = G.HEAD[k];
    const dx = car.x - G.CX, dy = car.y - G.CY;
    const d = car.ang - Math.atan2(h[1], h[0]);
    const c = Math.abs(Math.cos(d)), s = Math.abs(Math.sin(d));
    out = out || {};
    out.u = dx * h[0] + dy * h[1];
    out.lat = dx * -h[1] + dy * h[0] - G.LANE;
    out.ext = (car.len / 2) * c + (car.wid / 2) * s;
    out.latExt = (car.len / 2) * s + (car.wid / 2) * c;
    out.vel = car.v * Math.cos(d);
    return out;
  }

  Object.assign(TT, { TYPES, Route, ROUTES, Vehicle, laneCoords });
})();
