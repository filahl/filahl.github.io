# Prohlížeč dokumentů (PWA)

Jednoduchý prohlížeč PDF, DOCX, PPTX, XLSX, TXT, MD a obrázků. Běží **celý v prohlížeči** – soubory se nikam neodesílají ani neukládají. Žádné reklamy, trackery ani externí CDN: všechny knihovny jsou přibalené ve složce `vendor/`, takže po první návštěvě funguje i offline.

## Struktura souborů

```
/                           ← obsah nahrajte do kořene (nebo podsložky) hostingu
├── index.html              rozhraní + přísná CSP (žádná externí spojení)
├── styles.css              tmavý vzhled (výchozí), světlý přepínačem
├── app.js                  logika aplikace a prohlížeče všech formátů
├── theme-init.js           načtení uloženého vzhledu před vykreslením
├── sw.js                   Service Worker (offline, aktualizace, příjem sdílených souborů)
├── manifest.webmanifest    manifest PWA (ikony, file_handlers, share_target)
├── _headers                bezpečnostní hlavičky pro Netlify / Cloudflare Pages (volitelné)
├── icons/
│   ├── favicon.svg
│   ├── icon-192.png
│   ├── icon-512.png
│   ├── icon-maskable-512.png
│   └── apple-touch-icon.png
└── vendor/                 knihovny (lokálně, bez CDN)
    ├── pdfjs/              PDF.js 6.5 (+ cmaps, standard_fonts, wasm, iccs)
    ├── docx-preview.min.js docx-preview 0.4.1
    ├── pptx-preview.umd.js pptx-preview 1.0.7
    ├── xlsx.full.min.js    SheetJS 0.18.5 (xlsx, xls, ods, csv)
    ├── jszip.min.js        JSZip 3.10
    ├── marked.umd.js       marked 18 (Markdown)
    └── purify.min.js       DOMPurify 3.5 (sanitizace Markdownu a tabulek)
```

## Nasazení na vlastní statický hosting

1. Nahrajte **celý obsah složky** (včetně `vendor/` a `icons/`) na hosting. Funguje v kořeni domény i v podsložce (všechny cesty jsou relativní).
2. Hosting musí běžet na **HTTPS** (bez toho se nenainstaluje a nespustí Service Worker; výjimkou je `localhost`).
3. Zkontrolujte MIME typy (většina hostingů je má správně):
   - `.mjs` → `text/javascript` (**důležité pro PDF.js**)
   - `.webmanifest` → `application/manifest+json`
   - `.wasm` → `application/wasm`
4. Doporučeno: `sw.js` a `index.html` posílejte s `Cache-Control: no-cache`. Pro Netlify / Cloudflare Pages to dělá přiložený `_headers`. U nginx:

   ```nginx
   location = /sw.js         { add_header Cache-Control "no-cache"; }
   location = /index.html    { add_header Cache-Control "no-cache"; }
   types { text/javascript mjs; application/manifest+json webmanifest; }
   ```
5. Lokální vyzkoušení: `python3 -m http.server 8000` ve složce a otevřít `http://localhost:8000`.

## Instalace do telefonu

- **Android (Chrome / Edge):** otevřete adresu aplikace → menu ⋮ → **Nainstalovat aplikaci** / **Přidat na plochu** (nebo tlačítko „Nainstalovat aplikaci“ na úvodní obrazovce). Po instalaci se aplikace nabízí i ve sdílení („Sdílet → Dokumenty“), takže lze otevřít přílohu přímo z e‑mailu nebo chatu.
- **iPhone / iPad (Safari):** otevřete adresu → **Sdílet** → **Přidat na plochu**. (V iOS se instaluje jen z Safari.)
- **Desktop (Chrome / Edge):** ikona instalace v adresním řádku. Soubory podporovaných typů lze pak otevírat přes „Otevřít v aplikaci“.

## Aktualizace aplikace

Po úpravě libovolného souboru zvyšte `VERSION` v `sw.js` (např. `v1.0.1`). Zařízení si novou verzi stáhne na pozadí a zobrazí lištu **„Obnovit“** – otevřený dokument se tak nikdy neztratí uprostřed čtení.

## Soukromí

- Soubor se čte přes File API do paměti a po zavření se zahodí. Nepoužívá se `localStorage` ani IndexedDB pro dokumenty; ukládá se jen volba vzhledu a nočního režimu.
- `Content-Security-Policy` v `index.html` povoluje spojení jen na vlastní doménu (`connect-src 'self'`) – aplikace tedy technicky nemůže soubor nikam odeslat. Obrázky z internetu v Markdownu se proto nenačítají (žádné sledovací pixely).
- Jedinou výjimkou je krátká schránka pro soubor sdílený z jiné aplikace (Android „Sdílet do…“): Service Worker ho uloží do cache `docview-inbox`, aplikace ho okamžitě načte a cache smaže.

## Co umí a co ne

| Formát | Podpora |
|---|---|
| PDF | plynulé posouvání, líné vykreslování, zoom, skok na stranu, hesla; bez textové vrstvy (nelze vybírat/hledat text) |
| DOCX / DOCM | věrné vykreslení (docx-preview); stránkuje podle zlomů uložených ve Wordu |
| PPTX / PPSX | vykreslení snímků (pptx-preview); při selhání záložní textový náhled |
| XLSX, XLSM, XLSB, XLS, ODS, CSV, TSV | listy jako záložky, max. 3000 řádků × 80 sloupců na list |
| TXT, LOG, JSON, XML, YAML | text (UTF‑8 / UTF‑16 / Windows‑1250) |
| MD | vykreslení + sanitizace |
| PNG, JPG, GIF, WebP, SVG, AVIF, BMP | obrázky (HEIC jen v Safari) |
| DOC, PPT, RTF, ODT, ODP, Pages, Keynote, zašifrované Office | **nepodporováno** – aplikace to oznámí a nabídne sdílení / stažení |

Ovládání: tlačítka dole, dva prsty = zoom, `Ctrl` + kolečko, klávesy `←` `→` (strany), `+` `−` `0` (zoom), `N` (noční režim dokumentu), `O` (otevřít), `Esc` (zavřít).

## Poznámky

- **SheetJS 0.18.5** je poslední verze na npm; novější (0.20+) se stahují z `cdn.sheetjs.com`. Chcete‑li novější, nahraďte `vendor/xlsx.full.min.js` a zvyšte `VERSION` v `sw.js`.
- Starší prohlížeče / iOS: PDF.js 6 vyžaduje moderní prohlížeč (zhruba 2024+). Pro starší zařízení nahraďte `vendor/pdfjs/pdf.min.mjs` a `pdf.worker.min.mjs` soubory z `pdfjs-dist/legacy/build/`.
- Fonty a cmapy PDF.js se do offline cache doplňují průběžně podle toho, co jste otevřeli; základní PDF fungují offline hned.
- Licence knihoven: PDF.js, docx-preview, SheetJS, DOMPurify – Apache‑2.0; marked – MIT; pptx-preview – ISC; JSZip – MIT.
