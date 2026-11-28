/* Spustí se před vykreslením: nastaví uložené téma (jen preference, žádná data souborů). */
(function () {
  try {
    var t = localStorage.getItem('dv.theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m && t === 'light') m.setAttribute('content', '#f4f5f7');
  } catch (e) { /* úložiště nemusí být dostupné */ }
})();
