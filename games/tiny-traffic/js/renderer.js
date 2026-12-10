/* GameRenderer — draws the live world on a canvas: cars, lights, particles, camera effects. Reads game state only. */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});
  const G = TT.G, Sp = TT.Sprites, Sc = TT.Scene, M = Sc.M;
  const LC = { red: [240, 93, 94], yellow: [245, 185, 66], green: [82, 210, 115] };
  const TAU = Math.PI * 2;
  const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  const rgba = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';

  function lightPos(d) {
    const h = G.HEAD[d], r = [-h[1], h[0]];
    return [G.CX - h[0] * (G.STOP + 10) + r[0] * (G.HALF + 6), G.CY - h[1] * (G.STOP + 10) + r[1] * (G.HALF + 6)];
  }
  /** Which approach does a tap at world position (x,y) control? The screen is split by the diagonals. */
  function pickLight(x, y) {
    const dx = x - G.CX, dy = y - G.CY;
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 3 : 1;
    return dy < 0 ? 0 : 2;
  }

  class GameRenderer {
    constructor(canvas, storage, game) {
      this.canvas = canvas; this.storage = storage; this.game = game;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.fx = []; this.ambient = [];
      this.time = 0; this.shake = 0; this.zoomKick = 0; this.flash = 0; this.flashColor = '255,255,255';
      this.scale = 1; this.dpr = 1; this.scene = null; this.sceneDirty = true;
      this.reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.setEnv(storage.equipped('env'));
      this.bind();
    }
    get design() { return this.storage.equipped('design'); }
    get accent() { return TT.THEMES[this.storage.equipped('theme')].accent; }
    setEnv(id) {
      this.envId = id; this.env = TT.ENVS[id]; this.sceneDirty = true;
      const n = this.reduced ? 10 : 26, kind = this.env.ambient;
      this.ambient = [];
      for (let i = 0; i < n; i++) this.ambient.push({ x: Math.random() * G.W, y: Math.random() * G.H, ph: Math.random() * TAU, s: 0.6 + Math.random() * 1.4, kind });
    }
    resize(cssW, cssH, dpr) {
      this.dpr = Math.min(dpr || 1, 2.5);
      this.canvas.width = Math.round(cssW * this.dpr); this.canvas.height = Math.round(cssH * this.dpr);
      this.scale = this.canvas.width / G.W; this.sceneDirty = true;
    }
    rebuildScene() { this.scene = Sc.build(this.envId, this.scale); this.sceneDirty = false; }

    /* ------------------------------ effects ------------------------------ */
    bind() {
      const g = this.game;
      g.on('start', () => { this.fx.length = 0; this.shake = 0; this.zoomKick = 0; this.flash = 0; });
      g.on('light', e => {
        const p = lightPos(e.d);
        this.fx.push({ t: 'ring', x: p[0], y: p[1], life: 0.45, max: 0.45, r0: 6, r1: 22, color: LC[e.state] });
      });
      g.on('pass', e => {
        if (g.state === 'attract') return;
        const big = e.points > 1;
        this.fx.push({ t: 'text', x: e.x, y: e.y - 8, vy: -26, life: 0.9, max: 0.9, text: '+' + e.points, size: big ? 15 : 12, color: big ? '#52D273' : this.accent });
        for (let i = 0; i < (big ? 12 : 7); i++) {
          const a = Math.random() * TAU, s = 18 + Math.random() * 34;
          this.fx.push({ t: 'spark', x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5, max: 0.5, size: 1.4 + Math.random() * 1.2, color: big ? '#52D273' : this.accent });
        }
        this.zoomKick = Math.max(this.zoomKick, 0.004);
      });
      g.on('bonus', () => {
        this.fx.push({ t: 'text', x: G.CX, y: G.CY - 62, vy: -18, life: 1.1, max: 1.1, text: '+1 survival', size: 10, color: '#F4F4F0' });
      });
      g.on('tier', () => this.fx.push({ t: 'ring', x: G.CX, y: G.CY, life: 1.1, max: 1.1, r0: 10, r1: 150, color: [245, 185, 66] }));
      g.on('crash', e => {
        if (e.reason === 'collision') {
          const cols = [e.a.color, e.b.color, '#F4F4F0'];
          for (let i = 0; i < 22; i++) {
            const a = Math.random() * TAU, s = 25 + Math.random() * 90;
            this.fx.push({ t: 'debris', x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12, life: 1.0, max: 1.0, size: 1.5 + Math.random() * 2.5, color: cols[i % 3] });
          }
          for (let i = 0; i < 9; i++) this.fx.push({ t: 'smoke', x: e.x + (Math.random() - 0.5) * 10, y: e.y + (Math.random() - 0.5) * 10, vx: (Math.random() - 0.5) * 14, vy: -6 - Math.random() * 10, life: 1.4, max: 1.4, size: 6 + Math.random() * 6 });
          this.fx.push({ t: 'ring', x: e.x, y: e.y, life: 0.6, max: 0.6, r0: 6, r1: 60, color: [244, 244, 240] });
          this.shake = 14; this.zoomKick = 0.04; this.flash = 0.5; this.flashColor = '255,255,255';
        } else {
          this.fx.push({ t: 'ring', x: e.x, y: e.y, life: 0.9, max: 0.9, r0: 8, r1: 54, color: LC.red });
          this.shake = 4; this.flash = 0.25; this.flashColor = '240,93,94';
        }
      });
    }
    updateFx(dt) {
      this.shake = Math.max(0, this.shake - dt * 26);
      this.zoomKick = Math.max(0, this.zoomKick - dt * 0.12);
      this.flash = Math.max(0, this.flash - dt * 1.6);
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const p = this.fx[i];
        p.life -= dt;
        if (p.life <= 0) { this.fx.splice(i, 1); continue; }
        if (p.vx !== undefined) { p.x += p.vx * dt; p.vx *= 1 - 2.2 * dt; }
        if (p.vy !== undefined) { p.y += p.vy * dt; p.vy *= p.t === 'text' ? 1 - 1.4 * dt : 1 - 2.2 * dt; }
        if (p.rot !== undefined) p.rot += p.vr * dt;
      }
      for (const a of this.ambient) {
        a.ph += dt;
        switch (a.kind) {
          case 'snow': a.y += (14 + a.s * 8) * dt; a.x += Math.sin(a.ph * 1.3) * 7 * dt; break;
          case 'leaf': a.x += (9 + a.s * 5) * dt; a.y += (5 + Math.sin(a.ph) * 6) * dt; break;
          case 'dust': a.x += (16 + a.s * 6) * dt; a.y += Math.sin(a.ph * 0.7) * 3 * dt; break;
          default: a.y -= (6 + a.s * 4) * dt; a.x += Math.sin(a.ph) * 4 * dt;
        }
        if (a.x > G.W + 10) a.x = -10; if (a.x < -10) a.x = G.W + 10;
        if (a.y > G.H + 10) a.y = -10; if (a.y < -10) a.y = G.H + 10;
      }
    }

    /* ------------------------------- frame ------------------------------- */
    render(dt) {
      if (this.sceneDirty) this.rebuildScene();
      this.time += dt;
      this.updateFx(dt);
      const ctx = this.ctx, g = this.game, T = g.traffic, sc = this.scale, canvas = this.canvas;
      const shakeOn = this.storage.setting('shake') && !this.reduced;
      const ox = (shakeOn ? (Math.random() - 0.5) * this.shake : 0) + Math.sin(this.time * 0.35) * 1.1;
      const oy = (shakeOn ? (Math.random() - 0.5) * this.shake : 0) + Math.cos(this.time * 0.29) * 0.9;
      const zoom = 1.012 + 0.005 * Math.sin(this.time * 0.5) + this.zoomKick;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = this.env.ground; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(sc * zoom, 0, 0, sc * zoom, sc * (ox + (G.W * (1 - zoom)) / 2), sc * (oy + (G.H * (1 - zoom)) / 2));
      ctx.drawImage(this.scene, -M, -M, G.W + M * 2, G.H + M * 2);

      this.drawClouds(ctx);
      this.drawStopLines(ctx, T);
      const cars = T.cars;
      for (const c of cars) if (this.visible(c)) Sp.drawVehicle(ctx, c, this.design, this.time, true);
      for (const c of cars) if (this.visible(c)) Sp.drawVehicle(ctx, c, this.design, this.time, false);
      for (const l of T.lights) this.drawLight(ctx, l);
      this.drawPatience(ctx, cars);
      if (g.state === 'playing' && T.hasConflict()) this.drawDanger(ctx);
      this.drawAmbient(ctx);
      if (g.night) { ctx.fillStyle = 'rgba(4,7,18,0.66)'; ctx.fillRect(-M, -M, G.W + M * 2, G.H + M * 2); }
      else if (g.challenge && g.challenge.theme === 'dawn') { ctx.fillStyle = 'rgba(255,150,80,0.10)'; ctx.fillRect(-M, -M, G.W + M * 2, G.H + M * 2); }
      this.drawGlows(ctx, T, g.night);
      this.drawFx(ctx);

      if (this.flash > 0.01) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = 'rgba(' + this.flashColor + ',' + (this.flash * 0.6) + ')'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
    visible(c) { return c.x > -70 && c.x < G.W + 70 && c.y > -70 && c.y < G.H + 70; }

    drawClouds(ctx) {
      const a = this.envId === 'snow' ? 0.05 : 0.09;
      ctx.fillStyle = 'rgba(0,0,0,' + a + ')';
      for (let i = 0; i < 3; i++) {
        const x = ((this.time * (5 + i * 2) + i * 190) % (G.W + 260)) - 130, y = 90 + i * 210 + Math.sin(this.time * 0.1 + i) * 20;
        ctx.beginPath(); ctx.ellipse(x, y, 110, 52, 0.4, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(x + 50, y + 18, 70, 36, 0.2, 0, TAU); ctx.fill();
      }
    }
    lightColor(l) {
      const t = ease(l.since / 0.2), a = LC[l.prev], b = LC[l.state];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
    drawStopLines(ctx, T) {
      for (const l of T.lights) {
        const h = G.HEAD[l.d], col = this.lightColor(l);
        ctx.save(); ctx.translate(G.CX, G.CY); ctx.rotate(Math.atan2(h[1], h[0])); ctx.translate(-G.CX, -G.CY);
        ctx.fillStyle = rgba(col, 0.8);
        ctx.fillRect(G.CX - G.LINE_OUT, G.CY + 1.5, G.LINE_OUT - G.LINE_IN, G.HALF - 3);
        const gr = ctx.createLinearGradient(G.CX - G.LINE_OUT - 18, 0, G.CX - G.LINE_OUT, 0);
        gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(1, rgba(col, 0.2));
        ctx.fillStyle = gr; ctx.fillRect(G.CX - G.LINE_OUT - 18, G.CY + 1.5, 18, G.HALF - 3);
        ctx.restore();
      }
    }
    drawLight(ctx, l) {
      const p = lightPos(l.d), x = p[0], y = p[1], col = this.lightColor(l);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 2, 7.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#0d1013'; Sp.rr(ctx, x - 7, y - 7, 14, 14, 4.5); ctx.fill();
      ctx.strokeStyle = '#2d343c'; ctx.lineWidth = 1; ctx.stroke();
      const pop = 1 + 0.25 * Math.max(0, 1 - l.since / 0.25);
      ctx.fillStyle = rgba(col, 1); ctx.beginPath(); ctx.arc(x, y, 4.6 * pop, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.arc(x - 1.4, y - 1.5, 1.4, 0, TAU); ctx.fill();
      if (l.pending) {
        ctx.save(); ctx.strokeStyle = 'rgba(245,185,66,' + (0.5 + 0.5 * Math.sin(this.time * 9)) + ')'; ctx.lineWidth = 1.6; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.arc(x, y, 10.5, this.time * 2, this.time * 2 + TAU); ctx.stroke(); ctx.restore();
      }
    }
    drawPatience(ctx, cars) {
      for (const c of cars) {
        const ratio = c.wait / c.patience;
        if (ratio < 0.4 || c.crashed) continue;
        const r = Math.max(c.len, c.wid) * 0.5 + 4, k = Math.min(1, (ratio - 0.4) / 0.6);
        const col = [245 + (240 - 245) * k, 185 + (93 - 185) * k, 66 + (94 - 66) * k];
        const pulse = ratio > 0.8 ? 0.6 + 0.4 * Math.sin(this.time * 14) : 0.95;
        ctx.save(); ctx.translate(c.x, c.y);
        ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
        ctx.strokeStyle = rgba(col, pulse); ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, ratio)); ctx.stroke();
        ctx.restore();
      }
    }
    drawDanger(ctx) {
      const a = 0.55 + 0.45 * Math.sin(this.time * 10), s = G.HALF + 9;
      ctx.save(); ctx.fillStyle = 'rgba(240,93,94,' + 0.1 * a + ')'; ctx.fillRect(G.CX - s, G.CY - s, s * 2, s * 2);
      ctx.strokeStyle = 'rgba(240,93,94,' + a + ')'; ctx.lineWidth = 2; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -this.time * 24;
      Sp.rr(ctx, G.CX - s, G.CY - s, s * 2, s * 2, 8); ctx.stroke(); ctx.restore();
    }
    drawAmbient(ctx) {
      const env = this.env;
      for (const a of this.ambient) {
        switch (a.kind) {
          case 'snow': ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(a.x, a.y, a.s, 0, TAU); ctx.fill(); break;
          case 'leaf': ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ph); ctx.fillStyle = env.treeB; ctx.globalAlpha = 0.5;
            ctx.beginPath(); ctx.ellipse(0, 0, 2.6 * a.s, 1.3 * a.s, 0, 0, TAU); ctx.fill(); ctx.restore(); break;
          case 'dust': ctx.fillStyle = 'rgba(255,214,160,0.22)'; ctx.beginPath(); ctx.arc(a.x, a.y, a.s * 1.3, 0, TAU); ctx.fill(); break;
          default: ctx.fillStyle = (Math.sin(a.ph * 3) > 0 ? 'rgba(45,226,230,' : 'rgba(255,77,141,') + (0.35 + 0.3 * Math.sin(a.ph * 4)) + ')';
            ctx.beginPath(); ctx.arc(a.x, a.y, a.s, 0, TAU); ctx.fill();
        }
      }
    }
    glow(ctx, x, y, r, col, a) {
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rgba(col, a)); gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    drawGlows(ctx, T, night) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const l of T.lights) { const p = lightPos(l.d); this.glow(ctx, p[0], p[1], night ? 30 : 20, this.lightColor(l), night ? 0.6 : 0.4); }
      for (const c of T.cars) {
        if (!this.visible(c)) continue;
        const cos = Math.cos(c.ang), sin = Math.sin(c.ang);
        if (night) {
          const fx = c.x + cos * (c.len / 2 + 22), fy = c.y + sin * (c.len / 2 + 22);
          this.glow(ctx, fx, fy, 46, [255, 238, 185], 0.5);
          this.glow(ctx, c.x + cos * c.len / 2, c.y + sin * c.len / 2, 12, [255, 245, 210], 0.55);
        }
        if (c.braking && !c.crashed) this.glow(ctx, c.x - cos * c.len / 2, c.y - sin * c.len / 2, night ? 14 : 9, [255, 60, 60], night ? 0.6 : 0.4);
        if (c.type === 'emergency') {
          const ph = Math.floor(this.time * 6 + c.seed) % 2 === 0;
          this.glow(ctx, c.x + cos * 0.04 * c.len, c.y + sin * 0.04 * c.len, 26, ph ? [255, 60, 70] : [70, 140, 255], 0.38);
        }
      }
      if (night) for (const [x, y] of Sc.lamps()) this.glow(ctx, x, y, 46, hexRgb(this.env.light), 0.34);
      ctx.restore();
    }
    drawFx(ctx) {
      for (const p of this.fx) {
        const k = p.life / p.max;
        switch (p.t) {
          case 'spark': ctx.fillStyle = p.color; ctx.globalAlpha = k; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * k + 0.3, 0, TAU); ctx.fill(); break;
          case 'ring': {
            const r = p.r0 + (p.r1 - p.r0) * ease(1 - k);
            ctx.strokeStyle = rgba(p.color, k * 0.8); ctx.lineWidth = 1.8 * k + 0.4; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke(); break;
          }
          case 'debris': ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = Math.min(1, k * 1.5); ctx.fillStyle = p.color;
            ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2); ctx.restore(); break;
          case 'smoke': ctx.globalAlpha = k * 0.35; ctx.fillStyle = '#9aa0a6'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - k * 0.6), 0, TAU); ctx.fill(); break;
          case 'text': {
            const pop = 1 + 0.35 * Math.max(0, 1 - (p.max - p.life) / 0.15);
            ctx.globalAlpha = Math.min(1, k * 2.2);
            ctx.font = '800 ' + p.size * pop + 'px ui-rounded, "SF Pro Rounded", system-ui, -apple-system, "Segoe UI", sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineJoin = 'round';
            ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y); break;
          }
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

  /** Tiny preview of an environment for the garage. */
  function drawEnvPreview(canvas, envId) {
    const env = TT.ENVS[envId], dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 96, h = canvas.clientHeight || 64;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = env.sidewalk; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = env.plot;
    const rw = w * 0.2, rh = h * 0.24, cx = w / 2, cy = h / 2;
    for (const [x, y, ww, hh] of [[0, 0, cx - rw - 3, cy - rh - 3], [cx + rw + 3, 0, cx - rw - 3, cy - rh - 3], [0, cy + rh + 3, cx - rw - 3, cy - rh - 3], [cx + rw + 3, cy + rh + 3, cx - rw - 3, cy - rh - 3]]) {
      Sp.rr(ctx, x - 4, y - 4, ww + 4, hh + 4, 5); ctx.fill();
      ctx.fillStyle = env.buildings[0]; Sp.rr(ctx, x + 4, y + 4, ww - 8, hh - 8, 3); ctx.fill(); ctx.fillStyle = env.plot;
    }
    ctx.fillStyle = env.road; ctx.fillRect(cx - rw, 0, rw * 2, h); ctx.fillRect(0, cy - rh, w, rh * 2);
    ctx.strokeStyle = env.mark; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, cy - rh); ctx.moveTo(cx, cy + rh); ctx.lineTo(cx, h);
    ctx.moveTo(0, cy); ctx.lineTo(cx - rw, cy); ctx.moveTo(cx + rw, cy); ctx.lineTo(w, cy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = env.treeA; ctx.beginPath(); ctx.arc(cx - rw - 9, cy - rh - 9, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = env.treeB; ctx.beginPath(); ctx.arc(cx + rw + 10, cy + rh + 9, 4, 0, TAU); ctx.fill();
  }

  TT.GameRenderer = GameRenderer;
  TT.lightPos = lightPos;
  TT.pickLight = pickLight;
  TT.drawEnvPreview = drawEnvPreview;
})();
