/* main — bootstraps the game, wires events, runs the requestAnimationFrame loop. */
(function () {
  'use strict';
  const TT = window.TT, G = TT.G;

  const storage = new TT.StorageManager();
  const audio = new TT.AudioManager(storage);
  const game = new TT.Game(storage);
  const canvas = document.getElementById('game-canvas');
  const stage = document.getElementById('stage');
  const renderer = new TT.GameRenderer(canvas, storage, game);
  const ui = new TT.UIManager(game, storage, audio, renderer);
  window.TinyTraffic = { game, storage, audio, renderer, ui }; // handy for debugging

  /* ---------- preload the vehicle PNGs (assets/cars/auto1..10.png) before any traffic spawns ---------- */
  game.traffic.spawnEnabled = false;
  TT.CarSprites.load().then(() => { if (game.state === 'attract') game.traffic.spawnEnabled = true; });

  /* ---------- sizing: keep a 9:16 stage that fits the viewport ---------- */
  function resize() {
    const vv = window.visualViewport;
    const w = Math.round(vv ? vv.width : window.innerWidth), h = Math.round(vv ? vv.height : window.innerHeight);
    const cw = Math.max(1, Math.min(w, (h * 9) / 16));
    const ch = (cw * 16) / 9;
    stage.style.width = cw + 'px'; stage.style.height = ch + 'px';
    renderer.resize(cw, ch, window.devicePixelRatio || 1);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  resize();

  /* ---------- input: tap the road to switch the nearest light ---------- */
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault(); audio.unlock();
    if (game.state !== 'playing') return;
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * G.W, y = ((e.clientY - r.top) / r.height) * G.H;
    ui.tapLight(TT.pickLight(x, y));
  });
  window.addEventListener('keydown', e => {
    const k = e.key;
    if (k === 'Escape' || k === 'p' || k === 'P') {
      if (game.state === 'playing') ui.pauseGame(); else if (game.state === 'paused') ui.resumeGame();
      return;
    }
    const map = { ArrowUp: 0, w: 0, W: 0, ArrowRight: 1, d: 1, D: 1, ArrowDown: 2, s: 2, S: 2, ArrowLeft: 3, a: 3, A: 3 };
    if (k in map && game.state === 'playing') { e.preventDefault(); ui.tapLight(map[k]); }
  });
  // no pinch-zoom, double-tap zoom, context menus or rubber-banding during play
  ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu'].forEach(t => document.addEventListener(t, e => e.preventDefault()));
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
  let lastTouch = 0;
  document.addEventListener('touchend', e => { const n = Date.now(); if (n - lastTouch < 320 && !e.target.closest('input')) e.preventDefault(); lastTouch = n; }, { passive: false });

  /* ---------- audio wiring ---------- */
  game.on('tap', e => { if (e.result === 'green' || e.result === 'yellow' || e.result === 'armed') audio.lightSwitch(e.result === 'green'); });
  game.on('pass', e => { if (game.state === 'playing') audio.pass(e.points); });
  game.on('bonus', () => audio.bonus());
  game.on('emergency', () => { audio.horn(); });
  game.on('crash', e => {
    if (e.reason === 'collision') { audio.collision(); audio.vibrate([60, 40, 120]); } else { audio.horn(); audio.vibrate(80); }
  });
  game.on('over', r => { if (r.newRecord) audio.record(); else if (r.win) audio.win(); else audio.gameOver(); });
  game.on('tier', () => audio.bonus());

  /* ---------- pause automatically when the tab/app is hidden ---------- */
  function autoPause() {
    if (game.state === 'playing') ui.pauseGame();
    audio.suspend();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); else audio.resume(); });
  window.addEventListener('blur', () => { if (game.state === 'playing') ui.pauseGame(); });
  window.addEventListener('pagehide', autoPause);

  /* ---------- main loop ---------- */
  let last = performance.now(), sirenCars = 0, tickSec = -1;
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (!(dt > 0)) dt = 0; dt = Math.min(dt, 0.1);
    game.update(dt);
    renderer.render(game.state === 'paused' || game.state === 'over' ? 0 : dt);
    ui.frame();

    if (game.state === 'playing' || game.state === 'attract') {
      let moving = 0, speed = 0, siren = false;
      for (const c of game.traffic.cars) {
        if (c.v > 10 && c.x > -20 && c.x < G.W + 20 && c.y > -20 && c.y < G.H + 20) { moving++; speed += c.v; }
        if (c.type === 'emergency' && c.x > 0 && c.x < G.W && c.y > 0 && c.y < G.H) siren = true;
      }
      audio.engineLevel(game.state === 'attract' ? Math.min(moving, 2) : moving, moving ? speed / moving : 0);
      if (siren && game.state === 'playing') audio.siren(dt);
      if (game.state === 'playing' && game.duration) {
        const left = Math.ceil(game.timeLeft);
        if (left <= 5 && left > 0 && left !== tickSec) { tickSec = left; audio.tick(); }
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ---------- PWA ---------- */
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ui.deferredPrompt = e; ui.syncSettings(); });
  window.addEventListener('appinstalled', () => { ui.deferredPrompt = null; ui.syncSettings(); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('service-worker.js').catch(() => {}));
  }
})();
