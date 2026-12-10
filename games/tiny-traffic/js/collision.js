/* CollisionManager — oriented-bounding-box (SAT) collision detection between vehicles. */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});

  function corners(c, shrink) {
    const hl = (c.len / 2) * shrink, hw = (c.wid / 2) * shrink;
    const cos = Math.cos(c.ang), sin = Math.sin(c.ang);
    const pts = [];
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const lx = sx * hl, ly = sy * hw;
      pts.push([c.x + lx * cos - ly * sin, c.y + lx * sin + ly * cos]);
    }
    return pts;
  }
  function overlap(a, b) {
    for (const poly of [a, b]) {
      for (let i = 0; i < 4; i++) {
        const p = poly[i], q = poly[(i + 1) % 4];
        const nx = -(q[1] - p[1]), ny = q[0] - p[0];
        let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
        for (const v of a) { const d = v[0] * nx + v[1] * ny; if (d < minA) minA = d; if (d > maxA) maxA = d; }
        for (const v of b) { const d = v[0] * nx + v[1] * ny; if (d < minB) minB = d; if (d > maxB) maxB = d; }
        if (maxA < minB || maxB < minA) return false;
      }
    }
    return true;
  }

  class CollisionManager {
    constructor() { this.shrink = 0.88; }
    /** Returns {a, b, x, y} for the first overlapping pair of cars from different approaches, or null. */
    check(cars) {
      const n = cars.length;
      for (let i = 0; i < n; i++) {
        const a = cars[i];
        if (a.crashed) continue;
        let ca = null;
        for (let j = i + 1; j < n; j++) {
          const b = cars[j];
          if (b.crashed || a.approach === b.approach) continue;
          const dx = a.x - b.x, dy = a.y - b.y, r = (a.len + b.len) / 2 + 4;
          if (dx * dx + dy * dy > r * r) continue;
          if (!ca) ca = corners(a, this.shrink);
          if (overlap(ca, corners(b, this.shrink))) return { a, b, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        }
      }
      return null;
    }
    /** Any overlapping pair at all (used by tests to verify cars never overlap). */
    anyOverlap(cars, shrink) {
      const s = shrink || 0.95;
      for (let i = 0; i < cars.length; i++) {
        for (let j = i + 1; j < cars.length; j++) {
          const a = cars[i], b = cars[j];
          const dx = a.x - b.x, dy = a.y - b.y, r = (a.len + b.len) / 2 + 4;
          if (dx * dx + dy * dy > r * r) continue;
          if (overlap(corners(a, s), corners(b, s))) return [a, b];
        }
      }
      return null;
    }
  }

  TT.CollisionManager = CollisionManager;
})();
