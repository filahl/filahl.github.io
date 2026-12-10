/* Headless harness: loads the DOM-free game modules into a vm context. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function load(seed) {
  const store = {};
  const win = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => delete store[k] } };
  const ctx = vm.createContext({ window: win, console, navigator: {}, JSON });
  vm.runInContext('Math.random = __r;', Object.assign(ctx, { __r: mulberry32(seed || 1) }));
  const root = path.join(__dirname, '..', 'js');
  for (const f of ['config', 'storage', 'vehicles', 'traffic', 'collision', 'score', 'game']) {
    vm.runInContext(fs.readFileSync(path.join(root, f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  return { TT: win.TT, store, ctx };
}

module.exports = { load, mulberry32 };
