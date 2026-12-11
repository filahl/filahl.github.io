/* StorageManager — all progress lives in localStorage (with an in-memory fallback). */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});
  const KEY = 'tiny-traffic-save-v1';

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function merge(base, extra) {
    if (!extra || typeof extra !== 'object') return base;
    for (const k of Object.keys(base)) {
      if (k in extra) {
        if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) merge(base[k], extra[k]);
        else if (Array.isArray(base[k]) ? Array.isArray(extra[k]) : typeof extra[k] === typeof base[k]) base[k] = extra[k];
      }
    }
    // keep dynamic maps such as challenge results
    if (extra.challenges && typeof extra.challenges === 'object') base.challenges = extra.challenges;
    return base;
  }

  class StorageManager {
    constructor() {
      this.data = clone(TT.DEFAULT_SAVE);
      this.persistent = true;
      this.load();
    }
    load() {
      try {
        const raw = window.localStorage.getItem(KEY);
        if (raw) merge(this.data, JSON.parse(raw));
      } catch (e) { this.persistent = false; }
      // sanity: make sure equipped items are owned
      for (const cat of Object.keys(TT.CATALOG)) {
        if (!this.data.owned[cat].includes(this.data.equipped[cat])) this.data.equipped[cat] = Object.keys(TT.CATALOG[cat])[0];
      }
    }
    save() {
      try { window.localStorage.setItem(KEY, JSON.stringify(this.data)); this.persistent = true; }
      catch (e) { this.persistent = false; }
    }
    get coins() { return this.data.coins; }
    addCoins(n) { this.data.coins = Math.max(0, this.data.coins + Math.round(n)); this.save(); }
    setting(k) { return this.data.settings[k]; }
    setSetting(k, v) { this.data.settings[k] = v; this.save(); }
    best(modeId) { return this.data.best[modeId] || 0; }
    /** Stores a new best; returns true when it is a record (> previous and > 0). */
    submitBest(modeId, score) {
      const prev = this.best(modeId);
      if (score > prev) { this.data.best[modeId] = score; this.save(); return prev > 0 || score > 0; }
      return false;
    }
    recordRun(cars, seconds) {
      this.data.stats.games++; this.data.stats.cars += cars; this.data.stats.seconds += Math.round(seconds); this.save();
    }
    challenge(id) { return this.data.challenges[id] || { stars: 0, best: 0 }; }
    /** Saves challenge result; returns extra stars gained. */
    submitChallenge(id, stars, cars) {
      const c = this.challenge(id);
      const gained = Math.max(0, stars - c.stars);
      this.data.challenges[id] = { stars: Math.max(c.stars, stars), best: Math.max(c.best || 0, cars) };
      this.save();
      return gained;
    }
    totalStars() { return Object.values(this.data.challenges).reduce((a, c) => a + (c.stars || 0), 0); }
    owns(cat, id) { return this.data.owned[cat].includes(id); }
    equipped(cat) { return this.data.equipped[cat]; }
    price(cat, id) { return TT.CATALOG[cat][id].price; }
    buy(cat, id) {
      if (this.owns(cat, id)) return { ok: true };
      const p = this.price(cat, id);
      if (this.data.coins < p) return { ok: false, reason: 'coins' };
      this.data.coins -= p; this.data.owned[cat].push(id); this.save();
      return { ok: true, bought: true };
    }
    equip(cat, id) {
      if (!this.owns(cat, id)) return false;
      this.data.equipped[cat] = id; this.save(); return true;
    }
    reset() { this.data = clone(TT.DEFAULT_SAVE); this.save(); }
  }

  TT.StorageManager = StorageManager;
})();
