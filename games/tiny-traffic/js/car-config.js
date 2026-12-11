/* Vehicle artwork settings — the ONLY place to edit when you add or change car images.
   Loaded by both the page and the service worker, so it uses `self`. */
(function (root) {
  root.TT_CARS = {
    // Highest image number to load: assets/cars/auto1.png ... auto<count>.png.
    // Numbers with no file (e.g. auto11.png) are skipped quietly, so gaps are fine.
    count: 12,
    // These images are ALWAYS emergency vehicles (siren glow, +3 points, impatient drivers),
    // and no other vehicle ever uses them.
    emergency: [8]
  };
})(typeof self !== 'undefined' ? self : this);
