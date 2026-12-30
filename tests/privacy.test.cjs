const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const asset = (name) => fs.readFileSync(path.join(__dirname, '..', 'assets', name), 'utf8');
const content = asset('content.js');
const app = asset('app.js');

// Run the site's own language picker, text escaping and link rendering.
function render(page, lang) {
  let html;
  const document = {
    body: {
      getAttribute: (key) => ({ 'data-page': page, 'data-root': '../' })[key],
      appendChild: (fragment) => { html = fragment; },
    },
    documentElement: {},
    createElement: () => ({ get content() { return this.innerHTML; } }),
    querySelector: () => null,
  };
  const context = { document, URLSearchParams, window: {}, location: { search: '?lang=' + lang } };
  vm.runInNewContext(content, context);
  vm.runInNewContext(app, context);
  const source = context.window.SITE[page];
  assert.equal(document.documentElement.lang, lang);
  assert.ok(html.includes('<h1>' + source.title[lang] + '</h1>'));
  assert.equal((html.match(/<h2>/g) || []).length, source.sections[lang].filter((s) => s.h).length);
  assert.doesNotMatch(html, /undefined|\{\{/);
  assert.match(html, /href="mailto:utoappia@gmail\.com"/);
  return html;
}

const LANGS = (() => { const c = { window: {} }; vm.runInNewContext(content, c); return Object.keys(c.window.SITE.langNames); })();

test('every text has all ' + LANGS.length + ' languages', () => {
  const c = { window: {} };
  vm.runInNewContext(content, c);
  const missing = [];
  (function walk(o, p) {
    if (o && typeof o === 'object' && !Array.isArray(o) && 'en' in o && 'ja' in o) {
      for (const l of LANGS) if (o[l] == null || o[l] === '') missing.push(p + ' ' + l);
      return;
    }
    if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], p + '.' + k);
  })(c.window.SITE, 'SITE');
  assert.deepEqual(missing, []);
  assert.equal(LANGS.length, 27);
});

// Right-to-left languages set dir="rtl"; browser tags fall back to the base language.
function pick(search, languages) {
  const document = {
    body: { getAttribute: (key) => ({ 'data-page': 'support', 'data-root': '../' })[key], appendChild() {} },
    documentElement: {},
    createElement: () => ({ get content() { return this.innerHTML; } }),
    querySelector: () => null,
  };
  const context = { document, URLSearchParams, window: {}, location: { search }, navigator: { languages } };
  vm.runInNewContext(content, context);
  vm.runInNewContext(app, context);
  return [document.documentElement.lang, document.documentElement.dir];
}
test('language choice and direction', () => {
  assert.deepEqual(pick('?lang=fa', []), ['fa', 'rtl']);
  assert.deepEqual(pick('?lang=de', []), ['de', 'ltr']);
  assert.deepEqual(pick('', ['pt-PT', 'en']), ['pt-BR', 'ltr']);
  assert.deepEqual(pick('', ['ar-EG']), ['ar', 'rtl']);
  assert.deepEqual(pick('', ['zh-TW']), ['zh-Hant', 'ltr']);
  assert.deepEqual(pick('', ['es_MX']), ['es', 'ltr']);
  assert.deepEqual(pick('', ['sv-SE']), ['en', 'ltr']);
});

for (const lang of LANGS) {
  test('privacy and support in ' + lang, () => {
    const privacy = render('privacy', lang);
    const support = render('support', lang);
    for (const term of ['Utoappia', 'Mancala Coach', 'Cloudflare', 'IP', '14', '10', 'Game Center']) {
      assert.ok(privacy.includes(term), term);
    }
    assert.match(support, /10/);
    assert.ok(support.includes('href="../privacy/?lang=' + lang + '"'));
    if (lang !== 'en') assert.doesNotMatch(privacy + support, /room code|game history|email address/i);
  });
}

// Built _site/ tests: per-language JSON packs, 27-language SSR, SEO tags, sitemap & hydration.
test('build outputs 513 multilingual pages, SEO tags, sitemap, robots.txt, and omits content.js', () => {
  const { build, SITE_URL } = require('../scripts/build.cjs');
  const info = build();
  assert.equal(info.langs, 27);
  assert.equal(info.pages, 19 * 27); // (home + privacy + support + 16 games) × 27 languages

  const siteDir = info.outDir;
  assert.equal(fs.existsSync(path.join(siteDir, 'assets', 'content.js')), false);
  assert.equal(fs.existsSync(path.join(siteDir, 'assets', 'owl.webp')), true);
  assert.equal(fs.existsSync(path.join(siteDir, 'assets', 'app.js')), true);

  // robots.txt & sitemap.xml
  const robots = fs.readFileSync(path.join(siteDir, 'robots.txt'), 'utf8');
  assert.match(robots, new RegExp(`Sitemap: ${SITE_URL}sitemap\\.xml`));
  const sitemap = fs.readFileSync(path.join(siteDir, 'sitemap.xml'), 'utf8');
  assert.equal((sitemap.match(/<url>/g) || []).length, 19 * 27);
  assert.ok(sitemap.includes(`<loc>${SITE_URL}</loc>`));
  assert.ok(sitemap.includes(`<loc>${SITE_URL}ja/go/</loc>`));
  assert.ok(sitemap.includes(`<loc>${SITE_URL}ar/privacy/</loc>`));

  // English home page
  const homeHtml = fs.readFileSync(path.join(siteDir, 'index.html'), 'utf8');
  assert.match(homeHtml, /<html lang="en" dir="ltr">/);
  assert.match(homeHtml, /data-prerendered="en"/);
  assert.ok(homeHtml.includes(`<link rel="canonical" href="${SITE_URL}">`));
  assert.equal((homeHtml.match(/rel="alternate" hreflang="/g) || []).length, 28); // x-default + 27 langs
  assert.ok(homeHtml.includes(`<link rel="alternate" hreflang="x-default" href="${SITE_URL}">`));
  assert.ok(homeHtml.includes(`<link rel="alternate" hreflang="ja" href="${SITE_URL}ja/">`));
  assert.ok(homeHtml.includes(`<meta property="og:image" content="${SITE_URL}assets/apple-touch-icon.png">`));
  assert.match(homeHtml, /<meta name="twitter:card" content="summary">/);
  assert.match(homeHtml, /<link rel="preload" as="image" href="assets\/owl\.webp" fetchpriority="high">/);
  assert.match(homeHtml, /<style>[\s\S]*calc\(50% - 7px\)[\s\S]*<\/style>/);
  assert.match(homeHtml, /<script src="assets\/app\.js\?v=[0-9a-f]{8}" defer><\/script>/);
  assert.doesNotMatch(homeHtml, /content\.js|href="index\.html"/);
  assert.match(homeHtml, /<h1>Classic board games, with a patient coach<\/h1>/);
  assert.equal((homeHtml.match(/<option value="/g) || []).length, 27);
  assert.match(homeHtml, /<option value="en" selected>English<\/option>/);
  assert.match(homeHtml, /<option value="ja">日本語<\/option>/);
  assert.equal((homeHtml.match(/loading="lazy"/g) || []).length, 12);
  assert.doesNotMatch(homeHtml, /owl\.png|assets\/icons\/[^"]+\.jpg/);
  const homeLd = JSON.parse(homeHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(homeLd['@type'], 'WebSite');
  assert.equal(homeLd.url, SITE_URL);

  // English game page (Go)
  const goHtml = fs.readFileSync(path.join(siteDir, 'go', 'index.html'), 'utf8');
  assert.ok(goHtml.includes(`<link rel="canonical" href="${SITE_URL}go/">`));
  assert.ok(goHtml.includes(`<link rel="alternate" hreflang="ja" href="${SITE_URL}ja/go/">`));
  assert.ok(goHtml.includes(`<meta property="og:image" content="${SITE_URL}assets/icons/go.webp">`));
  assert.match(goHtml, /<link rel="preload" as="image" href="\.\.\/assets\/icons\/go\.webp" fetchpriority="high">/);
  assert.match(goHtml, /<h1>Go<\/h1>/);
  assert.equal((goHtml.match(/loading="lazy"/g) || []).length, 0);
  const goLd = JSON.parse(goHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(goLd['@type'], 'MobileApplication');
  assert.equal(goLd.applicationCategory, 'GameApplication');
  assert.equal(goLd.operatingSystem, 'iOS, Android');
  assert.equal(goLd.downloadUrl.length, 2);

  // Non-English static pages (Japanese game page + Arabic RTL home)
  const jaGoHtml = fs.readFileSync(path.join(siteDir, 'ja', 'go', 'index.html'), 'utf8');
  assert.match(jaGoHtml, /<html lang="ja" dir="ltr">/);
  assert.match(jaGoHtml, /data-root="\.\.\/" data-assets="\.\.\/\.\.\/" data-page-path="go\/" data-prerendered="ja"/);
  assert.ok(jaGoHtml.includes(`<link rel="canonical" href="${SITE_URL}ja/go/">`));
  assert.match(jaGoHtml, /<meta property="og:locale" content="ja_JP">/);
  assert.match(jaGoHtml, /<link rel="preload" as="image" href="\.\.\/\.\.\/assets\/icons\/go\.webp" fetchpriority="high">/);
  assert.match(jaGoHtml, /<h1>囲碁<\/h1>/);

  const arHomeHtml = fs.readFileSync(path.join(siteDir, 'ar', 'index.html'), 'utf8');
  assert.match(arHomeHtml, /<html lang="ar" dir="rtl">/);
  assert.match(arHomeHtml, /data-root="" data-assets="\.\.\/" data-page-path="" data-prerendered="ar"/);
  assert.ok(arHomeHtml.includes(`<link rel="canonical" href="${SITE_URL}ar/">`));
  assert.ok(arHomeHtml.includes('الألعاب'));

  // Privacy page has a specific description, not the generic home tagline
  const privHtml = fs.readFileSync(path.join(siteDir, 'privacy', 'index.html'), 'utf8');
  assert.doesNotMatch(privHtml, /<meta name="description" content="Board Game Coach: classic board games/);

  for (const lang of LANGS) {
    const jsonPath = path.join(siteDir, 'assets', 'i18n', `${lang}.json`);
    assert.equal(fs.existsSync(jsonPath), true, `missing ${lang}.json`);
    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    assert.equal(typeof data.ui.heroTitle, 'string');
    assert.equal(Array.isArray(data.privacy.sections), true);
    assert.equal(data.games.length, 16);
  }
});

test('head bootstrap and app.js hydrate pre-rendered pages, swap non-en on /, and switch lang URLs', async () => {
  const siteDir = path.join(__dirname, '..', '_site');
  const homeHtml = fs.readFileSync(path.join(siteDir, 'index.html'), 'utf8');
  const bootScript = homeHtml.match(/<script>(\(function\(\)\{[\s\S]*?\}\)\(\);)<\/script>/)[1];
  const jaGoHtml = fs.readFileSync(path.join(siteDir, 'ja', 'go', 'index.html'), 'utf8');
  const jaGoBoot = jaGoHtml.match(/<script>(\(function\(\)\{[\s\S]*?\}\)\(\);)<\/script>/)[1];

  // 1. English visitor on /: no fetch, stays visible, binds select without rebuilding body
  {
    let fetchCalls = 0;
    let bodyCleared = false;
    let selectValue = null;
    let onChange;
    const location = { search: '', href: '' };
    const document = {
      documentElement: { className: '', lang: 'en', dir: 'ltr' },
      body: {
        getAttribute: (k) => ({ 'data-page': 'home', 'data-root': '', 'data-assets': '', 'data-page-path': '', 'data-prerendered': 'en' })[k],
        set innerHTML(_) { bodyCleared = true; },
        appendChild() { bodyCleared = true; },
      },
      querySelector: () => ({
        get value() { return selectValue; },
        set value(v) { selectValue = v; },
        addEventListener(_, fn) { onChange = fn; },
      }),
      querySelectorAll: () => [],
    };
    const ctx = {
      document,
      URLSearchParams,
      window: {},
      location,
      navigator: { languages: ['en-US'] },
      fetch: () => { fetchCalls++; throw new Error('should not fetch'); },
    };
    vm.runInNewContext(bootScript, ctx);
    vm.runInNewContext(app, ctx);
    assert.equal(fetchCalls, 0);
    assert.equal(bodyCleared, false);
    assert.equal(selectValue, 'en');
    assert.equal(document.documentElement.className, '');
    // Switching to Japanese navigates to static ja/ page
    selectValue = 'ja';
    onChange();
    assert.equal(location.href, 'ja/');
  }

  // 2. English browser landing directly on /ja/go/: stays Japanese with 0 fetches; switching to en goes to ../../go/
  {
    let fetchCalls = 0;
    let selectValue = null;
    let onChange;
    const location = { search: '', href: '' };
    const document = {
      documentElement: { className: '', lang: 'ja', dir: 'ltr' },
      body: {
        getAttribute: (k) => ({ 'data-page': 'game', 'data-root': '../', 'data-assets': '../../', 'data-page-path': 'go/', 'data-prerendered': 'ja' })[k],
      },
      querySelector: () => ({
        get value() { return selectValue; },
        set value(v) { selectValue = v; },
        addEventListener(_, fn) { onChange = fn; },
      }),
      querySelectorAll: () => [],
    };
    const ctx = {
      document,
      URLSearchParams,
      window: {},
      location,
      navigator: { languages: ['en-US'] },
      fetch: () => { fetchCalls++; throw new Error('should not fetch'); },
    };
    vm.runInNewContext(jaGoBoot, ctx);
    vm.runInNewContext(app, ctx);
    assert.equal(fetchCalls, 0);
    assert.equal(document.documentElement.lang, 'ja');
    assert.equal(selectValue, 'ja');
    selectValue = 'en';
    onChange();
    assert.equal(location.href, '../../go/');
  }

  // 3. Japanese browser on /ja/go/ switching to English adds ?lang=en so /go/ won't auto-switch back to ja
  {
    let selectValue = null;
    let onChange;
    const location = { search: '', href: '' };
    const document = {
      documentElement: { className: '', lang: 'ja', dir: 'ltr' },
      body: {
        getAttribute: (k) => ({ 'data-page': 'game', 'data-root': '../', 'data-assets': '../../', 'data-page-path': 'go/', 'data-prerendered': 'ja' })[k],
      },
      querySelector: () => ({
        get value() { return selectValue; },
        set value(v) { selectValue = v; },
        addEventListener(_, fn) { onChange = fn; },
      }),
      querySelectorAll: () => [],
    };
    const ctx = {
      document,
      URLSearchParams,
      window: {},
      location,
      navigator: { languages: ['ja'] },
      fetch: () => { throw new Error('should not fetch'); },
    };
    vm.runInNewContext(jaGoBoot, ctx);
    vm.runInNewContext(app, ctx);
    selectValue = 'en';
    onChange();
    assert.equal(location.href, '../../go/?lang=en');
  }

  // 4. Forced ?lang=en on pre-rendered English page: no fetch, rewrites internal links
  {
    let fetchCalls = 0;
    const links = [{ href: 'go/', getAttribute() { return this.href; }, setAttribute(_, v) { this.href = v; } }];
    const document = {
      documentElement: { className: '', lang: 'en', dir: 'ltr' },
      body: {
        getAttribute: (k) => ({ 'data-page': 'home', 'data-root': '', 'data-assets': '', 'data-page-path': '', 'data-prerendered': 'en' })[k],
      },
      querySelector: () => ({ value: '', addEventListener() {} }),
      querySelectorAll: () => links,
    };
    const ctx = {
      document,
      URLSearchParams,
      window: {},
      location: { search: '?lang=en' },
      navigator: { languages: ['ja'] },
      fetch: () => { fetchCalls++; throw new Error('should not fetch'); },
    };
    vm.runInNewContext(bootScript, ctx);
    vm.runInNewContext(app, ctx);
    assert.equal(fetchCalls, 0);
    assert.equal(links[0].href, 'go/?lang=en');
  }

  // 5. Arabic visitor landing on /: sets dir=rtl, fetches only ar.json, renders Arabic, removes i18n-loading
  {
    const fetched = [];
    let rendered = '';
    const document = {
      documentElement: { className: '', lang: 'en', dir: 'ltr' },
      body: {
        getAttribute: (k) => ({ 'data-page': 'home', 'data-root': '', 'data-assets': '', 'data-page-path': '', 'data-prerendered': 'en' })[k],
        appendChild: (frag) => { rendered = frag; },
      },
      createElement: () => ({ get content() { return this.innerHTML; } }),
      querySelector: () => null,
    };
    const ctx = {
      document,
      URLSearchParams,
      window: {},
      location: { search: '' },
      navigator: { languages: ['ar-EG'] },
      fetch: (url) => {
        fetched.push(url);
        const rel = url.split('?')[0];
        const json = JSON.parse(fs.readFileSync(path.join(siteDir, rel), 'utf8'));
        return Promise.resolve({ ok: true, json: () => Promise.resolve(json) });
      },
    };
    vm.runInNewContext(bootScript, ctx);
    assert.equal(document.documentElement.lang, 'ar');
    assert.equal(document.documentElement.dir, 'rtl');
    assert.equal(document.documentElement.className, 'i18n-loading');
    assert.equal(fetched.length, 1);
    assert.match(fetched[0], /^assets\/i18n\/ar\.json\?v=[0-9a-f]{8}$/);
    vm.runInNewContext(app, ctx);
    await ctx.window.__BGC.p;
    await new Promise((r) => setImmediate(r));
    assert.equal(document.documentElement.className, '');
    assert.ok(rendered.includes('الألعاب'));
    assert.doesNotMatch(rendered, /undefined/);
  }

  // 6. Fetch failure for non-English: falls back gracefully and reveals pre-rendered English page
  {
    const document = {
      documentElement: { className: '', lang: 'en', dir: 'ltr' },
      body: {
        getAttribute: (k) => ({ 'data-page': 'home', 'data-root': '', 'data-assets': '', 'data-page-path': '', 'data-prerendered': 'en' })[k],
      },
      querySelector: () => null,
    };
    const ctx = {
      document,
      URLSearchParams,
      window: {},
      location: { search: '?lang=ja' },
      navigator: { languages: ['ja'] },
      fetch: () => Promise.reject(new Error('offline')),
    };
    vm.runInNewContext(bootScript, ctx);
    assert.equal(document.documentElement.className, 'i18n-loading');
    vm.runInNewContext(app, ctx);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.equal(document.documentElement.className, '');
    assert.equal(document.documentElement.lang, 'en');
    assert.equal(document.documentElement.dir, 'ltr');
  }
});
