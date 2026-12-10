/* Tiny Traffic — central configuration. Tweak values here to rebalance the game. */
(function () {
  'use strict';
  const TT = (window.TT = window.TT || {});

  /* ---------- World geometry (logical units, portrait 9:16) ---------- */
  const G = {
    W: 360, H: 640, CX: 180, CY: 304,
    HALF: 32,          // half road width = half size of the intersection box
    LANE: 16,          // lane centre offset from road centre
    STOP: 54,          // distance from centre where a stopped car's bumper rests
    WALK_IN: 34, WALK_OUT: 45,   // crosswalk band (distance from centre)
    LINE_IN: 48, LINE_OUT: 52,   // stop line band
    SIDEWALK: 12, CORNER: 14, TURN_R: 20,
    SPAWN_V: 350, SPAWN_H: 250,  // spawn distance from centre (off-screen)
    YELLOW: 1.4,                 // yellow phase length (s)
    HEAD: [[0, 1], [-1, 0], [0, -1], [1, 0]], // heading of approach 0..3 (N,E,S,W)
    NAMES: ['North', 'East', 'South', 'West']
  };

  /* ---------- Difficulty (progress = score in Classic, virtual in Time Attack) ---------- */
  const DIFFICULTY = {
    tiers: [
      { min: 0,   name: 'Very Easy', interval: 3.2,  speed: 64,  turn: 0.10, heavy: 0.04, special: 0.00, patience: 24 },
      { min: 10,  name: 'Easy',      interval: 2.5,  speed: 68,  turn: 0.18, heavy: 0.10, special: 0.02, patience: 22 },
      { min: 25,  name: 'Medium',    interval: 2.15, speed: 80,  turn: 0.22, heavy: 0.14, special: 0.04, patience: 21 },
      { min: 50,  name: 'Hard',      interval: 1.7,  speed: 88,  turn: 0.25, heavy: 0.18, special: 0.05, patience: 20 },
      { min: 100, name: 'Rush Hour', interval: 1.3,  speed: 96,  turn: 0.28, heavy: 0.22, special: 0.06, patience: 18 },
      { min: 160, name: 'Mayhem',    interval: 1.05, speed: 104, turn: 0.30, heavy: 0.24, special: 0.07, patience: 16 }
    ],
    rushEvery: [16, 28],     // seconds between "rush direction" shifts
    rushBoost: 2.2,          // spawn weight multiplier for the rush direction
    burstEvery: [22, 36],    // seconds between platoons
    burstSize: [2, 3],
    timeAttackRate: 1.15,    // virtual progress per second in Time Attack
    survivalBonusEvery: 10,  // Classic: +1 point per N seconds survived
    emergencyPatience: 0.5,  // patience multiplier for emergency vehicles
    turnSpeed: 55,
    baseWeights: [1, 0.8, 1, 0.8] // N, E, S, W (horizontal queues are shorter)
  };

  function getDifficulty(progress) {
    const t = DIFFICULTY.tiers;
    let i = 0;
    while (i < t.length - 1 && progress >= t[i + 1].min) i++;
    const a = t[i], b = t[i + 1];
    const out = { tier: i, name: a.name, tierCount: t.length };
    const keys = ['interval', 'speed', 'turn', 'heavy', 'special', 'patience'];
    if (!b) { keys.forEach(k => (out[k] = a[k])); out.frac = 1; return out; }
    const f = Math.min(1, Math.max(0, (progress - a.min) / (b.min - a.min)));
    keys.forEach(k => (out[k] = a[k] + (b[k] - a[k]) * f));
    out.frac = f;
    return out;
  }

  /* ---------- Modes & challenges ---------- */
  const MODES = {
    classic:    { id: 'classic',    name: 'Classic',     tag: 'Endless',  desc: 'Survive as long as you can.' },
    timeattack: { id: 'timeattack', name: 'Time Attack', tag: '60 sec',   desc: 'Score big before the clock runs out.', duration: 60 },
    challenge:  { id: 'challenge',  name: 'Challenges',  tag: '5 levels', desc: 'Hand-made traffic puzzles.' }
  };

  const CHALLENGES = [
    { id: 'morning', name: 'Morning Rush', level: 'Medium',
      desc: 'Commuters flood in from north and south. Keep them moving.',
      objective: { type: 'pass', target: 30, time: 90 }, theme: 'dawn',
      cfg: { interval: 1.9, speed: 84, turn: 0.15, heavy: 0.10, special: 0, patience: 21, weights: [2.4, 0.6, 2.0, 0.6], rush: false } },
    { id: 'night', name: 'Night Shift', level: 'Medium',
      desc: 'Lights out! Only headlights show the way.',
      objective: { type: 'pass', target: 25, time: 100 }, theme: 'night',
      cfg: { interval: 2.0, speed: 82, turn: 0.2, heavy: 0.1, special: 0.03, patience: 22, weights: [1, 1, 1, 1], rush: true } },
    { id: 'heavy', name: 'Heavy Traffic', level: 'Hard',
      desc: 'Buses and vans everywhere. Big vehicles, big patience needed.',
      objective: { type: 'pass', target: 40, time: 130 }, theme: 'day',
      cfg: { interval: 1.55, speed: 74, turn: 0.18, heavy: 0.55, special: 0.02, patience: 22, weights: [1, 1, 1, 1], rush: true } },
    { id: 'chaos', name: 'Four-Way Chaos', level: 'Hard',
      desc: 'Every road is busy and sirens are wailing. Just survive.',
      objective: { type: 'survive', time: 60, stars: [0, 35, 50] }, theme: 'day',
      cfg: { interval: 1.15, speed: 92, turn: 0.3, heavy: 0.2, special: 0.16, patience: 19, weights: [1, 1, 1, 1], rush: false, burst: true } },
    { id: 'timing', name: 'Perfect Timing', level: 'Expert',
      desc: 'Impatient drivers give up after just 9 seconds. Pass 20 cars.',
      objective: { type: 'pass', target: 20, time: 110 }, theme: 'day',
      cfg: { interval: 2.1, speed: 88, turn: 0.2, heavy: 0.1, special: 0.0, patience: 9, weights: [1, 1, 1, 1], rush: false } }
  ];

  /* ---------- Unlockables ---------- */
  const PALETTES = {
    classic: { name: 'Classic', price: 0,   colors: ['#E8604C', '#F5B942', '#4D9DE0', '#E9E6DD', '#58B77A', '#8D99A6', '#C9A66B'] },
    pastel:  { name: 'Pastel',  price: 80,  colors: ['#F6B8B0', '#F7DDA0', '#A9D6E5', '#BFE3C0', '#E3C9E8', '#F2E6D8'] },
    mono:    { name: 'Mono',    price: 80,  colors: ['#F4F4F0', '#C9CDD1', '#8F959B', '#5B6168', '#2F343A'] },
    neon:    { name: 'Neon',    price: 150, colors: ['#FF4D8D', '#2DE2E6', '#FFE74C', '#7CFF6B', '#FF8A3D'] },
    retro:   { name: 'Retro',   price: 150, colors: ['#C8553D', '#F28F3B', '#588B8B', '#FFD5C2', '#2D6A4F'] }
  };
  const DESIGNS = {
    classic: { name: 'Classic', price: 0,   note: 'Friendly rounded bodies' },
    boxy:    { name: 'Boxy',    price: 120, note: 'Sharp, squared-off shapes' },
    bubble:  { name: 'Bubble',  price: 180, note: 'Soft little pill cars' },
    sport:   { name: 'Sport',   price: 220, note: 'Sleek tapered noses' }
  };
  const ENVS = {
    city: { name: 'City Asphalt', price: 0, note: 'Night-grey downtown',
      sidewalk: '#3a4046', plot: '#171a1d', buildings: ['#20252a', '#282e34', '#1e2327'], roof: '#2f363c',
      road: '#25292D', mark: '#666D73', curb: '#4b5259', deco: 'tree', treeA: '#2f5d46', treeB: '#3d7559', ambient: 'leaf', ground: '#101214', light: '#F5B942' },
    dusk: { name: 'Desert Dusk', price: 150, note: 'Warm sand and cacti',
      sidewalk: '#7a6350', plot: '#2d231b', buildings: ['#4d3a2d', '#5d4737', '#3f3127'], roof: '#6b5442',
      road: '#352d28', mark: '#b39a80', curb: '#917563', deco: 'cactus', treeA: '#4f7a4a', treeB: '#66985a', ambient: 'dust', ground: '#1a1410', light: '#FFB26B' },
    snow: { name: 'Snow Town', price: 200, note: 'A quiet winter morning',
      sidewalk: '#eef3f6', plot: '#d9e3ea', buildings: ['#c0ccd6', '#b2c0cc', '#cbd6de'], roof: '#e9f0f4',
      road: '#3b4249', mark: '#b9c2c9', curb: '#cdd6dc', deco: 'pine', treeA: '#2f5d4a', treeB: '#42795f', ambient: 'snow', ground: '#cfd9e0', light: '#FFE4A0' },
    neon: { name: 'Neon Night', price: 250, note: 'Glowing edges after dark',
      sidewalk: '#1d1e29', plot: '#0b0c12', buildings: ['#13141c', '#191a25', '#10111a'], roof: '#1f2030',
      road: '#16171e', mark: '#4c4e68', curb: '#2c2e42', deco: 'neon', treeA: '#2DE2E6', treeB: '#FF4D8D', ambient: 'spark', ground: '#07080c', light: '#2DE2E6' }
  };
  const THEMES = {
    amber: { name: 'Amber', price: 0,   accent: '#F5B942', accentInk: '#1a1304' },
    ice:   { name: 'Ice',   price: 90,  accent: '#6EC8FF', accentInk: '#04131c' },
    rose:  { name: 'Rose',  price: 90,  accent: '#FF7D9C', accentInk: '#220810' },
    mist:  { name: 'Mist',  price: 120, accent: '#D3D8DD', accentInk: '#14171a' }
  };

  const COLORS = {
    bg: '#101214', road: '#25292D', mark: '#666D73', accent: '#F5B942',
    green: '#52D273', red: '#F05D5E', yellow: '#F5B942', white: '#F4F4F0', muted: '#858B91'
  };

  const DEFAULT_SAVE = {
    v: 1, coins: 0,
    best: { classic: 0, timeattack: 0 },
    stats: { games: 0, cars: 0, seconds: 0 },
    challenges: {},
    settings: { sound: true, haptics: true, assist: false, shake: true, tipSeen: false },
    owned: { palette: ['classic'], design: ['classic'], env: ['city'], theme: ['amber'] },
    equipped: { palette: 'classic', design: 'classic', env: 'city', theme: 'amber' }
  };

  Object.assign(TT, { G, DIFFICULTY, getDifficulty, MODES, CHALLENGES, PALETTES, DESIGNS, ENVS, THEMES, COLORS, DEFAULT_SAVE });
  TT.CATALOG = { palette: PALETTES, design: DESIGNS, env: ENVS, theme: THEMES };
})();
