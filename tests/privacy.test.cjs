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
