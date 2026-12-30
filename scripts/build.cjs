#!/usr/bin/env node
/*
 * Build the deployable static site into _site/ from assets/content.js, assets/app.js
 * and assets/style.css (zero npm dependencies).
 *
 * Mobile speed + SEO:
 * 1. Splits assets/content.js (~700 KB) into per-language JSON packs
 *    (_site/assets/i18n/<lang>.json, ~7-10 KB gzip each) and omits content.js from _site/.
 * 2. Pre-renders all 19 pages × 27 languages (513 static HTML pages):
 *    - English (default / x-default) at /, /<game>/, /privacy/, /support/
 *    - Other 26 languages at /<lang>/, /<lang>/<game>/, /<lang>/privacy/, /<lang>/support/
 *    Each page inlines minified CSS, preloads its hero WebP, and defers app.js.
 * 3. Emits canonical links, 27-language + x-default hreflang links, Open Graph &
 *    Twitter Card tags, MobileApplication / WebSite JSON-LD, robots.txt, and sitemap.xml.
 */
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '_site');
const SITE_URL = (process.env.SITE_URL || 'https://utoappia.github.io/Board-Game-Coach_ProductPage/').replace(/\/?$/, '/');
const RTL = new Set(['ar', 'fa', 'ur']);

const OG_LOCALE = {
  en: 'en_US', 'zh-Hans': 'zh_CN', 'zh-Hant': 'zh_TW', ja: 'ja_JP', ko: 'ko_KR',
  th: 'th_TH', vi: 'vi_VN', id: 'id_ID', ms: 'ms_MY', hi: 'hi_IN', mr: 'mr_IN',
  ta: 'ta_IN', te: 'te_IN', bn: 'bn_BD', 'pt-BR': 'pt_BR', es: 'es_ES', fr: 'fr_FR',
  de: 'de_DE', tr: 'tr_TR', it: 'it_IT', pl: 'pl_PL', nl: 'nl_NL', ru: 'ru_RU',
  uk: 'uk_UA', ar: 'ar_AR', fa: 'fa_IR', ur: 'ur_PK',
};

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function hash8(str) {
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 8);
}

function isLocalizedMap(obj) {
  return obj && typeof obj === 'object' && !Array.isArray(obj) && 'en' in obj && 'ja' in obj;
}

function extractLang(obj, lang, key) {
  if (key === 'langNames') return obj;
  if (isLocalizedMap(obj)) return obj[lang] != null ? obj[lang] : obj.en;
  if (Array.isArray(obj)) return obj.map((item) => extractLang(item, lang));
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const k of Object.keys(obj)) out[k] = extractLang(obj[k], lang, k);
    return out;
  }
  return obj;
}

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;}/g, '}')
    .trim();
}

function escAttr(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function escXml(s) {
  return String(s).replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;' }[c]));
}

function trimDesc(s, max = 160) {
  const clean = String(s || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[.,;:!?，。、]+$/, '') + '…';
}

function firstProseParagraph(doc) {
  for (const s of doc.sections || []) {
    if (s.p && s.p.length) return s.p[0];
  }
  return '';
}

function appStoreOf(site, game) {
  return game.hub === false ? game.appStore || null : site.hubAppStore;
}

/** Run assets/app.js in a sandbox to pre-render a page in `lang` — single source of truth. */
function prerenderPage(appSrc, langSite, { page, root, assets, game, lang }) {
  let rendered = '';
  const document = {
    title: '',
    body: {
      getAttribute: (key) => ({
        'data-page': page,
        'data-root': root,
        'data-assets': assets,
        'data-game': game || null,
        'data-prerendered': null,
      })[key],
      appendChild: (fragment) => { rendered = fragment; },
    },
    documentElement: {},
    createElement: () => ({ get content() { return this.innerHTML; } }),
    querySelector: () => null,
  };
  const context = {
    document,
    URLSearchParams,
    window: { SITE: langSite },
    location: { search: '' },
    navigator: { languages: [lang] },
  };
  vm.runInNewContext(appSrc, context);
  return { title: document.title, bodyHtml: rendered };
}

function makeHeadBootstrap(langs, assetsRoot, i18nHash, pageLang) {
  const autoDetect = pageLang === 'en';
  return '(function(){' +
    'var L=' + JSON.stringify(langs) + ',' +
    'R=["ar","fa","ur"],' +
    'a=' + JSON.stringify(assetsRoot) + ',' +
    'v=' + JSON.stringify(i18nHash) + ',' +
    'P=' + JSON.stringify(pageLang) + ',' +
    'p=new URLSearchParams(location.search),' +
    'q=p.get("lang"),f=null;' +
    'function n(t){' +
      'if(!t)return null;' +
      't=String(t).toLowerCase().replace(/_/g,"-");' +
      'for(var i=0;i<L.length;i++)if(L[i].toLowerCase()===t)return L[i];' +
      'var b=t.split("-")[0];' +
      'if(b==="zh")return/hant|-tw|-hk|-mo/.test(t)?"zh-Hant":"zh-Hans";' +
      'for(var j=0;j<L.length;j++)if(L[j].toLowerCase().split("-")[0]===b)return L[j];' +
      'return null;' +
    '}' +
    'if(q)f=L.indexOf(q)>=0?q:n(q);' +
    'var l=f;' +
    (autoDetect
      ? 'if(!l){var b=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language];for(var i=0;i<b.length&&!l;i++)l=n(b[i]);}'
      : '') +
    'if(!l)l=P;' +
    'var d=document.documentElement;d.lang=l;d.dir=R.indexOf(l)>=0?"rtl":"ltr";' +
    'window.__BGC={l:l,f:f,L:L};' +
    'if(l!==P){' +
      'd.className="i18n-loading";' +
      'var pr=fetch(a+"assets/i18n/"+l+".json?v="+v).then(function(x){if(!x.ok)throw 0;return x.json();});' +
      'pr.catch(function(){});' +
      'window.__BGC.p=pr;' +
    '}' +
  '})();';
}

function pageUrl(lang, pagePath) {
  return lang === 'en' ? SITE_URL + pagePath : SITE_URL + lang + '/' + pagePath;
}

function makeHreflangLinks(langs, pagePath) {
  const lines = [`<link rel="alternate" hreflang="x-default" href="${escAttr(pageUrl('en', pagePath))}">`];
  for (const l of langs) {
    lines.push(`<link rel="alternate" hreflang="${escAttr(l)}" href="${escAttr(pageUrl(l, pagePath))}">`);
  }
  return lines.join('\n');
}

function makeJsonLd(spec, lang, langSite, canonicalUrl, ogImageUrl) {
  let obj;
  if (spec.page === 'home') {
    obj = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: langSite.ui.brand,
      url: canonicalUrl,
      inLanguage: lang,
      description: `${langSite.ui.heroTitle}. ${langSite.ui.heroText}`,
      publisher: {
        '@type': 'Organization',
        name: 'Utoappia',
        url: SITE_URL,
        sameAs: [langSite.facebook, langSite.hubAppStore],
      },
    };
  } else if (spec.page === 'game') {
    const g = langSite.games.find((x) => x.id === spec.game);
    const appStore = appStoreOf(langSite, g);
    const os = [];
    const urls = [];
    if (appStore) { os.push('iOS'); urls.push(appStore); }
    if (g.playStore) { os.push('Android'); urls.push(g.playStore); }
    obj = {
      '@context': 'https://schema.org',
      '@type': 'MobileApplication',
      name: `${g.name} — ${langSite.ui.brand}`,
      description: g.tagline,
      applicationCategory: 'GameApplication',
      inLanguage: lang,
      url: canonicalUrl,
      image: ogImageUrl,
      publisher: {
        '@type': 'Organization',
        name: 'Utoappia',
        url: SITE_URL,
      },
    };
    if (os.length) {
      obj.operatingSystem = os.join(', ');
      obj.offers = { '@type': 'Offer', price: '0', priceCurrency: 'USD' };
      obj.downloadUrl = urls.length === 1 ? urls[0] : urls;
    }
  } else {
    return '';
  }
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/<\//g, '<\\/')}</script>\n`;
}

function buildHtml({
  lang, title, description, root, assets, page, pagePath, game,
  canonicalUrl, hreflangLinks, ogImageUrl, preloadImage, jsonLd,
  css, bootstrap, appHash, bodyHtml,
}) {
  const dir = RTL.has(lang) ? 'rtl' : 'ltr';
  const attrs = [
    `data-page="${escAttr(page)}"`,
    `data-root="${escAttr(root)}"`,
    `data-assets="${escAttr(assets)}"`,
    `data-page-path="${escAttr(pagePath)}"`,
    `data-prerendered="${escAttr(lang)}"`,
  ];
  if (game) attrs.push(`data-game="${escAttr(game)}"`);

  const preloadTag = preloadImage
    ? `<link rel="preload" as="image" href="${escAttr(assets + preloadImage)}" fetchpriority="high">\n`
    : '';
  const ogLocale = OG_LOCALE[lang] || lang.replace('-', '_');

  return '<!doctype html>\n' +
    `<html lang="${escAttr(lang)}" dir="${dir}">\n` +
    '<head>\n' +
    '<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    `<title>${escAttr(title)}</title>\n` +
    `<meta name="description" content="${escAttr(description)}">\n` +
    `<link rel="canonical" href="${escAttr(canonicalUrl)}">\n` +
    `${hreflangLinks}\n` +
    '<meta property="og:type" content="website">\n' +
    '<meta property="og:site_name" content="Board Game Coach">\n' +
    `<meta property="og:title" content="${escAttr(title)}">\n` +
    `<meta property="og:description" content="${escAttr(description)}">\n` +
    `<meta property="og:url" content="${escAttr(canonicalUrl)}">\n` +
    `<meta property="og:locale" content="${escAttr(ogLocale)}">\n` +
    `<meta property="og:image" content="${escAttr(ogImageUrl)}">\n` +
    '<meta name="twitter:card" content="summary">\n' +
    `<meta name="twitter:title" content="${escAttr(title)}">\n` +
    `<meta name="twitter:description" content="${escAttr(description)}">\n` +
    `<meta name="twitter:image" content="${escAttr(ogImageUrl)}">\n` +
    `<link rel="icon" href="${escAttr(assets)}assets/favicon.png">\n` +
    `<link rel="apple-touch-icon" href="${escAttr(assets)}assets/apple-touch-icon.png">\n` +
    preloadTag +
    jsonLd +
    `<style>${css}</style>\n` +
    `<script>${bootstrap}</script>\n` +
    `<script src="${escAttr(assets)}assets/app.js?v=${appHash}" defer></script>\n` +
    '</head>\n' +
    `<body ${attrs.join(' ')}>\n` +
    bodyHtml + '\n' +
    '</body>\n' +
    '</html>\n';
}

function writeOut(rel, content) {
  const full = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function copyOut(rel) {
  const src = path.join(ROOT, rel);
  const dst = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function build() {
  const contentSrc = read('assets/content.js');
  const appSrc = read('assets/app.js');
  const cssSrc = read('assets/style.css');

  const ctx = { window: {} };
  vm.runInNewContext(contentSrc, ctx);
  const SITE = ctx.window.SITE;
  const langs = Object.keys(SITE.langNames);

  const i18nHash = hash8(contentSrc);
  const appHash = hash8(appSrc);
  const cssMin = minifyCss(cssSrc);

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  // Static assets (assets/content.js is intentionally NOT copied to _site/)
  copyOut('.nojekyll');
  for (const file of ['assets/favicon.png', 'assets/apple-touch-icon.png', 'assets/owl.webp', 'assets/app.js']) {
    copyOut(file);
  }
  const iconsDir = path.join(ROOT, 'assets/icons');
  for (const file of fs.readdirSync(iconsDir)) {
    if (file.endsWith('.webp')) copyOut(path.join('assets/icons', file));
  }

  // Per-language JSON packs
  const langSites = {};
  for (const lang of langs) {
    const langSite = extractLang(SITE, lang);
    langSites[lang] = langSite;
    writeOut(`assets/i18n/${lang}.json`, JSON.stringify(langSite));
  }

  const pageSpecs = [
    { page: 'home', pagePath: '', depth: 0, preloadImage: 'assets/owl.webp', ogImage: 'assets/apple-touch-icon.png' },
    { page: 'privacy', pagePath: 'privacy/', depth: 1, preloadImage: null, ogImage: 'assets/apple-touch-icon.png' },
    { page: 'support', pagePath: 'support/', depth: 1, preloadImage: null, ogImage: 'assets/apple-touch-icon.png' },
    ...langSites.en.games.map((g) => ({
      page: 'game',
      pagePath: `${g.id}/`,
      depth: 1,
      game: g.id,
      preloadImage: g.tile ? null : `assets/icons/${g.id}.webp`,
      ogImage: g.tile ? 'assets/apple-touch-icon.png' : `assets/icons/${g.id}.webp`,
    })),
  ];

  const hreflangByPage = {};
  for (const spec of pageSpecs) {
    hreflangByPage[spec.pagePath] = makeHreflangLinks(langs, spec.pagePath);
  }

  const sitemapUrls = [];
  const bootCache = {};

  for (const lang of langs) {
    const langSite = langSites[lang];
    const langDepth = lang === 'en' ? 0 : 1;
    const langPrefix = lang === 'en' ? '' : `${lang}/`;

    for (const spec of pageSpecs) {
      const root = '../'.repeat(spec.depth);
      const assets = '../'.repeat(spec.depth + langDepth);
      const bootKey = `${lang}|${assets}`;
      if (!bootCache[bootKey]) {
        bootCache[bootKey] = makeHeadBootstrap(langs, assets, i18nHash, lang);
      }

      const { title, bodyHtml } = prerenderPage(appSrc, langSite, {
        page: spec.page,
        root,
        assets,
        game: spec.game,
        lang,
      });

      let description;
      if (spec.page === 'home') {
        description = trimDesc(`${langSite.ui.brand}: ${langSite.ui.heroTitle}. ${langSite.ui.heroText}`);
      } else if (spec.page === 'game') {
        const g = langSite.games.find((x) => x.id === spec.game);
        description = trimDesc(`${g.name}: ${g.tagline}`);
      } else if (spec.page === 'privacy') {
        description = trimDesc(firstProseParagraph(langSite.privacy));
      } else {
        description = trimDesc(firstProseParagraph(langSite.support));
      }

      const canonicalUrl = pageUrl(lang, spec.pagePath);
      const ogImageUrl = SITE_URL + spec.ogImage;
      const jsonLd = makeJsonLd(spec, lang, langSite, canonicalUrl, ogImageUrl);

      const html = buildHtml({
        lang,
        title,
        description,
        root,
        assets,
        page: spec.page,
        pagePath: spec.pagePath,
        game: spec.game,
        canonicalUrl,
        hreflangLinks: hreflangByPage[spec.pagePath],
        ogImageUrl,
        preloadImage: spec.preloadImage,
        jsonLd,
        css: cssMin,
        bootstrap: bootCache[bootKey],
        appHash,
        bodyHtml,
      });

      writeOut(`${langPrefix}${spec.pagePath}index.html`, html);
      sitemapUrls.push(canonicalUrl);
    }
  }

  // robots.txt & sitemap.xml
  writeOut('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`);
  const sitemapXml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    sitemapUrls.map((u) => `  <url><loc>${escXml(u)}</loc></url>`).join('\n') +
    '\n</urlset>\n';
  writeOut('sitemap.xml', sitemapXml);

  return { langs: langs.length, pages: sitemapUrls.length, outDir: OUT, siteUrl: SITE_URL };
}

if (require.main === module) {
  const info = build();
  console.log(`Built ${info.pages} pages across ${info.langs} languages + sitemap.xml + robots.txt into ${path.relative(ROOT, info.outDir)}/`);
}

module.exports = { build, extractLang, minifyCss, SITE_URL };
