# Tiny Traffic

A minimalist mobile arcade game: tap the traffic lights, keep a tiny city moving, never let roads cross.
Vanilla HTML5 / CSS3 / JavaScript, canvas rendering, Web Audio sound, localStorage progress, installable PWA.

## Run it

Serve the folder over http(s) (needed for the service worker / install prompt):

    cd tiny-traffic && python3 -m http.server 8080     # then open http://localhost:8080

Opening `index.html` directly also works (no service worker in that case). Deploy by uploading the folder to any static host.

## Rules

- Tap the left / right / top / bottom of the road (or the four buttons at the bottom) to switch that road's light. Green → yellow → red.
- Crossing roads green at the same time = crash = game over (the junction pulses red as a warning).
- Every waiting driver has a patience ring. If one fills up, it's game over (gridlock).
- +1 per car, +2 buses, +3 emergency vehicles, +1 per 10 s survived (Classic).
- **Safe switch** (Settings) makes lights wait until the crossing road is clear, for relaxed play.
- Keyboard: arrows / WASD switch lights, P / Esc pauses.

Modes: **Classic** (endless), **Time Attack** (60 s), **Challenges** (Morning Rush, Night Shift, Heavy Traffic, Four-Way Chaos, Perfect Timing, 3 stars each).
Coins unlock car colors, car designs, road environments and UI themes in the Garage. No ads, no purchases.

## Vehicle artwork

Drop your PNGs into `assets/cars/` as `auto1.png`, `auto2.png`, … (how many, and which are emergency vehicles, is set in `js/car-config.js`: `count` and `emergency`) (horizontal, transparent background, **front pointing right**).
They are preloaded before gameplay, each spawned car gets a random one, drawn with its original aspect ratio at a uniform length and rotated
around its centre (0° right, 90° down, 180° left, 270° up, smooth through turns). If an image fails to load it is skipped; if none load,
simple built-in vector cars are drawn instead. With artwork present, the Garage hides car colors/designs (they only apply to the fallback cars).
Tune the size in `CarSprites.LEN` / `WMAX` in `js/sprites.js`.

## Tweaking balance

Everything is in `js/config.js`: `DIFFICULTY.tiers` (spawn interval, speed, turn/heavy/emergency chance, patience per score tier),
`CHALLENGES`, prices and palettes.

## Structure

    index.html, manifest.json, service-worker.js
    css/   style.css (base/menus)  game.css (HUD/overlays)  animations.css
    js/    config  storage  audio  vehicles  traffic  collision  score  game      <- simulation (no DOM)
           sprites  scene  renderer                                              <- canvas drawing
           ui  main                                                              <- DOM, input, loop
    tests/ sim.test.js (node, headless)   browser.test.py (Playwright + Chromium)
    assets/icons/

Classes: Game, GameRenderer, TrafficManager (+TrafficLight), Vehicle, CollisionManager, ScoreManager, AudioManager, UIManager, StorageManager.

## Tests

    node tests/sim.test.js          # lights respected, no overlaps, collisions, scoring, modes, challenges winnable, storage
    python3 tests/browser.test.py   # buttons, pause/restart, modes, garage, persistence, offline, no console errors
