# DECISIONS.md

Work-session log. A short entry when closing each non-trivial session — it does not replace git history; it adds the "why" the diff does not tell.

Cursor recovers context via `AGENTS.md`, `CODE_QUALITY.md`, and `.cursorrules`; this file holds the project's decision history.

New entries are in English.

---

## Entry format

```markdown
## YYYY-MM-DD HH:MM:ss — <short title of the change>
- What: <what was done, one line>
- Why: <the design decision or the problem it solved>
- Rejected: <if you considered another option and dropped it, which one and why>
- Pending: <what is left for the next session, if anything>
```

---

<!-- New entries below this line -->

## 2026-12-18 19:40:00 — Instagram icon aligned with the footer legend

- What: in `css/home-critical.css` the `.instagram-link` is now an in-flow flex item of the fixed `footer` (removed `position: fixed; bottom: 0; right: 10px`); the footer spans `left/right` with `justify-content: space-between` and `align-items: center` (was `flex-end` on mobile and landscape). Landscape/short viewports use a 36 px icon (was 26 px). Asset version bumped to `20261218d`.
- Why: the icon was pinned to the viewport corner independently of the legend, so it looked tucked away and sat lower than the text. Measured icon-center vs legend-center delta is 0 px at 365x801, 740x360, 1024x495 and 1440x900; no overlap with the legend or the open button.
- Rejected: moving it into the top nav or centering it under "Mapa de procesos" (the owner asked for it on the same horizontal line as the legend).
- Pending: white icon on very light photos relies on the drop shadow for contrast (same as before). `css/home.css` is not loaded by any page and still has the old `.instagram-link` rules.

## 2026-12-18 19:15:00 — Netlify preview: force `Content-Encoding: identity` on PDFs

- What: added `Content-Encoding = "identity"` to the `/assets/pdfs/*` header rule in `netlify.toml`.
- Why: the Netlify preview (ensayoscicatriz.netlify.app) Brotli-compressed PDFs on plain GETs (`Content-Encoding: br`, only ~1% smaller). PDF.js disables range requests whenever `Content-Encoding` is not `identity`, so it downloaded the whole 25 MB file (one `200`, 6.6 s). After the change, PDF.js on the preview made 16 requests, all `206`, 3.78 MB total, first page rendered in ~3.0 s (cache-busted URL, viewer options; measured while the preview still had the linearized PDFs, so re-measure with the original files). Production (cicatriz.ar, GitHub Pages behind Cloudflare) never compressed PDFs and was unaffected.
- Rejected: `Cache-Control: no-transform` (deployed and tested; Netlify still sent `br`).
- Pending: `netlify.toml` only applies to Netlify; if the host ever changes, re-check that PDFs are served without a `Content-Encoding` header (`curl -sI -H 'Accept-Encoding: br' <pdf-url>` must not show one on a plain GET).

## 2026-12-18 18:45:00 — Faster first PDF load (modal + standalone viewer)

- What: (1) [REVERTED, not in history] losslessly linearized all 20 PDFs in `assets/pdfs/` with `pikepdf` (same names, total size 167.7 -> 167.1 MB). The commit was dropped before reaching `main` because re-committing 20 binaries added ~167 MB to the repo, which was already ~1.2 GB on GitHub (recommended limit: 1 GB); the PDFs in the repo are the original, non-linearized ones; (2) `getDocument({ url, disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144 })` in `js/random-pdf.js` and `js/pdf-loader.js`, so PDF.js fetches only the byte ranges it needs; (3) page 1 renders immediately, pages 2..N are sized placeholders rendered by an `IntersectionObserver` (`rootMargin: 150% 0px`) as they near the viewport; the modal disconnects the observer in `cancelCurrentLoad` and keeps the `pdfLoadGeneration` checks. Extracted `getModalRenderScale` from `renderPageForMobileQuality`. Asset version bumped to `20261218c`. Skill `modern-web-guidance` updated via `npx modern-web-guidance@latest install` (project copy in `.agents/skills/`, `skills-lock.json`).
- Why: on cicatriz.ar the first page of the 22.9 MB "Ensayo" PDF took ~8.5 s: PDFs were not linearized, no range requests were used, and every page was rendered at full size, in sequence, before the loader finished. Cloudflare already answers `Range` with `206`. Locally (range-capable server, with the linearized copies that were later dropped from the repo; non-linearized PDFs still use range requests but need extra requests to read the cross-reference table at the end of the file, so expect smaller gains) the first pages of the 40.5 MB "Maizena Armaduras" now cost ~4.4 MB of range requests instead of the whole file; scrolling to the end fetched ~10.4 MB total and skipped the middle pages. Gozerio (20.6 MB) in the modal: ~4.4 MB for pages 1-2.
- Failure behavior: a lazily rendered page whose range fetch fails shows a short ES/EN message (`.pdf-page-error`) instead of a blank box. A retry on the same document does not work (PDF.js caches the rejected `getPage` promise; verified with injected 503s), so the message asks the user to reopen or reload.
- Rejected: downsampling the heaviest PDFs to 150 dpi (extra quality loss; revisit if first-page time is still too slow on mobile); `content-visibility` (the guide targets DOM layout cost, not PDF.js canvases drawn from JS); `qpdf` (needs sudo; used `pikepdf` in a throwaway venv instead).
- Pending: re-measure on the live site after deploy (baseline: ~8.5 s to first page for the 22.9 MB PDF). Linearizing the PDFs is still an option for a faster first page; do it only when the PDFs are being replaced anyway (`qpdf --linearize in.pdf out.pdf`), so the extra binary history is not paid twice, or after shrinking the repo. Snyk flagged the `modern-web-guidance` skill as "Critical Risk" during install; review https://skills.sh/GoogleChrome/modern-web-guidance/modern-web-guidance/security/snyk, and decide whether to commit `.agents/` and `skills-lock.json`. `pages/pdf-viewer.html` `<link rel="expect">` and the other pending items from the audit entry are unchanged.

## 2026-12-18 18:35:00 — Inline SVG Instagram icon on home

- What: replaced the `instagram-icon.webp` `<img>` in the `index.html` footer link with an inline white-outline SVG (`stroke="currentColor"`), added `aria-label` on the link, and extended the `.instagram-link img` size rules in `css/home-critical.css` to `svg` (48/36/32/26 px) plus a base white colour and `drop-shadow`. Asset version bumped to `20261218b` (`js/home-boot.js` and the `?v=` tags), which also covers the earlier same-day audit changes.
- Why: the old 68x61 raster was blurry at 48 px and on high-density screens, was not square (rendered squashed at 48x48), and cost an extra request. The SVG is sharp at every size.
- Rejected: Instagram brand gradient logo (clashes with the white footer text over the photo backgrounds).
- Pending: `assets/images/instagram-icon.webp` is no longer referenced by `index.html` and can be deleted; `css/home.css` still has unused `.instagram-link img` rules.

## 2026-12-18 18:30:00 — Modern Web Guidance audit (home, bio, PDF viewer)

- What: removed `loading="lazy"` from the above-the-fold `#boton-abrir`; set `fetchPriority = "low"` on the next-visit background preload; added `font-size-adjust: from-font` to the C_tesis `.artist-name` rules (`home-critical.css`, `navigation.css`); enabled cross-document view transitions (`@view-transition`, disabled under `prefers-reduced-motion: reduce`) in `home-critical.css` and `base.css`, with `<link rel="expect" blocking="render">` on `#leyenda-home`, `#site-nav` (new id on the bio `<nav>`) and `#pdf-viewer-title`.
- Why: guides `optimize-image-priority`, `visually-stable-font-fallbacks`, `cross-document-transitions` and `consistent-cross-document-transitions`. All are progressive enhancements; unsupported browsers (e.g. Firefox for view transitions) keep the previous behavior.
- Rejected: an inline language boot script for the EN leyenda (blocked by CSP `script-src 'self'`); switching the theme toggle to the `<meta name="color-scheme">` model from `dark-mode-toggle` (product decision, current toggle works).
- Pending: EN visitors still download the ES leyenda before `main.js` swaps it (fix would be a small synchronous `js/lang-boot.js`); `pages/pdf-viewer.html` does not load `theme.js` — confirm whether intentional; the transition fade was not observable in the embedded test browser, so check it once in desktop Chrome/Safari; bump the `?v=` asset version if `20261218` was already deployed.

## 2026-12-18 18:20:00 — Cache-bust JS/CSS after deploys

- What: added `?v=20261218` to local script/stylesheet tags in `index.html` and `pages/*.html`. `js/home-boot.js` defines `ASSET_VERSION` (exposed as `window.CICATRIZ_ASSET_VERSION`), and the lazy loaders in `home-boot.js`, `random-pdf.js` and `process-graph.js` append it. PDF manifest fetches use `cache: "no-cache"`.
- Why: production (`cicatriz.ar`) is GitHub Pages behind Cloudflare, not Netlify, so `netlify.toml` headers only affect the preview. Cloudflare caches JS for 4 h but HTML/manifest for 10 min, so after the manifest switched from `pdfs` to `processes`, browsers paired an old `random-pdf.js` with the new manifest and got "No hay PDFs disponibles".
- Release step: on every deploy that changes JS/CSS, bump the version in `js/home-boot.js` and in the `?v=` tags of `index.html`, `pages/bio.html` and `pages/pdf-viewer.html` (same value).
- Rejected: purging Cloudflare manually on each deploy (easy to forget, needs dashboard access); content-hashed filenames (needs a build step the project doesn't have).
- Pending: `RenderingCancelledException` from cancelled PDF renders is still logged as an error in `random-pdf.js`.

## 2026-12-18 18:05:00 — Node-graph icon for the process-map toggle

- What: replaced the `☰` glyph on `.pdf-selector-toggle` (PDF modal toolbar) with an inline SVG node graph (4 connected nodes); sizing moved from `font-size` to `svg` width/height, including mobile overrides.
- Why: the button opens the process map (a node graph), and a hamburger implied a plain menu/list.
- Rejected: 3-node layout (reads as a generic "share" icon) and an icon font/CDN (extra dependency).
- Pending: none.

## 2026-09-19 13:35:00 — Fix PDF tap on the map (mobile)

- What: opening the map preloads the PDF stack; tapping a node with `file`, `openNode` waits for `PdfModal` (via `ensurePdfStack` / on-demand load) before opening the modal.
- Why: on mobile there is no hover on the random button, so `PdfModal` never loaded and PDF nodes failed silently; URL nodes kept working with `window.open` / EmbedViewer.
- Rejected: navigate to `pdf-viewer.html` — the in-page modal is already the canonical path.
- Pending: none.

## 2026-09-17 20:27:00 — Web compression of portfolio PDFs

- What: recompressed 7 heavy PDFs with Ghostscript (200 dpi, JPEGQ 85); total ~188 MB → ~147 MB.
- Why: improve PDF.js viewer load time on the Netlify preview without dropping to the `/ebook` preset.
- Rejected: lossless-only compression (barely reduces) and `/ebook` (too aggressive).
- Pending: if more savings are needed on Maizena/Ensayo (~89% of the original), re-run those at 150 dpi.

## 2026-09-17 20:15:00 — Updated PDFs, local fanzines, bio, and Cursor guide

- What: replaced 7 PDFs in `assets/pdfs/`, added 3 fanzines (previously FlipSnack), updated the ES/EN bio, and created `AGENTS.md` / `CODE_QUALITY.md` / `DECISIONS.md` / `MCP_USAGE.md` plus `.cursorrules` / `.cursorignore`.
- Why: the client sent corrected versions of the PDFs and local fanzines; the new bio reflects the completed doctorate and KeyLab; a denylist is needed so Cursor does not index heavy binaries.
- Rejected: keep FlipSnack as a fallback — with a local PDF the in-page viewer is enough.
- Pending: promote `*.from-home` (process-graph / home) to live if the redesign is confirmed; review the Netlify deploy size (~190 MB in new PDFs alone).
