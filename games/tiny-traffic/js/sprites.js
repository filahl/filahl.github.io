/* Sprites — all vehicles are drawn from original vector shapes on the canvas (no external assets). */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    r = Math.min(Array.isArray(r) ? r[0] : r, w / 2, h / 2);
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  const memo = {};
  function shade(hex, k) {
    const key = hex + k.toFixed(3);
    if (memo[key]) return memo[key];
    const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    const t = k > 0 ? 255 : 0, a = Math.abs(k);
    return (memo[key] = 'rgb(' + c.map(v => Math.round(v + (t - v) * a)).join(',') + ')');
  }

  /* fractions of length: roof span, windshield span, rear window span */
  const CAB = {
    compact:   { r: [-0.20, 0.18], f: [0.18, 0.31], b: [-0.31, -0.20] },
    sedan:     { r: [-0.22, 0.12], f: [0.12, 0.27], b: [-0.35, -0.22] },
    suv:       { r: [-0.36, 0.13], f: [0.13, 0.27], b: [-0.44, -0.36] },
    van:       { r: [-0.47, 0.17], f: [0.17, 0.33], b: null },
    bus:       { r: [-0.47, 0.35], f: [0.35, 0.47], b: null },
    emergency: { r: [-0.27, 0.14], f: [0.14, 0.28], b: [-0.38, -0.27] }
  };
  const GLASS = '#1c2733';

  function bodyRadius(design, W, type) {
    const hy = W / 2;
    if (type === 'bus') return design === 'bubble' ? 6 : design === 'boxy' ? 2 : 4;
    switch (design) {
      case 'boxy': return 1.6;
      case 'bubble': return hy;
      case 'sport': return type === 'van' ? [2, 5, 5, 2] : [2, W * 0.55, W * 0.55, 2];
      default: return [3, 6, 6, 3];
    }
  }

  /* ---------- custom PNG vehicle artwork: assets/cars/auto1.png … auto10.png (front points RIGHT) ---------- */
  const CarSprites = {
    files: Array.from({ length: (self.TT_CARS && self.TT_CARS.count) || 10 }, (_, i) => 'assets/cars/auto' + (i + 1) + '.png'),
    emergencyIds: (self.TT_CARS && self.TT_CARS.emergency) || [],   // image numbers (auto8 -> 8)
    items: [], done: false, promise: null,
    LEN: 30,   // every vehicle is drawn this long (world units) ...
    WMAX: 19,  // ... unless its aspect ratio would not fit a lane; width always follows the image's aspect ratio
    /** Preloads all images (never rejects; failed images are simply skipped). Resolves with the number loaded. */
    load() {
      if (this.promise) return this.promise;
      this.promise = new Promise(resolve => {
        let left = this.files.length;
        const finish = () => { this.done = true; resolve(this.items.filter(i => i.ok).length); };
        const timer = setTimeout(finish, 8000);
        const one = () => { if (--left === 0) { clearTimeout(timer); finish(); } };
        this.files.forEach((src, i) => {
          const img = new Image();
          const item = { index: i, img, ok: false, aspect: 2, len: this.LEN, wid: this.LEN / 2, src };
          this.items[i] = item;
          img.onload = () => {
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              item.ok = true; item.aspect = img.naturalWidth / img.naturalHeight;
              item.len = this.LEN; item.wid = this.LEN / item.aspect;
              if (item.wid > this.WMAX) { item.wid = this.WMAX; item.len = this.WMAX * item.aspect; }
            }
            one();
          };
          img.onerror = () => { console.warn('Vehicle sprite failed to load: ' + src); one(); };
          img.src = src;
        });
      });
      return this.promise;
    },
    get active() { return this.items.some(i => i.ok); },
    isEmergency(item) { return this.emergencyIds.includes(item.index + 1); },
    /** Can an emergency vehicle be spawned? (needs a loaded emergency image, or no emergency images configured) */
    emergencyAllowed() {
      if (!this.active || !this.emergencyIds.length) return true;
      return this.items.some(i => i.ok && this.isEmergency(i));
    },
    /** Random loaded sprite. Emergency vehicles get only emergency images, everyone else never does.
        Returns null when nothing is loaded -> vector fallback is used. */
    pick(emergency) {
      const ok = this.items.filter(i => i.ok);
      if (!ok.length) return null;
      if (this.emergencyIds.length) {
        const pool = ok.filter(i => this.isEmergency(i) === !!emergency);
        if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
      }
      return ok[Math.floor(Math.random() * ok.length)];
    }
  };

  /** Draw one vehicle (car.x/y/ang in world units). shadowOnly draws just the soft shadow. */
  function drawVehicle(ctx, c, design, time, shadowOnly) {
    const item = c.sprite != null ? CarSprites.items[c.sprite] : null;
    if (item && item.ok) {
      if (shadowOnly) {
        ctx.save(); ctx.translate(c.x + 2.2, c.y + 3.2); ctx.rotate(c.ang);
        ctx.fillStyle = 'rgba(0,0,0,0.28)'; rr(ctx, -c.len / 2, -c.wid / 2, c.len, c.wid, Math.min(c.wid * 0.35, 5)); ctx.fill(); ctx.restore();
        return;
      }
      // sprite faces RIGHT at angle 0; c.ang is the travel direction (0 right, 90° down, 180° left, 270° up)
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.ang);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(item.img, -c.len / 2, -c.wid / 2, c.len, c.wid);
      ctx.restore();
      return;
    }
    const L = c.len, W = c.wid, hx = L / 2, hy = W / 2;
    const rad = bodyRadius(design, W, c.type);
    if (shadowOnly) {
      ctx.save(); ctx.translate(c.x + 2.2, c.y + 3.2); ctx.rotate(c.ang);
      ctx.fillStyle = 'rgba(0,0,0,0.30)'; rr(ctx, -hx, -hy, L, W, rad); ctx.fill(); ctx.restore();
      return;
    }
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.ang);
    const emerg = c.type === 'emergency';
    const base = emerg ? '#F4F4F0' : c.color;
    const vk = ((c.seed * 0.173) % 1 - 0.5) * 0.12;
    const body = shade(base, vk), roof = shade(base, 0.13 + vk), dark = shade(base, -0.3);
    const cab = CAB[c.type];
    const wr = design === 'bubble' ? 2.6 : design === 'boxy' ? 0.6 : 1.6;

    // body
    ctx.fillStyle = body; rr(ctx, -hx, -hy, L, W, rad); ctx.fill();
    ctx.lineWidth = 0.9; ctx.strokeStyle = dark; ctx.stroke();

    // emergency stripes
    if (emerg) {
      ctx.fillStyle = c.variant === 'police' ? '#2F6FDE' : '#E5484D';
      ctx.fillRect(-hx * 0.9, -hy + 0.8, L * 0.9, 2.2); ctx.fillRect(-hx * 0.9, hy - 3, L * 0.9, 2.2);
    } else if (c.seed % 5 < 1 && (c.type === 'compact' || c.type === 'sedan' || c.type === 'suv')) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(-hx + 2, -1.2, L - 4, 2.4);
    }

    // roof
    const ry0 = -(hy - 1.7), rh = W - 3.4;
    ctx.fillStyle = roof; rr(ctx, cab.r[0] * L, ry0, (cab.r[1] - cab.r[0]) * L, rh, wr + 0.6); ctx.fill();
    if (c.type === 'suv') {
      ctx.strokeStyle = dark; ctx.lineWidth = 0.7;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-0.33 * L, s * hy * 0.45); ctx.lineTo(0.1 * L, s * hy * 0.45); ctx.stroke(); }
    } else if (c.type === 'van') {
      ctx.strokeStyle = shade(base, -0.12 + vk); ctx.lineWidth = 0.8;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-0.44 * L, s * hy * 0.38); ctx.lineTo(0.14 * L, s * hy * 0.38); ctx.stroke(); }
    } else if (c.type === 'bus') {
      ctx.fillStyle = shade(base, -0.08);
      rr(ctx, -0.32 * L, -3, 5, 6, 1); ctx.fill(); rr(ctx, 0.0 * L, -3, 5, 6, 1); ctx.fill();
      ctx.fillStyle = GLASS;                      // side window strips
      for (let x = -0.43 * L; x < 0.33 * L; x += 7.4) {
        ctx.fillRect(x, -hy + 0.5, 5.6, 1.9); ctx.fillRect(x, hy - 2.4, 5.6, 1.9);
      }
    }

    // glass
    ctx.fillStyle = GLASS;
    rr(ctx, cab.f[0] * L, -(hy - 1.9), (cab.f[1] - cab.f[0]) * L, W - 3.8, wr); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(cab.f[0] * L + 0.8, -(hy - 2.6), 1, W - 5.2);
    if (cab.b) { ctx.fillStyle = GLASS; rr(ctx, cab.b[0] * L, -(hy - 2.1), (cab.b[1] - cab.b[0]) * L, W - 4.2, wr); ctx.fill(); }

    // emergency roof details & light bar
    if (emerg) {
      if (c.variant === 'ambulance') { ctx.fillStyle = '#E5484D'; ctx.fillRect(-0.16 * L, -1, 0.3 * L, 2); ctx.fillRect(-0.04 * L, -4.2, 3, 8.4); }
      const ph = Math.floor(time * 6 + c.seed) % 2 === 0;
      ctx.fillStyle = ph ? '#FF4B55' : '#7a2229'; ctx.fillRect(0.04 * L, -hy + 2, 3.2, hy - 2);
      ctx.fillStyle = ph ? '#25406d' : '#59A0FF'; ctx.fillRect(0.04 * L, 0, 3.2, hy - 2);
    }

    // lights
    ctx.fillStyle = '#FFF4C8';
    ctx.fillRect(hx - 2.5, -(hy - 1.6), 2.5, 2.6); ctx.fillRect(hx - 2.5, hy - 4.2, 2.5, 2.6);
    ctx.fillStyle = c.braking ? '#FF5A5A' : '#8E2A2A';
    ctx.fillRect(-hx, -(hy - 1.6), 1.8, 2.6); ctx.fillRect(-hx, hy - 4.2, 1.8, 2.6);
    ctx.restore();
  }

  /** Draw a vehicle preview (pointing right) centred in a small canvas. */
  function drawPreview(canvas, design, color, type) {
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 80, h = canvas.clientHeight || 56;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const T = TT.TYPES[type || 'sedan'];
    const car = { x: 0, y: 0, ang: 0, len: T.len, wid: T.wid, color, type: type || 'sedan', seed: 3.3, braking: false };
    const k = Math.min(w / (T.len + 14), h / (T.wid + 12)) * 0.95;
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.scale(k, k);
    drawVehicle(ctx, car, design, 0, true);
    drawVehicle(ctx, car, design, 0, false);
    ctx.restore();
  }

  TT.CarSprites = CarSprites;
  TT.Sprites = { drawVehicle, drawPreview, rr, shade };
})();
