/* UIManager — menus, HUD, overlays, garage and settings (DOM). Talks to Game/Storage/Audio, never to the simulation internals. */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const fmt = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const SPK_ON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/></svg>';
  const SPK_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  const WHY = { collision: 'Crash at the intersection', patience: 'Gridlock — a driver lost patience', timeup: 'Out of time' };

  class UIManager {
    constructor(game, storage, audio, renderer) {
      this.game = game; this.storage = storage; this.audio = audio; this.renderer = renderer;
      this.cat = 'palette'; this.pending = null; this.hudOn = false; this.cache = {};
      this.resetArmed = false; this.deferredPrompt = null;
      this.el = {
        hud: $('#hud'), score: $('#hud-score'), best: $('#hud-best'), bestWrap: $('#hud-best-wrap'), chip: $('#hud-chip'), pips: $$('#hud-pips i'),
        obj: $('#hud-obj'), timer: $('#hud-timer'), toast: $('#toast'), bar: $('#lights-bar'), btns: $$('.light-btn')
      };
      this.bind();
      this.applyTheme();
      this.refreshMenu();
    }

    /* --------------------------- wiring --------------------------- */
    bind() {
      const g = this.game, a = this.audio;
      const tap = (el, fn) => el.addEventListener('click', e => { a.unlock(); fn(e); });
      $$('[data-go]').forEach(b => tap(b, () => { a.click(); this.go(b.dataset.go); }));
      $$('[data-mode]').forEach(b => tap(b, () => { a.click(); this.startMode(b.dataset.mode); }));
      tap($('#btn-play'), () => { a.click(); this.startMode('classic'); });
      tap($('#btn-sound'), () => { a.setEnabled(!a.enabled); this.syncSettings(); });
      tap($('#btn-pause'), () => this.pauseGame());
      tap($('#pause-resume'), () => { a.click(); this.resumeGame(); });
      tap($('#pause-restart'), () => { a.click(); this.closeOverlays(); this.begin(g.mode, g.challenge && g.challenge.id); });
      tap($('#pause-menu'), () => { a.back(); this.toMenu(); });
      tap($('#over-restart'), () => { a.click(); this.closeOverlays(); this.begin(g.mode, g.challenge && g.challenge.id); });
      tap($('#over-menu'), () => { a.back(); this.toMenu(); });
      tap($('#tip-ok'), () => {
        a.click(); this.storage.setSetting('tipSeen', true); this.closeOverlays();
        const p = this.pending || { mode: 'classic' }; this.pending = null; this.begin(p.mode, p.chId);
      });
      this.el.btns.forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); a.unlock(); this.tapLight(+b.dataset.d); }));
      $$('#garage-tabs button').forEach(b => tap(b, () => {
        a.click(); this.cat = b.dataset.cat; $$('#garage-tabs button').forEach(x => x.classList.toggle('active', x === b)); this.renderGarage();
      }));
      $$('.switch[data-set]').forEach(s => s.addEventListener('change', () => {
        a.unlock(); const k = s.dataset.set, v = s.checked;
        if (k === 'sound') a.setEnabled(v); else this.storage.setSetting(k, v);
        if (k === 'assist' && g.state !== 'attract') g.traffic.assist = v;
        if (k === 'haptics' && v) a.vibrate(30);
        this.syncSettings();
      }));
      tap($('#btn-reset'), () => this.resetProgress());
      tap($('#btn-install'), () => {
        if (!this.deferredPrompt) return;
        this.deferredPrompt.prompt(); this.deferredPrompt = null; $('#btn-install').hidden = true;
      });
      g.on('tier', e => { this.toast(e.name + ' traffic'); this.el.chip.classList.remove('pop'); void this.el.chip.offsetWidth; this.el.chip.classList.add('pop'); });
      g.on('over', r => this.showOver(r));
      g.on('crash', () => this.audio.engineLevel(0, 0));
    }

    /* --------------------------- navigation --------------------------- */
    show(name) {
      $$('.screen:not(.overlay)').forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
      this.screen = name;
    }
    hideScreens() { $$('.screen').forEach(s => s.classList.remove('active')); this.screen = null; }
    openOverlay(id) { $('#overlay-' + id).classList.add('active'); }
    closeOverlays() { $$('.screen.overlay').forEach(s => s.classList.remove('active')); }
    setHud(on) { this.hudOn = on; this.el.hud.classList.toggle('hidden', !on); }
    go(name) {
      if (name === 'garage') this.renderGarage();
      if (name === 'challenges') this.renderChallenges();
      if (name === 'settings') this.syncSettings();
      if (name === 'menu') this.refreshMenu();
      this.show(name);
    }
    toMenu() {
      this.closeOverlays(); this.setHud(false); this.game.quitToMenu(); this.audio.engineLevel(0, 0);
      this.refreshMenu(); this.show('menu');
    }
    startMode(mode, chId) {
      if (!this.storage.setting('tipSeen')) {
        this.pending = { mode, chId }; this.hideScreens(); this.openOverlay('tip'); return;
      }
      this.begin(mode, chId);
    }
    begin(mode, chId) {
      if (!TT.CarSprites.done) {            // vehicle images must be preloaded before gameplay starts
        this.toast('Loading cars…'); TT.CarSprites.load().then(() => this.begin(mode, chId)); return;
      }
      this.hideScreens(); this.closeOverlays();
      this.game.startRun(mode, chId);
      this.setupHud();
      this.setHud(true);
      this.cache = {};
      this.toast(mode === 'challenge' ? this.game.challenge.name : 'Go!');
    }
    setupHud() {
      const g = this.game, ch = g.challenge;
      this.el.timer.classList.toggle('hidden', !g.duration);
      $('#hud-pips').style.display = ch ? 'none' : '';
      this.el.obj.textContent = '';
      this.cache = {};
    }
    pauseGame() {
      if (this.game.state !== 'playing') return;
      this.audio.click(); this.game.pause(); this.audio.engineLevel(0, 0); this.syncSettings(); this.openOverlay('pause');
    }
    resumeGame() { this.closeOverlays(); this.game.resume(); }
    tapLight(d) {
      const r = this.game.tapLight(d);
      if (!r) return;
      if (r === 'armed') this.toast('Waiting for the crossing to clear…');
      return r;
    }

    /* --------------------------- HUD --------------------------- */
    toast(msg, bad) {
      const t = this.el.toast; t.textContent = msg; t.classList.toggle('bad', !!bad); t.classList.add('show');
      clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('show'), 1400);
    }
    /** Called every animation frame; only touches the DOM when a value changed. */
    frame() {
      if (!this.hudOn) return;
      const g = this.game, el = this.el, c = this.cache, T = g.traffic, ch = g.challenge;
      const pts = g.score.points;
      if (c.score !== pts) { el.score.textContent = pts; if (c.score !== undefined) { el.score.classList.remove('bump'); void el.score.offsetWidth; el.score.classList.add('bump'); } c.score = pts; }
      const bestVal = ch ? this.storage.challenge(ch.id).stars : Math.max(this.storage.best(g.mode), pts);
      const bestTxt = ch ? '★ ' + bestVal + '/3' : bestVal;
      if (c.best !== bestTxt) { el.best.textContent = bestTxt; c.best = bestTxt; }
      const chip = ch ? ch.name : g.params ? g.params.name : '';
      if (c.chip !== chip) { el.chip.textContent = chip; c.chip = chip; }
      if (!ch && g.params && c.tier !== g.params.tier) {
        c.tier = g.params.tier; el.pips.forEach((p, i) => p.classList.toggle('on', i <= g.params.tier));
      }
      if (g.duration) {
        const left = Math.ceil(g.timeLeft - 0.001);
        if (c.left !== left) { el.timer.textContent = fmt(left); el.timer.classList.toggle('low', left <= 10); c.left = left; }
      }
      if (ch) {
        const o = ch.objective.type === 'pass' ? g.score.cars + ' / ' + ch.objective.target + ' cars' : g.score.cars + ' cars · survive';
        if (c.obj !== o) { el.obj.textContent = o; c.obj = o; }
      }
      const danger = g.state === 'playing' && T.hasConflict();
      if (c.danger !== danger) { el.bar.classList.toggle('danger', danger); c.danger = danger; }
      el.btns.forEach(b => {
        const d = +b.dataset.d, l = T.lights[d];
        const cls = 'light-btn ' + l.state + (l.pending ? ' armed' : '') + (T.urgency[d] > 0.7 ? ' urgent' : '');
        if (b._cls !== cls) { b.className = cls; b._cls = cls; }
        const q = T.queue[d] > 0 ? String(T.queue[d]) : '';
        if (b._q !== q) { b.querySelector('.q').textContent = q; b._q = q; }
      });
    }

    /* --------------------------- game over --------------------------- */
    showOver(r) {
      let title = 'Game Over', sub = WHY[r.reason] || '';
      if (r.mode === 'timeattack' && r.reason === 'time') { title = "Time's Up!"; sub = 'Great driving!'; }
      if (r.challenge) {
        if (r.win) { title = 'Challenge Complete'; sub = r.challenge.name; }
        else sub = (WHY[r.reason] || '') + ' · ' + r.challenge.name;
      }
      $('#over-title').textContent = title; $('#over-sub').textContent = sub;
      const st = $('#over-stars');
      st.classList.toggle('hidden', !(r.challenge && r.win));
      st.innerHTML = [1, 2, 3].map(i => '<span class="' + (i <= r.stars ? 'on' : '') + '">★</span>').join('');
      $('#over-record').classList.toggle('hidden', !r.newRecord);
      $('#over-best').textContent = r.challenge ? r.best + ' cars' : r.best;
      $('#over-cars').textContent = r.cars; $('#over-time').textContent = fmt(r.time); $('#over-coins').textContent = '+' + r.coins;
      $('#over-restart').textContent = r.win && r.challenge ? 'Play again' : 'Try again';
      const out = $('#over-score'); out.textContent = '0';
      this.openOverlay('over');
      const t0 = performance.now(), dur = Math.min(900, 250 + r.score * 18);
      const step = now => {
        const k = Math.min(1, (now - t0 - 250) / dur);
        out.textContent = Math.round(r.score * (k <= 0 ? 0 : 1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      this.setHud(false);
    }

    /* --------------------------- menu / lists --------------------------- */
    refreshMenu() {
      const s = this.storage;
      $('#coin-count').textContent = s.coins; $('#menu-best').textContent = s.best('classic');
      $('#best-classic').textContent = s.best('classic') ? 'Best ' + s.best('classic') : 'New';
      $('#best-time').textContent = s.best('timeattack') ? 'Best ' + s.best('timeattack') : 'New';
      $('#best-ch').textContent = '★ ' + s.totalStars() + '/' + TT.CHALLENGES.length * 3;
      $('#btn-sound').innerHTML = this.audio.enabled ? SPK_ON : SPK_OFF;
      $('#btn-sound').classList.toggle('off', !this.audio.enabled);
    }
    renderChallenges() {
      const list = $('#challenge-list'); list.innerHTML = '';
      $('#ch-stars').textContent = '★ ' + this.storage.totalStars() + '/' + TT.CHALLENGES.length * 3;
      TT.CHALLENGES.forEach(ch => {
        const res = this.storage.challenge(ch.id), o = ch.objective;
        const goal = o.type === 'pass' ? 'Pass ' + o.target + ' cars in ' + o.time + 's' : 'Survive ' + o.time + 's';
        const b = document.createElement('button'); b.className = 'challenge';
        b.innerHTML = '<div class="ct"><h3>' + ch.name + '</h3><span class="starrow">' + [1, 2, 3].map(i => '<span class="' + (i <= res.stars ? 'on' : '') + '">★</span>').join('') + '</span></div>' +
          '<p>' + ch.desc + '</p><div class="meta"><span class="tag">' + goal + '</span><span class="tag lvl">' + ch.level + '</span>' + (res.best ? '<span class="tag lvl">Best ' + res.best + ' cars</span>' : '') + '</div>';
        b.addEventListener('click', () => { this.audio.unlock(); this.audio.click(); this.startMode('challenge', ch.id); });
        list.appendChild(b);
      });
    }

    /* --------------------------- garage --------------------------- */
    applyEquip(cat) {
      if (cat === 'palette') this.game.applyPalette();
      if (cat === 'env') this.renderer.setEnv(this.storage.equipped('env'));
      if (cat === 'theme') this.applyTheme();
    }
    applyTheme() {
      const t = TT.THEMES[this.storage.equipped('theme')], r = document.documentElement.style;
      r.setProperty('--accent', t.accent); r.setProperty('--accent-ink', t.accentInk);
    }
    renderGarage() {
      const s = this.storage, grid = $('#garage-grid');
      // the supplied PNG vehicle artwork is definitive, so car colors / designs only apply to the vector fallback
      const art = TT.CarSprites.active;
      const tabs = $$('#garage-tabs button');
      tabs.forEach(b => { b.hidden = art && (b.dataset.cat === 'palette' || b.dataset.cat === 'design'); });
      if (art && (this.cat === 'palette' || this.cat === 'design')) this.cat = 'env';
      tabs.forEach(b => b.classList.toggle('active', b.dataset.cat === this.cat));
      $('#garage-tabs').style.gridTemplateColumns = 'repeat(' + tabs.filter(b => !b.hidden).length + ', 1fr)';
      $('#garage-hint').textContent = art ? 'Unlock new roads and themes with coins. No purchases, no ads.' : 'Earn coins by passing cars. No purchases, no ads.';
      const cat = this.cat;
      $('#garage-coins').textContent = s.coins; grid.innerHTML = '';
      Object.entries(TT.CATALOG[cat]).forEach(([id, def]) => {
        const owned = s.owns(cat, id), eq = s.equipped(cat) === id;
        const b = document.createElement('button');
        b.className = 'item' + (eq ? ' equipped' : '') + (!owned && s.coins < def.price ? ' cant' : '');
        const prev = document.createElement('div'); prev.className = 'prev';
        if (cat === 'palette') prev.innerHTML = def.colors.slice(0, 6).map(c => '<i class="sw" style="background:' + c + '"></i>').join('');
        else if (cat === 'theme') prev.innerHTML = '<i class="sw" style="background:' + def.accent + ';width:30px;height:30px"></i>';
        else prev.appendChild(document.createElement('canvas'));
        b.appendChild(prev);
        b.insertAdjacentHTML('beforeend', '<div class="nm">' + def.name + '</div>' + (def.note ? '<div class="nt">' + def.note + '</div>' : '') +
          '<div class="st ' + (owned ? '' : 'buy') + '">' + (eq ? '✓ Equipped' : owned ? 'Equip' : '<span class="coin"></span>' + def.price) + '</div>');
        b.addEventListener('click', () => this.onItem(cat, id, b));
        grid.appendChild(b);
        const cv = prev.querySelector('canvas');
        if (cv) {
          if (cat === 'design') TT.Sprites.drawPreview(cv, id, TT.PALETTES[s.equipped('palette')].colors[1] || '#F5B942', 'sedan');
          else TT.drawEnvPreview(cv, id);
        }
      });
    }
    onItem(cat, id, node) {
      const s = this.storage, a = this.audio, hint = $('#garage-hint'), name = TT.CATALOG[cat][id].name;
      a.unlock();
      if (!s.owns(cat, id)) {
        const r = s.buy(cat, id);
        if (!r.ok) {
          a.deny(); node.classList.remove('bump'); void node.offsetWidth; node.classList.add('bump');
          hint.textContent = 'Not enough coins for ' + name + ' — keep driving!'; return;
        }
        a.unlockSfx(); hint.textContent = 'Unlocked ' + name + '!';
      } else a.click();
      s.equip(cat, id); this.applyEquip(cat); this.renderGarage(); this.refreshMenu();
    }

    /* --------------------------- settings --------------------------- */
    syncSettings() {
      const s = this.storage;
      $$('.switch[data-set]').forEach(sw => { sw.checked = !!s.setting(sw.dataset.set); });
      const st = s.data.stats;
      $('#stats-row').innerHTML = '<div><b>' + st.games + '</b><span>Runs</span></div><div><b>' + st.cars + '</b><span>Cars passed</span></div><div><b>' + Math.round(st.seconds / 60) + 'm</b><span>Played</span></div>';
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone;
      $('#ios-hint').hidden = !ios;
      $('#btn-install').hidden = !this.deferredPrompt;
      this.refreshMenu();
    }
    resetProgress() {
      const b = $('#btn-reset');
      if (!this.resetArmed) {
        this.resetArmed = true; b.textContent = 'Tap again to erase everything'; b.classList.add('armed');
        setTimeout(() => { this.resetArmed = false; b.textContent = 'Reset progress'; b.classList.remove('armed'); }, 3200); return;
      }
      this.resetArmed = false; b.textContent = 'Reset progress'; b.classList.remove('armed');
      this.storage.reset(); this.game.applyPalette(); this.renderer.setEnv(this.storage.equipped('env'));
      this.applyTheme(); this.syncSettings(); this.audio.back();
    }
  }

  TT.UIManager = UIManager;
})();
