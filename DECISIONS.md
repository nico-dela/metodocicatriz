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
