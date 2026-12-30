/*
 * Board Game Coach — product site renderer.
 *
 * Works in two modes:
 * 1. Built site (_site/, deployed to GitHub Pages):
 *    - English pages live at /, /<game>/, /privacy/, /support/ (data-prerendered="en").
 *      Non-English visitors arriving on these URLs have assets/i18n/<lang>.json fetched
 *      in parallel from the <head> bootstrap.
 *    - Non-English pages live at /<lang>/, /<lang>/<game>/, /<lang>/privacy/, /<lang>/support/
 *      (data-prerendered="<lang>"), rendering with zero JSON fetches.
 *    - Switching the language menu navigates directly to the target language's static URL.
 * 2. Local dev / tests (content.js loaded directly): window.SITE is already present
 *    and the page renders synchronously.
 *
 * Language: ?lang=<code> wins (and is carried along on internal links);
 * otherwise the page's pre-rendered language (for /<lang>/) or browser languages;
 * otherwise English.
 */
(function () {
  'use strict';

  var RTL = ['ar', 'fa', 'ur'];
  var body = document.body;
  var root = body.getAttribute('data-root') || '';
  var assets = body.getAttribute('data-assets');
  if (assets == null) assets = root;
  var page = body.getAttribute('data-page');
  var pagePath = body.getAttribute('data-page-path') || '';
  var prerendered = body.getAttribute('data-prerendered');
  var boot = window.__BGC || null;

  var APPLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.71-3.19-1.73-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.74 2.2 1.1-.04 1.52-.71 2.85-.71s1.7.71 2.87.69c1.18-.02 1.93-1.08 2.66-2.14.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.3-.88-2.29-3.54zM14.18 6.11c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.68.97.07 1.96-.49 2.56-1.23z"/></svg>';
  var PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.6 2.2c-.2.2-.3.6-.3 1v17.6c0 .4.1.8.3 1l9.8-9.8L3.6 2.2zm11.2 11.2 2.9 2.9-11.8 6.7 8.9-9.6zm0-2.8L5.9 1l11.8 6.7-2.9 2.9zm4.9 2.8-2.5 1.4-3.1-3.1 3.1-3.1 2.5 1.4c.7.4.7 1 0 1.4z"/></svg>';
  var ANDROID = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path fill-rule="evenodd" d="M7 9.6a5 5 0 0 1 10 0z M10 7a.75.75 0 1 0 0 .01z M14 7a.75.75 0 1 0 0 .01z"/>' +
    '<path d="M7 10.4h10v6.9a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 17.3z"/>' +
    '<rect x="4.3" y="10.4" width="2" height="6.2" rx="1"/><rect x="17.7" y="10.4" width="2" height="6.2" rx="1"/>' +
    '<rect x="8.9" y="17" width="2" height="4.6" rx="1"/><rect x="13.1" y="17" width="2" height="4.6" rx="1"/>' +
    '<path d="M8.4 2.6 9.7 5M15.6 2.6 14.3 5" stroke="currentColor" stroke-width=".9" stroke-linecap="round"/></svg>';

  /** A browser or ?lang= tag → one of langs: exact code, else Chinese by script/region, else the base language (pt → pt-BR). */
  function normalize(tag, langs) {
    if (!tag) return null;
    var t = String(tag).toLowerCase().replace(/_/g, '-');
    for (var i = 0; i < langs.length; i++) if (langs[i].toLowerCase() === t) return langs[i];
    var base = t.split('-')[0];
    if (base === 'zh') return /hant|-tw|-hk|-mo/.test(t) ? 'zh-Hant' : 'zh-Hans';
    for (var j = 0; j < langs.length; j++) if (langs[j].toLowerCase().split('-')[0] === base) return langs[j];
    return null;
  }

  function browserLang(langs) {
    var prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    for (var i = 0; i < prefs.length; i++) {
      var m = normalize(prefs[i], langs);
      if (m) return m;
    }
    return 'en';
  }

  function detectLang(langs) {
    var params = new URLSearchParams(location.search);
    var forced = null;
    if (params.has('lang')) {
      var raw = params.get('lang');
      forced = langs.indexOf(raw) >= 0 ? raw : normalize(raw, langs);
    }
    return { lang: forced || browserLang(langs), forced: forced };
  }

  function reveal() {
    if (document.documentElement && document.documentElement.classList) {
      document.documentElement.classList.remove('i18n-loading');
    } else if (document.documentElement && document.documentElement.className) {
      document.documentElement.className = document.documentElement.className.replace(/\bi18n-loading\b/g, '').trim();
    }
  }

  function bindLangSelect(lang, langs) {
    var select = document.querySelector('.lang');
    if (!select) return;
    select.value = lang;
    select.addEventListener('change', function () {
      var next = select.value;
      if (prerendered) {
        var target = next === 'en' ? assets + (pagePath || './') : assets + next + '/' + pagePath;
        if (next === 'en' && langs && browserLang(langs) !== 'en') {
          target += '?lang=en';
        }
        location.href = target;
        return;
      }
      var p = new URLSearchParams(location.search);
      p.set('lang', next);
      location.search = p.toString();
    });
  }

  function appendForcedLangToLinks(forced) {
    if (!forced || !document.querySelectorAll) return;
    var links = document.querySelectorAll('a[data-i]');
    var suffix = 'lang=' + encodeURIComponent(forced);
    for (var i = 0; i < links.length; i++) {
      var url = links[i].getAttribute('href');
      if (url && url.indexOf('lang=') < 0) {
        links[i].setAttribute('href', url + (url.indexOf('?') >= 0 ? '&' : '?') + suffix);
      }
    }
  }

  function renderWithSite(S, forcedOpt, langOpt) {
    var LANGS = Object.keys(S.langNames);
    var picked = langOpt ? { lang: langOpt, forced: forcedOpt } : detectLang(LANGS);
    var lang = picked.lang;
    var forced = picked.forced;
    var rtl = RTL.indexOf(lang) >= 0;
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';

    function tr(obj) {
      if (obj == null) return '';
      if (typeof obj === 'string' || Array.isArray(obj)) return obj;
      return obj[lang] != null ? obj[lang] : obj.en;
    }
    var ui = function (key) { return tr(S.ui[key]); };

    /** An internal link, keeping ?lang= when the reader chose a language on non-localized URLs. */
    function href(path) {
      var url = path ? root + path : (root || './');
      return forced ? url + (url.indexOf('?') >= 0 ? '&' : '?') + 'lang=' + encodeURIComponent(forced) : url;
    }
    function esc(s) {
      return String(s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function el(html) {
      var t = document.createElement('template');
      t.innerHTML = html.trim();
      return t.content;
    }

    // ---- Pieces -------------------------------------------------------------
    function icon(game, big, eager) {
      var cls = 'icon' + (big ? ' big' : '');
      if (game.tile) return '<span class="' + cls + ' tile ' + game.id + (big ? ' big' : '') + '" aria-hidden="true">' + game.tile + '</span>';
      var attrs = ' width="320" height="320" decoding="async"';
      if (big) attrs += ' fetchpriority="high"';
      else if (!eager) attrs += ' loading="lazy"';
      return '<img class="' + cls + '" src="' + assets + 'assets/icons/' + game.id + '.webp" alt=""' + attrs + '>';
    }

    function header() {
      var nav = [
        ['', ui('navGames'), 'home'],
        ['support/', ui('navSupport'), 'support'],
        ['privacy/', ui('navPrivacy'), 'privacy'],
      ];
      var links = nav.map(function (n) {
        return '<a data-i="1" href="' + href(n[0]) + '"' + (page === n[2] ? ' aria-current="page"' : '') + '>' + esc(n[1]) + '</a>';
      }).join('');
      var options = LANGS.map(function (l) {
        return '<option value="' + l + '"' + (l === lang ? ' selected' : '') + '>' + esc(S.langNames[l]) + '</option>';
      }).join('');
      return '<header class="site-header"><div class="wrap">' +
        '<a class="brand" data-i="1" href="' + href('') + '"><img src="' + assets + 'assets/owl.webp" alt="" width="36" height="36" decoding="async">' + esc(ui('brand')) + '</a>' +
        '<nav class="nav" aria-label="' + esc(ui('brand')) + '">' + links +
        '<select class="lang" aria-label="' + esc(ui('language')) + '">' + options + '</select></nav>' +
        '</div></header>';
    }

    function footer() {
      return '<footer class="site-footer"><div class="wrap">' +
        '<span>© ' + new Date().getFullYear() + ' ' + esc(ui('brand')) + '</span>' +
        '<nav><a data-i="1" href="' + href('support/') + '">' + esc(ui('navSupport')) + '</a>' +
        '<a data-i="1" href="' + href('privacy/') + '">' + esc(ui('navPrivacy')) + '</a>' +
        '<a href="mailto:' + S.email + '">' + S.email + '</a>' +
        '<a href="' + S.facebook + '" rel="noopener">Facebook</a></nav>' +
        '</div></footer>';
    }

    /**
     * A game's App Store link: the hub app (Board Game Coach, iOS), which holds every game
     * here unless it says "hub": false. iOS is marketed through the hub only; a game's own
     * `appStore` app stays on the store for its existing users and is linked only when the
     * game is not in the hub.
     */
    function appStoreOf(game) {
      return game.hub === false ? game.appStore || null : S.hubAppStore;
    }

    function gameCard(game, idx) {
      var appStore = appStoreOf(game);
      // one pill per store: green when the game is there, grey when it is not yet
      var pill = function (on, svg, name, soon) {
        var label = on ? ui('available') + ': ' + ui(name) : ui(soon);
        return '<span class="badge os-pill ' + (on ? 'live' : 'off') + '" role="img" title="' + esc(label) +
          '" aria-label="' + esc(label) + '">' + svg + '</span>';
      };
      var badge = appStore || game.playStore
        ? '<span class="store-pills">' + pill(!!appStore, APPLE, 'appStore', 'appStoreSoon') +
          pill(!!game.playStore, ANDROID, 'googlePlay', 'playSoon') + '</span>'
        : game.status === 'planned'
          ? '<span class="badge planned">' + esc(ui('planned')) + '</span>'
          : '<span class="badge soon">' + esc(ui('comingSoon')) + '</span>';
      // three rows: name, icon, store pills; first 4 cards are eager for above-the-fold phones
      return '<a class="game-card" data-i="1" href="' + href(game.id + '/') + '"><h3>' + esc(tr(game.name)) + '</h3>' +
        icon(game, false, idx < 4) + badge + '</a>';
    }

    // ---- Pages ----------------------------------------------------------------
    function home() {
      document.title = ui('brand') + ' — ' + ui('heroTitle');
      return '<main class="wrap">' +
        '<section class="hero"><img src="' + assets + 'assets/owl.webp" alt="" width="112" height="112" fetchpriority="high" decoding="async">' +
        '<h1>' + esc(ui('heroTitle')) + '</h1><p>' + esc(ui('heroText')) + '</p></section>' +
        '<h2 class="section-title">' + esc(ui('gamesTitle')) + '</h2>' +
        '<div class="grid">' + S.games.map(gameCard).join('') + '</div>' +
        '<section class="card"><h2>' + esc(ui('whyTitle')) + '</h2><ul class="bullets">' +
        S.benefits.map(function (b) { return '<li>' + esc(tr(b)) + '</li>'; }).join('') +
        '</ul></section></main>';
    }

    function game() {
      var id = body.getAttribute('data-game');
      var g = S.games.filter(function (x) { return x.id === id; })[0];
      if (!g) return '<main class="wrap"><p>Not found.</p></main>';
      document.title = tr(g.name) + ' — ' + ui('brand');
      var stores = '';
      var appStore = appStoreOf(g);
      if (appStore || g.playStore) {
        stores = '<div class="stores">' +
          (appStore ? '<a class="store-btn" href="' + appStore + '" rel="noopener">' + APPLE + esc(ui('appStore')) + '</a>' : '') +
          (g.playStore ? '<a class="store-btn" href="' + g.playStore + '" rel="noopener">' + PLAY + esc(ui('googlePlay')) + '</a>' : '') +
          '</div>';
        if (!appStore) stores += '<p class="soon-note">' + esc(ui('appStoreSoon')) + '</p>';
        else if (!g.playStore) stores += '<p class="soon-note">' + esc(ui('playSoon')) + '</p>';
      } else {
        stores = '<p class="soon-note">' + esc(ui(g.status === 'planned' ? 'plannedLong' : 'comingSoonLong')) + '</p>';
      }
      return '<main class="wrap">' +
        '<section class="game-hero">' + icon(g, true, true) +
        '<div><h1>' + esc(tr(g.name)) + '</h1><p>' + esc(tr(g.tagline)) + '</p>' + stores + '</div></section>' +
        '<section class="card prose"><h2>' + esc(ui('aboutGame').replace('{name}', tr(g.name))) + '</h2><p>' + esc(tr(g.about)) + '</p></section>' +
        '<section class="card"><h2>' + esc(ui('whyTitle')) + '</h2><ul class="bullets">' +
        S.benefits.map(function (b) { return '<li>' + esc(tr(b)) + '</li>'; }).join('') +
        '</ul></section>' +
        '<p><a data-i="1" href="' + href('') + '">' + (rtl ? '→ ' : '← ') + esc(ui('allGames')) + '</a></p></main>';
    }

    /** Privacy / support: sections of { h, p: [paragraphs], list?: [items] } per language. */
    function prose(doc) {
      document.title = tr(doc.title) + ' — ' + ui('brand');
      var sections = tr(doc.sections).map(function (s) {
        return (s.h ? '<h2>' + esc(s.h) + '</h2>' : '') +
          (s.p || []).map(function (p) { return '<p>' + linkify(esc(p)) + '</p>'; }).join('') +
          (s.list ? '<ul class="bullets">' + s.list.map(function (li) { return '<li>' + linkify(esc(li)) + '</li>'; }).join('') + '</ul>' : '') +
          (s.link ? '<p><a data-i="1" href="' + href(s.link) + '">' + esc(ui(s.link === 'privacy/' ? 'navPrivacy' : 'navSupport')) + (rtl ? ' ←' : ' →') + '</a></p>' : '');
      }).join('');
      return '<main class="wrap"><section class="hero" style="padding-bottom:8px"><h1>' + esc(tr(doc.title)) + '</h1>' +
        (doc.updated ? '<p class="meta">' + esc(ui('updated')) + ' ' + esc(tr(doc.updated)) + '</p>' : '') +
        '</section><article class="card prose">' + sections + '</article></main>';
    }
    /** Email addresses and https links in already-escaped text become links. */
    function linkify(s) {
      return s
        .replace(/(https:\/\/[^\s<]+[^\s<.,;:)）。、])/g, function (url) {
          return '<a href="' + url + '" rel="noopener">' + (url.indexOf('facebook.com') >= 0 ? 'Facebook' : url) + '</a>';
        })
        .replace(/([\w.+-]+@[\w-]+\.[\w.]+\w)/g, '<a href="mailto:$1">$1</a>');
    }

    var main = page === 'home' ? home() : page === 'game' ? game() : page === 'privacy' ? prose(S.privacy) : page === 'support' ? prose(S.support) : '';
    body.innerHTML = '';
    body.appendChild(el(header() + main + footer()));
    reveal();
    bindLangSelect(lang, LANGS);
  }

  // ---- Boot -----------------------------------------------------------------
  if (window.SITE) {
    renderWithSite(window.SITE);
    return;
  }

  // Pre-rendered static page with <head> bootstrap (window.__BGC)
  var lang = boot ? boot.l : (prerendered || 'en');
  var forced = boot ? boot.f : null;
  var bootLangs = boot ? boot.L : null;

  if (prerendered && lang === prerendered) {
    if (forced && prerendered === 'en') appendForcedLangToLinks(forced);
    reveal();
    bindLangSelect(lang, bootLangs);
    return;
  }

  var promise = (boot && boot.p) || fetch(assets + 'assets/i18n/' + encodeURIComponent(lang) + '.json').then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  });
  promise.then(function (siteData) {
    renderWithSite(siteData, forced, lang);
  }).catch(function () {
    // Fall back to pre-rendered HTML rather than leaving the page hidden
    var fallback = prerendered || 'en';
    document.documentElement.lang = fallback;
    document.documentElement.dir = RTL.indexOf(fallback) >= 0 ? 'rtl' : 'ltr';
    reveal();
    bindLangSelect(fallback, bootLangs);
  });
})();
