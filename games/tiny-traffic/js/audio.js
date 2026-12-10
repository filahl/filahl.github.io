/* AudioManager — original sounds synthesised with the Web Audio API. Works silently when disabled/unavailable. */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});

  class AudioManager {
    constructor(storage) {
      this.storage = storage;
      this.ctx = null;
      this.master = null;
      this.engine = null;
      this.noiseBuf = null;
      this.sirenT = 0;
      this.lastPass = 0;
      this.combo = 0;
    }
    get enabled() { return !!this.storage.setting('sound'); }
    setEnabled(on) {
      this.storage.setSetting('sound', !!on);
      if (!on) this.engineLevel(0, 0);
      else { this.unlock(); this.click(); }
    }
    /** Must be called from a user gesture at least once (iOS/Android autoplay rules). */
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = 0.55;
          this.master.connect(this.ctx.destination);
          const len = this.ctx.sampleRate * 0.6;
          this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
          const d = this.noiseBuf.getChannelData(0);
          for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
          this.initEngine();
        } catch (e) { this.ctx = null; }
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    }
    suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); this.engineLevel(0, 0); }
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }

    ok() { return this.enabled && this.ctx && this.ctx.state !== 'closed'; }

    tone(freq, dur, type, vol, slideTo, delay) {
      if (!this.ok()) return;
      const t = this.ctx.currentTime + (delay || 0);
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.03);
    }
    noise(dur, vol, freq, delay, q) {
      if (!this.ok()) return;
      const t = this.ctx.currentTime + (delay || 0);
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq || 1200; f.Q.value = q || 0.7;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol || 0.3, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.master);
      s.start(t); s.stop(t + dur + 0.02);
    }

    /* ---- UI & game sounds ---- */
    click()   { this.tone(520, 0.07, 'triangle', 0.16, 380); }
    back()    { this.tone(380, 0.08, 'triangle', 0.14, 260); }
    lightSwitch(green) { this.tone(green ? 660 : 330, 0.09, 'square', 0.07, green ? 880 : 240); this.noise(0.03, 0.05, 3000); }
    pass(points) {
      const now = this.ctx ? this.ctx.currentTime : 0;
      this.combo = now - this.lastPass < 2.2 ? Math.min(this.combo + 1, 7) : 0;
      this.lastPass = now;
      const base = 600 * Math.pow(1.0595, this.combo * 2);
      this.tone(base, 0.12, 'sine', 0.13, base * 1.5);
      if (points > 1) this.tone(base * 1.5, 0.16, 'sine', 0.1, base * 2, 0.07);
    }
    bonus()   { this.tone(740, 0.1, 'sine', 0.13); this.tone(988, 0.16, 'sine', 0.13, null, 0.09); }
    horn()    { this.tone(311, 0.22, 'sawtooth', 0.05); this.tone(392, 0.22, 'sawtooth', 0.04); }
    tick()    { this.tone(900, 0.04, 'square', 0.05); }
    unlockSfx() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.14, null, i * 0.07)); }
    deny()    { this.tone(180, 0.15, 'square', 0.1, 120); }
    collision() {
      this.noise(0.5, 0.65, 900, 0, 0.9);
      this.tone(110, 0.4, 'sawtooth', 0.3, 38);
      this.tone(70, 0.5, 'square', 0.2, 30, 0.02);
    }
    gameOver() { [392, 330, 262].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.16, null, 0.45 + i * 0.16)); }
    record()   { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.16, null, i * 0.09)); }
    win()      { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.16, null, i * 0.1)); }
    siren(dt) {
      this.sirenT += dt;
      if (this.sirenT > 0.8) {
        this.sirenT = 0;
        this.tone(760, 0.25, 'sine', 0.035, 980);
        this.tone(980, 0.25, 'sine', 0.035, 760, 0.27);
      }
    }

    /* ---- Engine hum (very quiet) ---- */
    initEngine() {
      const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      o.type = 'sawtooth'; o2.type = 'triangle';
      o.frequency.value = 48; o2.frequency.value = 72;
      f.type = 'lowpass'; f.frequency.value = 170;
      g.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(this.master);
      o.start(); o2.start();
      this.engine = { o, o2, g };
    }
    /** moving: number of moving cars, speed: average speed (px/s) */
    engineLevel(moving, speed) {
      if (!this.engine || !this.ctx) return;
      const on = this.enabled && moving > 0;
      const target = on ? Math.min(0.028, 0.004 + moving * 0.0025) : 0;
      const t = this.ctx.currentTime;
      this.engine.g.gain.setTargetAtTime(target, t, 0.15);
      this.engine.o.frequency.setTargetAtTime(40 + speed * 0.22, t, 0.2);
      this.engine.o2.frequency.setTargetAtTime(60 + speed * 0.3, t, 0.2);
    }
    vibrate(ms) {
      if (this.storage.setting('haptics') && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} }
    }
  }

  TT.AudioManager = AudioManager;
})();
