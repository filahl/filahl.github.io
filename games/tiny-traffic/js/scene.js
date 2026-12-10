/* Scene — pre-renders the static intersection (asphalt, markings, sidewalks, buildings, decorations). */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});
  const G = TT.G;
  const rr = TT.Sprites.rr, shade = TT.Sprites.shade;
  const M = 24; // overscan margin so camera shake never reveals empty edges

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /** The plus-shaped road with rounded (widened) corners. */
  function roadPath(ctx, h, r) {
    const { CX, CY, W, H } = G, X0 = -60, X1 = W + 60, Y0 = -60, Y1 = H + 60, P = Math.PI;
    ctx.beginPath();
    ctx.moveTo(CX - h, Y0); ctx.lineTo(CX - h, CY - h - r);
    ctx.arc(CX - h - r, CY - h - r, r, 0, P / 2, false);
    ctx.lineTo(X0, CY - h); ctx.lineTo(X0, CY + h); ctx.lineTo(CX - h - r, CY + h);
    ctx.arc(CX - h - r, CY + h + r, r, -P / 2, 0, false);
    ctx.lineTo(CX - h, Y1); ctx.lineTo(CX + h, Y1); ctx.lineTo(CX + h, CY + h + r);
    ctx.arc(CX + h + r, CY + h + r, r, P, P * 1.5, false);
    ctx.lineTo(X1, CY + h); ctx.lineTo(X1, CY - h); ctx.lineTo(CX + h + r, CY - h);
    ctx.arc(CX + h + r, CY - h - r, r, P / 2, P, false);
    ctx.lineTo(CX + h, Y0); ctx.closePath();
  }

  function drawTree(ctx, env, x, y, r, rnd) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.arc(x + 3, y + 4, r, 0, 7); ctx.fill();
    if (env.deco === 'cactus') {
      ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.beginPath(); ctx.arc(x, y, r * 1.1, 0, 7); ctx.fill();
      ctx.fillStyle = env.treeA; rr(ctx, x - r * 0.32, y - r * 0.9, r * 0.64, r * 1.8, r * 0.32); ctx.fill();
      rr(ctx, x - r * 0.95, y - r * 0.2, r * 0.5, r * 0.34, 2); ctx.fill();
      rr(ctx, x + r * 0.45, y - r * 0.55, r * 0.5, r * 0.34, 2); ctx.fill();
      ctx.fillStyle = env.treeB; rr(ctx, x - r * 0.12, y - r * 0.8, r * 0.2, r * 1.4, 2); ctx.fill();
    } else if (env.deco === 'neon') {
      ctx.save(); ctx.shadowColor = rnd() < 0.5 ? env.treeA : env.treeB; ctx.shadowBlur = 10;
      ctx.strokeStyle = ctx.shadowColor; ctx.globalAlpha = 0.85; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, 7); ctx.stroke(); ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(x, y, 1.4, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = env.treeA; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.fillStyle = env.treeB; ctx.beginPath(); ctx.arc(x - r * 0.18, y - r * 0.2, r * 0.7, 0, 7); ctx.fill();
      ctx.fillStyle = env.deco === 'pine' ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.3, r * (env.deco === 'pine' ? 0.34 : 0.3), 0, 7); ctx.fill();
    }
  }

  function drawBuilding(ctx, env, rnd, x, y, w, h) {
    ctx.fillStyle = 'rgba(0,0,0,0.34)'; rr(ctx, x + 5, y + 6, w, h, 4); ctx.fill();
    ctx.fillStyle = env.buildings[Math.floor(rnd() * env.buildings.length)]; rr(ctx, x, y, w, h, 4); ctx.fill();
    ctx.fillStyle = env.roof; ctx.globalAlpha = 0.55; rr(ctx, x + 3, y + 3, w - 6, h - 6, 2.5); ctx.fill(); ctx.globalAlpha = 1;
    const n = Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {   // rooftop units
      const uw = 6 + rnd() * 8, uh = 5 + rnd() * 7;
      ctx.fillStyle = shade(env.roof, -0.2); ctx.globalAlpha = 0.8;
      rr(ctx, x + 6 + rnd() * Math.max(1, w - uw - 12), y + 6 + rnd() * Math.max(1, h - uh - 12), uw, uh, 1.5); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (env.deco === 'neon') {
      ctx.save(); const col = rnd() < 0.5 ? env.treeA : env.treeB;
      ctx.shadowColor = col; ctx.shadowBlur = 9; ctx.strokeStyle = col; ctx.globalAlpha = 0.65; ctx.lineWidth = 1.2;
      rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 4); ctx.stroke(); ctx.restore();
    }
  }

  function fillPlot(ctx, env, rnd, x0, y0, x1, y1) {
    const w = x1 - x0, h = y1 - y0;
    const cols = Math.max(1, Math.round(w / 72)), rows = Math.max(1, Math.round(h / 84));
    const cw = w / cols, ch = h / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const cx = x0 + i * cw, cy = y0 + j * ch, pad = 7, roll = rnd();
      if (roll < 0.62) {
        const bw = cw - pad * 2 - rnd() * 10, bh = ch - pad * 2 - rnd() * 14;
        drawBuilding(ctx, env, rnd, cx + pad + rnd() * 4, cy + pad + rnd() * 4, bw, bh);
      } else if (roll < 0.92) {
        ctx.fillStyle = env.treeA; ctx.globalAlpha = 0.12; rr(ctx, cx + pad, cy + pad, cw - pad * 2, ch - pad * 2, 8); ctx.fill(); ctx.globalAlpha = 1;
        const n = 2 + Math.floor(rnd() * 3);
        for (let t = 0; t < n; t++) drawTree(ctx, env, cx + pad + 8 + rnd() * (cw - pad * 2 - 16), cy + pad + 8 + rnd() * (ch - pad * 2 - 16), 6 + rnd() * 4, rnd);
      } else {
        const px = cx + cw / 2, py = cy + ch / 2;
        ctx.fillStyle = env.sidewalk; ctx.beginPath(); ctx.arc(px, py, 16, 0, 7); ctx.fill();
        ctx.strokeStyle = env.curb; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, 10, 0, 7); ctx.stroke();
        ctx.fillStyle = 'rgba(110,170,220,0.5)'; ctx.beginPath(); ctx.arc(px, py, 7, 0, 7); ctx.fill();
      }
    }
  }

  /** Lamp post positions (used for night glow). */
  function lamps() {
    const out = [], o = G.HALF + 6, f = G.HALF + G.WALK_OUT + 22;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      out.push([G.CX + sx * o, G.CY + sy * f]);
      out.push([G.CX + sx * f, G.CY + sy * o]);
    }
    return out;
  }

  function arrowHead(ctx, tip, dir, s) {
    const nx = -dir[1], ny = dir[0];
    ctx.beginPath(); ctx.moveTo(tip[0], tip[1]);
    ctx.lineTo(tip[0] - dir[0] * s + nx * s * 0.6, tip[1] - dir[1] * s + ny * s * 0.6);
    ctx.lineTo(tip[0] - dir[0] * s - nx * s * 0.6, tip[1] - dir[1] * s - ny * s * 0.6);
    ctx.closePath(); ctx.fill();
  }
  /** Lane arrow: straight + right-turn branch, painted before the stop line. */
  function arrow(ctx, d, color) {
    const h = G.HEAD[d], r = [-h[1], h[0]], u = -104, L = G.LANE - 3;
    const P = (a, b) => [G.CX + h[0] * a + r[0] * b, G.CY + h[1] * a + r[1] * b];
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    let p = P(u - 12, L), q = P(u + 4, L);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
    arrowHead(ctx, P(u + 12, L), h, 7);
    p = P(u - 4, L); q = P(u + 3, L + 6.5);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
    const dv = Math.hypot(7, 6.5), dir = [(h[0] * 7 + r[0] * 6.5) / dv, (h[1] * 7 + r[1] * 6.5) / dv];
    arrowHead(ctx, P(u + 8, L + 10.5), dir, 5);
  }

  function build(envId, scale) {
    const env = TT.ENVS[envId] || TT.ENVS.city;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((G.W + M * 2) * scale); cv.height = Math.ceil((G.H + M * 2) * scale);
    const ctx = cv.getContext('2d');
    ctx.scale(scale, scale); ctx.translate(M, M);
    const rnd = rng(envId.length * 977 + 13);
    const { CX, CY, W, H, HALF, SIDEWALK: SW } = G;

    // ground + sidewalk
    ctx.fillStyle = env.ground; ctx.fillRect(-M, -M, W + M * 2, H + M * 2);
    ctx.fillStyle = env.sidewalk; ctx.fillRect(-M, -M, W + M * 2, H + M * 2);

    // plots
    const ix0 = CX - HALF - SW, ix1 = CX + HALF + SW, iy0 = CY - HALF - SW, iy1 = CY + HALF + SW;
    const plots = [
      [-M, -M, ix0, iy0, [0, 0, 14, 0]], [ix1, -M, W + M, iy0, [0, 0, 0, 14]],
      [-M, iy1, ix0, H + M, [0, 14, 0, 0]], [ix1, iy1, W + M, H + M, [14, 0, 0, 0]]
    ];
    for (const p of plots) {
      ctx.fillStyle = env.plot; rr(ctx, p[0], p[1], p[2] - p[0], p[3] - p[1], p[4]); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.save(); rr(ctx, p[0], p[1], p[2] - p[0], p[3] - p[1], p[4]); ctx.clip();
      fillPlot(ctx, env, rnd, Math.max(p[0], -4), Math.max(p[1], -4), Math.min(p[2], W + 4), Math.min(p[3], H + 4));
      ctx.restore();
    }

    // sidewalk furniture
    for (const sx of [-1, 1]) {
      ctx.fillStyle = shade(env.curb, -0.2); rr(ctx, CX + sx * (HALF + 6) - 2, CY - 150, 4, 12, 1.5); ctx.fill();   // benches
      rr(ctx, CX + sx * (HALF + 6) - 2, CY + 140, 4, 12, 1.5); ctx.fill();
      ctx.fillStyle = '#B5473B'; ctx.beginPath(); ctx.arc(CX + sx * (HALF + 5), CY + sx * 72 + 10, 1.9, 0, 7); ctx.fill(); // hydrants
      ctx.fillStyle = shade(env.curb, 0.1); ctx.beginPath(); ctx.arc(CX + sx * (HALF + 8), CY - sx * 70 - 8, 2.3, 0, 7); ctx.fill(); // bins
    }

    // asphalt
    ctx.fillStyle = env.road; roadPath(ctx, HALF, G.CORNER); ctx.fill();
    ctx.save(); roadPath(ctx, HALF, G.CORNER); ctx.clip();
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,' + (0.02 + rnd() * 0.05) + ')' : 'rgba(0,0,0,' + (0.05 + rnd() * 0.08) + ')';
      const s = 0.6 + rnd() * 0.9; ctx.fillRect(rnd() * W, rnd() * H, s, s);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.10)';           // worn tyre tracks
    for (const o of [-G.LANE - 4.5, -G.LANE + 4.5, G.LANE - 4.5, G.LANE + 4.5]) {
      if (Math.abs(o) > 0) { ctx.fillRect(CX + o - 2.2, -M, 4.4, H + M * 2); ctx.fillRect(-M, CY + o - 2.2, W + M * 2, 4.4); }
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 0.7;       // cracks
    for (let i = 0; i < 9; i++) {
      let x = rnd() * W, y = rnd() * H; ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += (rnd() - 0.5) * 16; y += (rnd() - 0.5) * 16; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.restore();
    ctx.lineJoin = 'round';
    roadPath(ctx, HALF, G.CORNER); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.stroke();
    ctx.lineWidth = 1.2; ctx.strokeStyle = env.curb; ctx.stroke();

    // markings
    const mk = env.mark;
    ctx.save(); ctx.strokeStyle = mk; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85; ctx.setLineDash([11, 9]);
    const end = G.LINE_OUT + 6;
    for (const [x0, y0, x1, y1] of [[CX, -M, CX, CY - end], [CX, CY + end, CX, H + M], [-M, CY, CX - end, CY], [CX + end, CY, W + M, CY]]) {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.globalAlpha = 0.4; ctx.lineWidth = 1;   // edge lines
    const e = HALF - 2.5, ew = G.WALK_OUT;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(CX + s * e, -M); ctx.lineTo(CX + s * e, CY - ew); ctx.moveTo(CX + s * e, CY + ew); ctx.lineTo(CX + s * e, H + M);
      ctx.moveTo(-M, CY + s * e); ctx.lineTo(CX - ew, CY + s * e); ctx.moveTo(CX + ew, CY + s * e); ctx.lineTo(W + M, CY + s * e); ctx.stroke();
    }
    ctx.restore();
    for (let d = 0; d < 4; d++) {   // crosswalks, stop lines, arrows
      const h = G.HEAD[d], r = [-h[1], h[0]];
      const P = (u, v) => [CX + h[0] * -u + r[0] * v, CY + h[1] * -u + r[1] * v];
      ctx.save(); ctx.translate(CX, CY); ctx.rotate(Math.atan2(h[1], h[0])); ctx.translate(-CX, -CY);
      // in this rotated frame heading = +x, right = +y
      ctx.fillStyle = 'rgba(244,244,240,0.55)';
      for (let v = -HALF + 3; v < HALF - 3; v += 6.4) ctx.fillRect(CX - G.WALK_OUT, CY + v, G.WALK_OUT - G.WALK_IN, 3.4);
      ctx.fillStyle = 'rgba(244,244,240,0.92)';
      ctx.fillRect(CX - G.LINE_OUT, CY + 1.5, G.LINE_OUT - G.LINE_IN, HALF - 3);
      ctx.restore();
      arrow(ctx, d, 'rgba(244,244,240,0.38)');
    }

    // ambient vignette + warm glow at the junction
    const vg = ctx.createRadialGradient(CX, CY, 120, CX, CY, 440);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, envId === 'snow' ? 'rgba(20,30,50,0.22)' : 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vg; ctx.fillRect(-M, -M, W + M * 2, H + M * 2);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const gl = ctx.createRadialGradient(CX, CY, 0, CX, CY, 150);
    gl.addColorStop(0, hexA(env.light, 0.09)); gl.addColorStop(1, hexA(env.light, 0));
    ctx.fillStyle = gl; ctx.fillRect(CX - 160, CY - 160, 320, 320); ctx.restore();

    // lamp posts (bases)
    for (const [x, y] of lamps()) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 2, 3.2, 0, 7); ctx.fill();
      ctx.fillStyle = '#2a2f35'; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fill();
      ctx.fillStyle = env.light; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(x, y, 1.3, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    }
    return cv;
  }

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  TT.Scene = { build, lamps, roadPath, hexA, M };
})();
