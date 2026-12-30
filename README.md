# Board Game Coach — product site

Static website for the Board Game Coach apps, served by GitHub Pages. Plain
HTML, CSS and JavaScript with a tiny zero-dependency Node build step
(`scripts/build.cjs`) that runs automatically on deploy.

| Page | Path |
| --- | --- |
| All games | `/` |
| One game | `/<game-id>/` (go, four-in-a-row, reversi, chess, gomoku, shogi, chinese-chess, nine-mens-morris, dots-and-boxes, mancala, chinese-checkers, checkers, international-draughts, janggi, backgammon, makruk) |
| Privacy policy (all apps) | `/privacy/` |
| Support (all apps) | `/support/` |

## Languages

The apps' 27 languages: English, 简体中文 (`zh-Hans`), 繁體中文 (`zh-Hant`), 日本語 (`ja`),
한국어 (`ko`), `th`, `vi`, `id`, `ms`, `hi`, `mr`, `ta`, `te`, `bn`, `pt-BR`, `es`, `fr`,
`de`, `tr`, `it`, `pl`, `nl`, `ru`, `uk`, `ar`, `fa`, `ur` (the list is `SITE.langNames`).
The page follows the browser's languages (zh-TW / zh-HK / zh-Hant → 繁體中文, other zh →
简体中文, otherwise the base language, so pt-PT → pt-BR and es-MX → es) and falls back to
English. Arabic, Persian and Urdu are laid out right to left (`dir="rtl"`; the CSS uses
`margin-inline-*` / `padding-inline-*`, not left/right). `?lang=<code>` forces a language;
internal links keep it, and the menu in the header sets it. Game names come from the apps
(`packages/app-native/src/i18n/<lang>/about.json` `family`).

## Editing

- **Texts and games:** `assets/content.js` (`window.SITE`) is the single source
  of truth. Every text has all 27 languages (`node --test tests/privacy.test.cjs`
  checks). At deploy time `node scripts/build.cjs` splits `assets/content.js`
  into per-language JSON packs (`_site/assets/i18n/<lang>.json`, ~7–10 KB gzip
  each), pre-renders all 19 pages × 27 languages (`/` for English, `/<lang>/`
  for the other 26) with inlined CSS, canonical/`hreflang` links, Open Graph,
  JSON-LD, `sitemap.xml` and `robots.txt` (base URL defaults to
  `https://utoappia.github.io/Board-Game-Coach_ProductPage/`, override with
  `SITE_URL=...`), and omits the 700 KB `content.js` from `_site/`.
- **Store links:** on iOS every game links only to the hub app, Board Game Coach
  (`hubAppStore`); we market the hub on iOS. A game's own `appStore` (Go, Four in
  a Row, Reversi) stays on the store for its existing users but is not linked, unless
  the game says `"hub": false`. `playStore` adds the Google Play button. The games list
  shows two pills, Apple and Android: green where the game is out, grey where it is
  not yet. A game on neither store shows "Coming soon", or "Planned" with
  `"status": "planned"`.
- **Rendering:** `assets/app.js` fills each page shell (`<body data-page="…">`),
  hydrates pre-rendered English pages without fetching JSON, and swaps in
  `assets/i18n/<lang>.json` for non-English visitors.
- **Look:** `assets/style.css` (light and dark, follows the device).
- **A new game page:** copy `go/index.html` to `<id>/index.html`, change
  `data-game` and the `<title>`, add the game to `SITE.games`, and its icon to
  `assets/icons/<id>.webp` (320×320, from the app's 1024 px icon:
  `cwebp -q 85 -m 6 -resize 320 320 icon.png -o <id>.webp`; or a `tile` character).
- **Privacy policy changes:** edit `SITE.privacy` in all 27 languages and
  update `SITE.privacy.updated`.

## Preview and test locally

```sh
node scripts/build.cjs
node --test tests/privacy.test.cjs
python3 -m http.server -d _site
```

Then open http://localhost:8000 (or `python3 -m http.server` in the repo root
to preview directly against `assets/content.js` without building).
