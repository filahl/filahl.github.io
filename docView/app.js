/* Prohlížeč dokumentů – klientská PWA.
 * Všechno se děje v prohlížeči. Soubor se čte přes File API do paměti, vykreslí se a po zavření zahodí.
 */

/* ============================================================
 * Pomocné funkce
 * ============================================================ */
const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
};
const svgIcon = (id, cls = '') => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  if (cls) s.setAttribute('class', cls);
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', `#${id}`);
  s.append(u);
  return s;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
const fmtSize = (bytes) => {
  const nf = (d) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: d });
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${nf(0).format(bytes / 1024)} kB`;
  return `${nf(1).format(bytes / 1024 / 1024)} MB`;
};
const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(name || '') || [])[1]?.toLowerCase() || '';

const scriptCache = new Map();
function loadScript(src) {
  if (!scriptCache.has(src)) {
    scriptCache.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => { scriptCache.delete(src); reject(new Error(`Nepodařilo se načíst knihovnu ${src}`)); };
      document.head.append(s);
    }));
  }
  return scriptCache.get(src);
}

/* ============================================================
 * Typy souborů
 * ============================================================ */
const KIND_BY_EXT = {};
const addKind = (kind, exts) => exts.forEach((e) => { KIND_BY_EXT[e] = kind; });
addKind('pdf', ['pdf']);
addKind('docx', ['docx', 'docm']);
addKind('pptx', ['pptx', 'pptm', 'ppsx']);
addKind('sheet', ['xlsx', 'xlsm', 'xlsb', 'xls', 'ods', 'csv', 'tsv']);
addKind('text', ['txt', 'log', 'json', 'xml', 'yml', 'yaml', 'ini', 'cfg', 'conf']);
addKind('md', ['md', 'markdown', 'mdown']);
addKind('image', ['png', 'jpg', 'jpeg', 'jpe', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico', 'heic', 'heif', 'tif', 'tiff']);

const KIND_LABEL = { pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', sheet: 'Tabulka', text: 'Text', md: 'Markdown', image: 'Obrázek' };
const IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', heic: 'image/heic', heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff' };

const LEGACY_HINTS = {
  doc: 'Starý formát Word 97–2003 (.doc) tento prohlížeč zobrazit neumí. V aplikaci Word, Pages nebo Dokumenty Google ho uložte jako .docx nebo PDF.',
  dot: 'Starý formát šablony Word (.dot) tento prohlížeč zobrazit neumí. Uložte ho jako .docx nebo PDF.',
  ppt: 'Starý formát PowerPoint 97–2003 (.ppt) tento prohlížeč zobrazit neumí. V PowerPointu, Keynote nebo Prezentacích Google ho uložte jako .pptx nebo PDF.',
  pps: 'Starý formát PowerPoint (.pps) tento prohlížeč zobrazit neumí. Uložte ho jako .pptx nebo PDF.',
  rtf: 'Formát RTF aplikace nezobrazuje. Uložte dokument jako .docx nebo PDF.',
  odt: 'Textový dokument OpenDocument (.odt) aplikace nezobrazuje. Uložte ho jako .docx nebo PDF.',
  odp: 'Prezentace OpenDocument (.odp) aplikace nezobrazuje. Uložte ji jako .pptx nebo PDF.',
  pages: 'Dokumenty z aplikace Pages (.pages) aplikace nezobrazuje. Exportujte je jako PDF nebo Word.',
  key: 'Prezentace z aplikace Keynote (.key) aplikace nezobrazuje. Exportujte je jako PDF nebo PowerPoint.',
  numbers: 'Tabulky z aplikace Numbers (.numbers) aplikace nezobrazuje. Exportujte je jako Excel nebo PDF.',
};

/** Určí typ podle přípony, jinak podle obsahu souboru. */
async function detectKind(file, buf) {
  const ext = extOf(file.name);
  const head = new Uint8Array(buf, 0, Math.min(buf.byteLength, 16));
  const startsWith = (...bytes) => bytes.every((b, i) => head[i] === b);
  const isOle = startsWith(0xd0, 0xcf, 0x11, 0xe0);

  const byExt = KIND_BY_EXT[ext];
  if (byExt) {
    if (isOle && ['docx', 'pptx', 'sheet'].includes(byExt) && ext !== 'xls') return { kind: null, reason: 'encrypted', ext };
    return { kind: byExt, ext };
  }
  if (isOle) return { kind: null, reason: 'legacy', ext };

  // Bez známé přípony – zkusíme magická čísla
  if (startsWith(0x25, 0x50, 0x44, 0x46)) return { kind: 'pdf', ext: 'pdf' };
  if (startsWith(0x89, 0x50, 0x4e, 0x47)) return { kind: 'image', ext: 'png' };
  if (startsWith(0xff, 0xd8, 0xff)) return { kind: 'image', ext: 'jpg' };
  if (startsWith(0x47, 0x49, 0x46, 0x38)) return { kind: 'image', ext: 'gif' };
  if (startsWith(0x52, 0x49, 0x46, 0x46) && head[8] === 0x57) return { kind: 'image', ext: 'webp' };
  if (startsWith(0x50, 0x4b, 0x03, 0x04)) {
    await loadScript('vendor/jszip.min.js');
    try {
      const zip = await window.JSZip.loadAsync(buf);
      if (zip.file('word/document.xml')) return { kind: 'docx', ext: 'docx' };
      if (zip.file('ppt/presentation.xml')) return { kind: 'pptx', ext: 'pptx' };
      if (zip.file('xl/workbook.xml')) return { kind: 'sheet', ext: 'xlsx' };
    } catch (e) { /* není to zip, který známe */ }
    return { kind: null, reason: 'unknown', ext };
  }
  const sample = new Uint8Array(buf, 0, Math.min(buf.byteLength, 4096));
  if (!sample.includes(0)) return { kind: 'text', ext: 'txt' };
  return { kind: null, reason: 'unknown', ext };
}

function decodeText(buf) {
  const u = new Uint8Array(buf);
  if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (e) { return new TextDecoder('windows-1250').decode(buf); } // staré české soubory
}

/* ============================================================
 * Sdílení / stažení souboru
 * ============================================================ */
function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = el('a', { href: url, download: file.name || 'soubor' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function shareFile(file) {
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: file.name });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  downloadFile(file);
}

/* ============================================================
 * Prohlížeče jednotlivých formátů
 * Každý vrací: { root, pages, unit, pageEls?, goTo?, layout(zoom), canInvert, destroy() }
 * ============================================================ */

/* ---------- PDF ---------- */
async function openPdf({ buf, stage }) {
  const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
  const base = new URL('./vendor/pdfjs/', location.href).href;
  pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`;

  const task = pdfjs.getDocument({
    data: new Uint8Array(buf),
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
    isEvalSupported: false,
    enableScripting: false,
  });
  let cancelledByUser = false;
  task.onPassword = (update, reason) => {
    const again = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
    const pw = window.prompt(again ? 'Nesprávné heslo. Zadejte heslo k PDF:' : 'PDF je chráněno heslem. Zadejte heslo:');
    if (pw === null) { cancelledByUser = true; task.destroy(); return; }
    update(pw);
  };
  let pdf;
  try { pdf = await task.promise; }
  catch (e) { if (cancelledByUser) throw new Error('Otevření zrušeno – PDF je chráněno heslem.'); throw e; }

  const n = pdf.numPages;
  const first = await pdf.getPage(1);
  const v1 = first.getViewport({ scale: 1 });
  first.cleanup();

  const root = el('div', { class: 'content pdf' });
  const pages = [];
  for (let i = 0; i < n; i++) {
    const div = el('div', { class: 'page' }, el('div', { class: 'ph', text: String(i + 1) }));
    root.append(div);
    pages.push({ div, ratio: v1.height / v1.width, visible: false, rendered: false, renderedW: 0, busy: false, dirty: false, task: null });
  }
  stage.append(root);

  let cssW = 600;
  let rerenderTimer = 0;
  let destroyed = false;

  const sizePage = (p) => {
    p.div.style.width = `${cssW}px`;
    p.div.style.height = `${Math.round(cssW * p.ratio)}px`;
  };

  async function renderPage(idx) {
    const p = pages[idx];
    if (destroyed) return;
    if (p.busy) { p.dirty = true; return; }
    p.busy = true;
    try {
      const page = await pdf.getPage(idx + 1);
      const nat = page.getViewport({ scale: 1 });
      p.ratio = nat.height / nat.width;
      const width = cssW;
      sizePage(p);
      const cssScale = width / nat.width;
      let out = Math.min(window.devicePixelRatio || 1, 2.5);
      let vp = page.getViewport({ scale: cssScale * out });
      const MAX_PX = 16e6; // limit paměti canvasu (iOS ~16,7 M px)
      if (vp.width * vp.height > MAX_PX) {
        out *= Math.sqrt(MAX_PX / (vp.width * vp.height));
        vp = page.getViewport({ scale: cssScale * out });
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      p.task = page.render({ canvas, viewport: vp });
      await p.task.promise;
      p.task = null;
      if (destroyed) return;
      if (p.visible) {
        p.div.replaceChildren(canvas);
        p.rendered = true;
        p.renderedW = width;
      }
      page.cleanup();
    } catch (e) {
      if (!(e && e.name === 'RenderingCancelledException')) console.warn('Vykreslení strany selhalo', e);
    } finally {
      p.busy = false;
      if (p.dirty) { p.dirty = false; if (p.visible && p.renderedW !== cssW) renderPage(idx); }
    }
  }

  function release(p) {
    if (p.task) { try { p.task.cancel(); } catch (e) { /* nic */ } p.task = null; }
    if (p.rendered) {
      p.div.replaceChildren(el('div', { class: 'ph', text: String(pages.indexOf(p) + 1) }));
      p.rendered = false;
      p.renderedW = 0;
    }
  }

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const idx = pages.findIndex((p) => p.div === e.target);
      const p = pages[idx];
      p.visible = e.isIntersecting;
      if (p.visible) { if (!p.rendered || p.renderedW !== cssW) renderPage(idx); }
      else release(p);
    }
  }, { root: stage, rootMargin: '120% 0px 120% 0px' });
  pages.forEach((p) => io.observe(p.div));

  const refreshVisible = () => {
    pages.forEach((p, i) => { if (p.visible && p.renderedW !== cssW) renderPage(i); });
  };

  return {
    root,
    pages: n,
    unit: ['strana', 'strany', 'stran'],
    canInvert: true,
    pageEls: () => pages.map((p) => p.div),
    layout(zoom) {
      const fit = Math.min(Math.max(stage.clientWidth - 16, 120), 940);
      cssW = Math.round(fit * zoom);
      pages.forEach(sizePage);
      clearTimeout(rerenderTimer);
      rerenderTimer = setTimeout(refreshVisible, 160);
    },
    destroy() {
      destroyed = true;
      clearTimeout(rerenderTimer);
      io.disconnect();
      pages.forEach((p) => { if (p.task) { try { p.task.cancel(); } catch (e) { /* nic */ } } });
      try { task.destroy(); } catch (e) { /* nic */ }
    },
  };
}

/* ---------- DOCX ---------- */
async function openDocx({ buf, stage }) {
  await loadScript('vendor/jszip.min.js');
  await loadScript('vendor/docx-preview.min.js');
  const root = el('div', { class: 'content docx-holder' });
  const styles = el('div');
  const body = el('div');
  root.append(styles, body);
  stage.append(root);

  await window.docx.renderAsync(buf, body, styles, {
    className: 'docx',
    inWrapper: true,
    breakPages: true,
    ignoreLastRenderedPageBreak: false,
    useBase64URL: true,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
  });
  await nextFrame();

  const sections = () => Array.from(body.querySelectorAll('section.docx'));
  root.style.zoom = '1';
  const natW = Math.max(300, ...sections().map((s) => s.offsetWidth)) + 16;

  return {
    root,
    pages: Math.max(1, sections().length),
    unit: ['strana', 'strany', 'stran'],
    canInvert: true,
    pageEls: sections,
    layout(zoom) {
      const fit = Math.min(stage.clientWidth / natW, 1.3);
      root.style.zoom = String(fit * zoom);
    },
    destroy() { root.remove(); },
  };
}

/* ---------- PPTX ---------- */
async function openPptx({ buf, stage }) {
  const root = el('div', { class: 'content pptx-holder' });
  stage.append(root);
  const SLIDE_W = 960;

  try {
    await loadScript('vendor/pptx-preview.umd.js');
    const host = el('div');
    root.append(host);
    const previewer = window.pptxPreview.init(host, { width: SLIDE_W, height: Math.round(SLIDE_W * 9 / 16), mode: 'list' });
    await previewer.preview(buf.slice(0));
    await nextFrame();
    const slides = () => Array.from(host.querySelectorAll('.pptx-preview-slide-wrapper'));
    if (!slides().length) throw new Error('Žádné snímky');
    root.style.zoom = '1';
    return {
      root,
      pages: slides().length,
      unit: ['snímek', 'snímky', 'snímků'],
      canInvert: true,
      pageEls: slides,
      layout(zoom) {
        // „Přizpůsobit“ = celý snímek se vejde na šířku i na výšku okna (na mobilu rozhoduje šířka)
        root.style.zoom = '1';
        const list = slides();
        const w = Math.max(300, ...list.map((s) => s.offsetWidth)) + 16;
        const h = Math.max(200, ...list.map((s) => s.offsetHeight)) + 22;
        const fit = Math.min(stage.clientWidth / w, stage.clientHeight / h, 1.4);
        root.style.zoom = String(fit * zoom);
      },
      destroy() { try { previewer.destroy(); } catch (e) { /* nic */ } root.remove(); },
    };
  } catch (err) {
    console.warn('Plné vykreslení PPTX selhalo, přepínám na textový náhled:', err);
    root.remove();
    return openPptxTextOnly({ buf, stage });
  }
}

/** Záložní zobrazení: jen text snímků (když plné vykreslení selže). */
async function openPptxTextOnly({ buf, stage }) {
  await loadScript('vendor/jszip.min.js');
  const zip = await window.JSZip.loadAsync(buf);
  const num = (s) => parseInt(/(\d+)\.xml$/.exec(s)[1], 10);
  const names = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => num(a) - num(b));
  if (!names.length) throw new Error('Prezentace neobsahuje žádné snímky.');

  const root = el('div', { class: 'content' });
  const wrap = el('div', { class: 'pptx-text' });
  wrap.append(el('div', { class: 'note', text: 'Zjednodušený náhled: zobrazen je pouze text snímků (plné vykreslení se nepodařilo).' }));
  const cards = [];
  for (let i = 0; i < names.length; i++) {
    const xml = await zip.file(names[i]).async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const paras = Array.from(doc.getElementsByTagNameNS('*', 'p'))
      .map((p) => Array.from(p.getElementsByTagNameNS('*', 't')).map((t) => t.textContent).join(''))
      .filter((t) => t.trim());
    const card = el('article', {}, el('h3', { text: `Snímek ${i + 1}` }));
    if (paras.length) paras.forEach((t) => card.append(el('p', { text: t })));
    else card.append(el('p', { class: 'note', text: '(bez textu)' }));
    wrap.append(card);
    cards.push(card);
  }
  root.append(wrap);
  stage.append(root);
  return {
    root,
    pages: cards.length,
    unit: ['snímek', 'snímky', 'snímků'],
    canInvert: false,
    pageEls: () => cards,
    layout(zoom) { root.style.zoom = String(zoom); },
    destroy() { root.remove(); },
  };
}

/* ---------- XLSX / XLS / ODS / CSV ---------- */
async function openSheet({ buf, stage, ext }) {
  await loadScript('vendor/xlsx.full.min.js');
  await loadScript('vendor/purify.min.js');
  const XLSX = window.XLSX;
  let wb;
  if (ext === 'csv' || ext === 'tsv') {
    wb = XLSX.read(decodeText(buf), { type: 'string', cellDates: true, FS: ext === 'tsv' ? '\t' : undefined });
  } else {
    wb = XLSX.read(buf, { type: 'array', cellDates: true });
  }
  const hiddenInfo = (wb.Workbook && wb.Workbook.Sheets) || [];
  const sheets = wb.SheetNames.map((name, i) => ({ name, hidden: !!(hiddenInfo[i] && hiddenInfo[i].Hidden) }))
    .filter((s) => !s.hidden && wb.Sheets[s.name]);
  if (!sheets.length) throw new Error('Sešit neobsahuje žádné viditelné listy.');

  const MAX_ROWS = 3000;
  const MAX_COLS = 80;

  const tabs = el('div', { class: 'sheet-tabs', role: 'tablist' });
  const root = el('div', { class: 'content' });
  const bodyEl = el('div', { class: 'sheet-body' });
  root.append(bodyEl);
  if (sheets.length > 1) stage.append(tabs);
  stage.append(root);

  let current = 0;
  let api;

  function show(i) {
    current = clamp(i, 0, sheets.length - 1);
    const ws = wb.Sheets[sheets[current].name];
    bodyEl.replaceChildren();
    let note = '';
    if (ws['!ref']) {
      const r = XLSX.utils.decode_range(ws['!ref']);
      const rows = r.e.r - r.s.r + 1;
      const cols = r.e.c - r.s.c + 1;
      if (rows > MAX_ROWS || cols > MAX_COLS) {
        if (rows > MAX_ROWS) r.e.r = r.s.r + MAX_ROWS - 1;
        if (cols > MAX_COLS) r.e.c = r.s.c + MAX_COLS - 1;
        ws['!ref'] = XLSX.utils.encode_range(r);
        note = `Zobrazeno je prvních ${Math.min(rows, MAX_ROWS).toLocaleString('cs-CZ')} řádků a ${Math.min(cols, MAX_COLS)} sloupců z ${rows.toLocaleString('cs-CZ')} × ${cols}.`;
      }
      const html = XLSX.utils.sheet_to_html(ws, { header: '', footer: '' });
      const clean = window.DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
      if (note) bodyEl.append(el('p', { class: 'sheet-note', text: note }));
      const holder = el('div');
      holder.innerHTML = clean;
      bodyEl.append(holder);
    } else {
      bodyEl.append(el('p', { class: 'sheet-note', text: 'Tento list je prázdný.' }));
    }
    Array.from(tabs.children).forEach((b, k) => b.setAttribute('aria-selected', String(k === current)));
    stage.scrollTo(0, 0);
    if (api && api.onPage) api.onPage(current + 1);
  }

  sheets.forEach((s, i) => {
    tabs.append(el('button', { type: 'button', role: 'tab', text: s.name, title: s.name, 'aria-selected': 'false', onclick: () => show(i) }));
  });
  show(0);

  api = {
    root,
    pages: sheets.length,
    unit: ['list', 'listy', 'listů'],
    canInvert: false,
    goTo: (n) => show(n - 1),
    onPage: null, // doplní hlavní kód
    layout(zoom) { root.style.zoom = String(zoom); },
    destroy() { tabs.remove(); root.remove(); },
  };
  return api;
}

/* ---------- TXT ---------- */
async function openText({ buf, stage }) {
  const root = el('div', { class: 'content' }, el('pre', { class: 'text-doc', text: decodeText(buf) }));
  stage.append(root);
  return {
    root, pages: 0, unit: null, canInvert: false,
    layout(zoom) { root.style.zoom = String(zoom); },
    destroy() { root.remove(); },
  };
}

/* ---------- Markdown ---------- */
async function openMarkdown({ buf, stage }) {
  await loadScript('vendor/marked.umd.js');
  await loadScript('vendor/purify.min.js');
  const html = window.marked.parse(decodeText(buf), { gfm: true, breaks: false });
  const clean = window.DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
  const article = el('article', { class: 'md-doc' });
  article.innerHTML = clean;
  article.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (!href.startsWith('#')) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
  });
  const root = el('div', { class: 'content' }, article);
  stage.append(root);
  return {
    root, pages: 0, unit: null, canInvert: false,
    layout(zoom) { root.style.zoom = String(zoom); },
    destroy() { root.remove(); },
  };
}

/* ---------- Obrázky ---------- */
async function openImage({ file, buf, stage, ext }) {
  const type = IMG_MIME[ext] || file.type || 'image/png';
  const url = URL.createObjectURL(new Blob([buf], { type }));
  const img = el('img', { alt: file.name, decoding: 'async' });
  const holder = el('div', { class: 'img-holder' }, img);
  const root = el('div', { class: 'content' }, holder);
  try {
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Prohlížeč tento obrázek nedokáže zobrazit (formát může být nepodporovaný, např. HEIC mimo Safari).'));
      img.src = url;
    });
  } catch (e) { URL.revokeObjectURL(url); throw e; }
  stage.append(root);
  const nw = img.naturalWidth || 1;
  const nh = img.naturalHeight || 1;
  return {
    root, pages: 0, unit: null, canInvert: false,
    layout(zoom) {
      const availW = Math.max(100, stage.clientWidth - 16);
      const availH = Math.max(100, stage.clientHeight - 16);
      const fit = Math.min(availW / nw, availH / nh, 4);
      img.style.width = `${Math.max(8, Math.round(nw * fit * zoom))}px`;
      img.style.height = 'auto';
    },
    destroy() { URL.revokeObjectURL(url); root.remove(); },
  };
}

const OPENERS = { pdf: openPdf, docx: openDocx, pptx: openPptx, sheet: openSheet, text: openText, md: openMarkdown, image: openImage };

/* ============================================================
 * Hlavní logika UI
 * ============================================================ */
const stage = $('#stage');
const picker = $('#picker');
const state = { viewer: null, file: null, session: 0, zoom: 1, page: 1, hasHistory: false, open: false };
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 5;

/* ---------- Téma a noční režim ---------- */
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* nic */ } },
};
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const m = $('meta[name="theme-color"]');
  if (m) m.setAttribute('content', theme === 'light' ? '#f4f5f7' : '#0b0d10');
  $('#btn-theme use').setAttribute('href', theme === 'light' ? '#i-moon' : '#i-sun');
}
applyTheme(document.documentElement.getAttribute('data-theme') || 'dark');
$('#btn-theme').addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  applyTheme(next);
  store.set('dv.theme', next);
});

let invertPref = store.get('dv.invert') === '1';
function applyInvert() {
  const v = state.viewer;
  const on = invertPref && v && v.canInvert;
  if (v && v.root) v.root.classList.toggle('invert', !!on);
  const b = $('#btn-invert');
  b.hidden = !(v && v.canInvert);
  b.setAttribute('aria-pressed', String(!!invertPref));
}
$('#btn-invert').addEventListener('click', () => {
  invertPref = !invertPref;
  store.set('dv.invert', invertPref ? '1' : '0');
  applyInvert();
});

/* ---------- Pomocné UI ---------- */
function toast(msg, action) {
  const t = $('#toast');
  t.replaceChildren(el('span', { text: msg }));
  if (action) t.append(el('button', { type: 'button', text: action.label, onclick: () => { t.hidden = true; action.run(); } }));
  t.hidden = false;
  clearTimeout(toast.timer);
  if (!action) toast.timer = setTimeout(() => { t.hidden = true; }, 4500);
}
function busy(text) {
  const l = $('#loading');
  if (text) { $('#loading-text').textContent = text; l.hidden = false; } else l.hidden = true;
}
function showScreen(name) {
  const viewerOn = name === 'viewer';
  $('#home').hidden = viewerOn;
  $('#viewer').hidden = !viewerOn;
  $('#topbar').hidden = !viewerOn;
  if (!viewerOn) $('#toolbar').hidden = true;
  state.open = viewerOn;
}
function setMeta(kindLabel, viewer) {
  let meta = `${kindLabel} · ${fmtSize(state.file.size)}`;
  if (viewer && viewer.pages > 0 && viewer.unit) {
    meta = `${kindLabel} · ${viewer.pages} ${plural(viewer.pages, ...viewer.unit)} · ${fmtSize(state.file.size)}`;
  }
  $('#file-meta').textContent = meta;
}
function setPage(n) {
  const v = state.viewer;
  state.page = n;
  $('#page-input').value = String(n);
  $('#page-total').textContent = `/ ${v ? v.pages : 1}`;
  $('#btn-prev').disabled = n <= 1;
  $('#btn-next').disabled = !v || n >= v.pages;
}
function updateZoomLabel() {
  $('#btn-zoom-fit').textContent = `${Math.round(state.zoom * 100)} %`;
}

/* ---------- Zoom ---------- */
function setZoom(z, cx, cy) {
  const v = state.viewer;
  if (!v) return;
  z = clamp(z, MIN_ZOOM, MAX_ZOOM);
  if (Math.abs(z - state.zoom) < 0.001) return;
  const r = stage.getBoundingClientRect();
  const ax = (cx ?? r.left + r.width / 2) - r.left;
  const ay = (cy ?? r.top + r.height / 2) - r.top;
  const fx = (stage.scrollLeft + ax) / (stage.scrollWidth || 1);
  const fy = (stage.scrollTop + ay) / (stage.scrollHeight || 1);
  state.zoom = z;
  v.layout(z);
  stage.scrollLeft = fx * stage.scrollWidth - ax;
  stage.scrollTop = fy * stage.scrollHeight - ay;
  updateZoomLabel();
}
$('#btn-zoom-in').addEventListener('click', () => setZoom(state.zoom * 1.25));
$('#btn-zoom-out').addEventListener('click', () => setZoom(state.zoom / 1.25));
$('#btn-zoom-fit').addEventListener('click', () => setZoom(1));

// Pinch (zoom dvěma prsty) na dotykových zařízeních
let pinch = null;
let pinchRaf = 0;
const touchDist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
stage.addEventListener('touchstart', (e) => {
  if (e.touches.length === 2) pinch = { d: touchDist(e.touches), z: state.zoom };
}, { passive: true });
stage.addEventListener('touchmove', (e) => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const t = e.touches;
  const z = pinch.z * (touchDist(t) / pinch.d);
  const cx = (t[0].clientX + t[1].clientX) / 2;
  const cy = (t[0].clientY + t[1].clientY) / 2;
  cancelAnimationFrame(pinchRaf);
  pinchRaf = requestAnimationFrame(() => setZoom(z, cx, cy));
}, { passive: false });
stage.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; }, { passive: true });
stage.addEventListener('touchcancel', () => { pinch = null; }, { passive: true });

stage.addEventListener('wheel', (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  setZoom(state.zoom * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
}, { passive: false });
stage.addEventListener('dblclick', (e) => {
  if (e.target.closest('.sheet-tabs')) return;
  setZoom(state.zoom > 1.05 ? 1 : 2, e.clientX, e.clientY);
});

/* ---------- Stránkování ---------- */
function goToPage(n) {
  const v = state.viewer;
  if (!v || !(v.pages > 1)) return;
  n = clamp(Math.round(n) || 1, 1, v.pages);
  if (v.goTo) { v.goTo(n); setPage(n); return; }
  const els = v.pageEls && v.pageEls();
  const target = els && els[n - 1];
  if (!target) return;
  const delta = target.getBoundingClientRect().top - stage.getBoundingClientRect().top;
  stage.scrollTop += delta - 8;
  setPage(n);
}
$('#btn-prev').addEventListener('click', () => goToPage(state.page - 1));
$('#btn-next').addEventListener('click', () => goToPage(state.page + 1));
const pageInput = $('#page-input');
pageInput.addEventListener('focus', () => pageInput.select());
pageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { goToPage(parseInt(pageInput.value, 10)); pageInput.blur(); }
  e.stopPropagation();
});
pageInput.addEventListener('blur', () => setPage(state.page));

let scrollTick = false;
stage.addEventListener('scroll', () => {
  if (scrollTick) return;
  scrollTick = true;
  requestAnimationFrame(() => { scrollTick = false; updateCurrentPage(); });
}, { passive: true });
function updateCurrentPage() {
  const v = state.viewer;
  if (!v || !v.pageEls || !(v.pages > 1)) return;
  const els = v.pageEls();
  if (!els.length) return;
  const sr = stage.getBoundingClientRect();
  const line = sr.top + Math.min(stage.clientHeight * 0.35, 240);
  let lo = 0;
  let hi = els.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (els[mid].getBoundingClientRect().top <= line) lo = mid; else hi = mid - 1;
  }
  if (stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2) lo = els.length - 1;
  if (lo + 1 !== state.page) setPage(lo + 1);
}

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (state.viewer) { state.viewer.layout(state.zoom); updateCurrentPage(); }
  }, 120);
});

/* ---------- Otevření / zavření ---------- */
function destroyViewer() {
  const v = state.viewer;
  state.viewer = null;
  if (v) { try { v.destroy(); } catch (e) { console.warn(e); } }
  stage.replaceChildren();
  stage.scrollTo(0, 0);
}

function showProblem(file, { title, detail, icon = 'i-file' }) {
  destroyViewer();
  $('#toolbar').hidden = true;
  $('#btn-invert').hidden = true;
  const card = el('div', { class: 'problem-card' },
    svgIcon(icon, 'problem-ic'),
    el('h2', { text: title }),
    el('p', { class: 'fname', text: `${file.name} · ${fmtSize(file.size)}` }),
    el('p', { class: 'detail', text: detail }),
    el('div', { class: 'btns' },
      el('button', { class: 'btn primary', type: 'button', onclick: () => shareFile(file) }, svgIcon('i-share'), 'Sdílet / otevřít jinde'),
      el('button', { class: 'btn', type: 'button', onclick: () => downloadFile(file) }, svgIcon('i-download'), 'Stáhnout'),
      el('button', { class: 'btn', type: 'button', onclick: () => picker.click() }, svgIcon('i-folder'), 'Jiný soubor'),
    ),
  );
  stage.append(el('div', { class: 'problem' }, card));
  $('#file-meta').textContent = 'Nelze zobrazit';
}

async function openFile(file) {
  if (!file) return;
  const my = ++state.session;
  destroyViewer();
  state.file = file;
  state.zoom = 1;
  state.page = 1;

  if (!state.open) { showScreen('viewer'); history.pushState({ dv: 1 }, ''); state.hasHistory = true; }
  $('#file-name').textContent = file.name;
  $('#file-meta').textContent = fmtSize(file.size);
  $('#toolbar').hidden = true;
  $('#btn-invert').hidden = true;
  document.title = `${file.name} – Prohlížeč dokumentů`;
  busy('Otevírám…');
  await nextFrame();

  try {
    const buf = await file.arrayBuffer();
    if (my !== state.session) return;
    const det = await detectKind(file, buf);
    if (my !== state.session) return;

    if (!det.kind) {
      busy(null);
      if (det.reason === 'encrypted') {
        showProblem(file, { title: 'Soubor je zašifrovaný nebo poškozený', icon: 'i-lock', detail: 'Dokumenty Office chráněné heslem se v prohlížeči otevřít nedají. Použijte originální aplikaci nebo uložte nechráněnou kopii (PDF / DOCX).' });
      } else if (det.reason === 'legacy') {
        showProblem(file, { title: 'Starší formát není podporován', detail: LEGACY_HINTS[det.ext] || 'Tento starší binární formát Office aplikace nezobrazí. Uložte soubor jako PDF, .docx, .pptx nebo .xlsx.' });
      } else {
        showProblem(file, { title: 'Nepodporovaný typ souboru', detail: LEGACY_HINTS[det.ext] || `Soubory${det.ext ? ` typu .${det.ext}` : ' tohoto typu'} aplikace zobrazit neumí. Můžete je stáhnout nebo otevřít v jiné aplikaci.` });
      }
      return;
    }

    busy(`Vykresluji ${KIND_LABEL[det.kind]}…`);
    const viewer = await OPENERS[det.kind]({ file, buf, stage, ext: det.ext });
    if (my !== state.session) { viewer.destroy(); return; }

    state.viewer = viewer;
    if (viewer.pages !== undefined && 'onPage' in viewer) viewer.onPage = (n) => setPage(n);
    setMeta(KIND_LABEL[det.kind], viewer);
    $('#pager').hidden = !(viewer.pages > 1);
    $('#toolbar').hidden = false;
    applyInvert();
    viewer.layout(1);
    updateZoomLabel();
    setPage(1);
    busy(null);
    stage.focus({ preventScroll: true });
  } catch (err) {
    if (my !== state.session) return;
    console.error(err);
    busy(null);
    showProblem(file, {
      title: 'Soubor se nepodařilo zobrazit',
      icon: 'i-file',
      detail: `Soubor je pravděpodobně poškozený nebo ve variantě formátu, kterou aplikace neumí otevřít. Technický detail: ${err && err.message ? err.message : 'neznámá chyba'}`,
    });
  }
}

function resetToHome() {
  state.session++;
  destroyViewer();
  busy(null);
  state.file = null;
  document.title = 'Prohlížeč dokumentů';
  showScreen('home');
}
function closeFile() {
  if (state.hasHistory && history.state && history.state.dv) history.back();
  else resetToHome();
}
window.addEventListener('popstate', () => {
  state.hasHistory = false;
  if (state.open) resetToHome();
});

$('#btn-close').addEventListener('click', closeFile);
$('#btn-open').addEventListener('click', () => picker.click());
$('#btn-share').addEventListener('click', () => { if (state.file) shareFile(state.file); });

picker.addEventListener('change', () => {
  const files = Array.from(picker.files || []);
  picker.value = '';
  if (files.length) openFile(files[0]);
  if (files.length > 1) toast(`Otevřen první soubor (vybráno ${files.length}).`);
});
const dz = $('#dropzone');
dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picker.click(); } });

/* ---------- Drag & drop ---------- */
let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; $('#dropveil').hidden = false; });
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('#dropveil').hidden = true; });
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('#dropveil').hidden = true;
  const files = Array.from(e.dataTransfer.files || []);
  if (files.length) openFile(files[0]);
  if (files.length > 1) toast(`Otevřen první soubor (přetaženo ${files.length}).`);
});

/* ---------- Klávesové zkratky ---------- */
window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.key === 'o' || e.key === 'O') { picker.click(); return; }
  if (!state.open) return;
  switch (e.key) {
    case 'Escape': closeFile(); break;
    case 'ArrowRight': goToPage(state.page + 1); break;
    case 'ArrowLeft': goToPage(state.page - 1); break;
    case '+': case '=': setZoom(state.zoom * 1.25); break;
    case '-': case '_': setZoom(state.zoom / 1.25); break;
    case '0': setZoom(1); break;
    case 'n': case 'N': if (state.viewer && state.viewer.canInvert) $('#btn-invert').click(); break;
    default: return;
  }
  e.preventDefault();
});

/* ============================================================
 * PWA: instalace, Service Worker, otevření souborů z jiných aplikací
 * ============================================================ */
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  $('#btn-install').hidden = false;
});
$('#btn-install').addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  try { await deferredInstall.userChoice; } catch (e) { /* nic */ }
  deferredInstall = null;
  $('#btn-install').hidden = true;
});
window.addEventListener('appinstalled', () => { $('#btn-install').hidden = true; });

const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (isIOS && !isStandalone) $('#ios-hint').hidden = false;

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      const announceUpdate = (worker) => {
        toast('Je k dispozici nová verze aplikace.', {
          label: 'Obnovit',
          run: () => worker.postMessage('SKIP_WAITING'),
        });
      };
      if (reg.waiting && navigator.serviceWorker.controller) announceUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) announceUpdate(w);
        });
      });
      // Reload jen při AKTUALIZACI (stránka už měla SW). Při první instalaci se nic nenačítá znovu.
      const hadController = !!navigator.serviceWorker.controller;
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloading) return;
        reloading = true;
        location.reload();
      });
      await navigator.serviceWorker.ready;
      $('#offline-status').hidden = false;
    } catch (e) {
      console.warn('Service Worker se nepodařilo zaregistrovat (vyžaduje HTTPS nebo localhost):', e);
    }
  });
}

// Soubor otevřený přes „Otevřít v aplikaci“ (desktopové PWA, file_handlers)
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (params) => {
    if (!params.files || !params.files.length) return;
    try { openFile(await params.files[0].getFile()); } catch (e) { console.warn(e); }
  });
}

// Soubor sdílený z jiné aplikace (Android – Share Target)
async function takeSharedFile() {
  if (!new URLSearchParams(location.search).has('shared')) return;
  history.replaceState(null, '', location.pathname);
  try {
    const cache = await caches.open('docview-inbox');
    const res = await cache.match('inbox-file');
    if (!res) return;
    const blob = await res.blob();
    const name = decodeURIComponent(res.headers.get('X-File-Name') || 'soubor');
    await cache.delete('inbox-file'); // ihned smazat – nic se neukládá
    openFile(new File([blob], name, { type: blob.type }));
  } catch (e) { console.warn('Sdílený soubor se nepodařilo načíst', e); }
}
takeSharedFile();
