/* The editable layer. Every field the admin publishes is markup first — the
   page still reads correctly with this file blocked, with JavaScript off, and
   before the JSON lands — and this only paints the published values over the
   defaults.

   Two sources, in order:
     1. a draft in localStorage, written by the dashboard's Preview button, so
        Ayush can see a change in the real scene before publishing it;
     2. content.json, committed to the repository by api/content.mjs.

   Text is written with textContent (never innerHTML), and one field is allowed
   to sit beside markup: a lesson title is text followed by its <em> label, so
   the first text node is updated and the label survives. */
(function () {
  var DRAFT = 'kage:content:draft';
  var applied = false;

  function readDraft() {
    try {
      var raw = localStorage.getItem(DRAFT);
      if (!raw) return null;
      var data = JSON.parse(raw);
      return data && typeof data === 'object' ? data : null;
    } catch (e) { return null; }
  }

  function clone(o) {
    var out = {};
    if (!o) return out;
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = o[k];
    return out;
  }

  function setText(el, value) {
    var v = String(value == null ? '' : value);
    if (!v) return;
    var first = el.firstChild;
    /* a title with a label after it keeps the label */
    if (first && first.nodeType === 3 && el.childElementCount) first.nodeValue = v;
    else el.textContent = v;
  }

  /* The hero headline is the one field the engine rewrites: its reveal splits
     each line into .word-mask > .word spans before this file runs, which
     removes the data-cms tag with it. The lines are rebuilt here in the same
     shape the splitter produces, on a line that has already revealed, so the
     published words appear instead of the defaults. */
  var HEADLINE = { 'hero.line1': 0, 'hero.line2': 1, 'hero.line3': 2 };
  function setHeadline(key, text) {
    var idx = HEADLINE[key];
    if (idx == null) return false;
    var line = document.querySelectorAll('.h-hero .mask-line')[idx];
    if (!line) return false;
    var words = String(text).split(/\s+/).filter(Boolean);
    if (!words.length) return false;
    if (line.textContent.replace(/\s+/g, ' ').trim() === words.join(' ')) return true;
    line.setAttribute('aria-label', words.join(' '));
    line.textContent = '';
    for (var i = 0; i < words.length; i++) {
      var mask = document.createElement('span');
      mask.className = 'word-mask';
      mask.setAttribute('aria-hidden', 'true');
      var word = document.createElement('span');
      word.className = 'word';
      word.style.setProperty('--word-delay', (i * 72) + 'ms');
      word.textContent = words[i];
      mask.appendChild(word);
      line.appendChild(mask);
      if (i < words.length - 1) line.appendChild(document.createTextNode(' '));
    }
    return true;
  }

  function headlinePass(copy) {
    var n = 0;
    for (var hk in HEADLINE) {
      if (Object.prototype.hasOwnProperty.call(copy, hk) && copy[hk]) {
        if (setHeadline(hk, copy[hk])) n++;
      }
    }
    return n;
  }

  var lateCopy = null, lateDone = false;
  function latePass(copy) {
    lateCopy = copy;
    if (lateDone) return;
    lateDone = true;
    var again = function () { if (lateCopy) headlinePass(lateCopy); };
    setTimeout(again, 1600);
    setTimeout(again, 4200);
    window.addEventListener('load', function () { setTimeout(again, 700); });
  }

  function apply(data) {
    if (!data) return 0;
    var copy = data.copy || {};
    var n = 0, seen = {};
    var nodes = document.querySelectorAll('[data-cms]');
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute('data-cms');
      seen[key] = true;
      if (Object.prototype.hasOwnProperty.call(copy, key) && copy[key]) {
        setText(nodes[i], copy[key]);
        n++;
      }
    }
    /* Always, not only when the tag is gone: the engine caches each line's
       original text at init and rebuilds the words from that cache after this
       file may already have run, so the lines are set now and once more after
       the reveal has settled. setHeadline is a no-op when the text matches. */
    var hn = headlinePass(copy);
    n += hn;
    latePass(copy);
    var links = document.querySelectorAll('[data-cms-link]');
    for (var j = 0; j < links.length; j++) {
      var lk = links[j].getAttribute('data-cms-link');
      if (Object.prototype.hasOwnProperty.call(copy, lk) && copy[lk]) {
        links[j].setAttribute('href', copy[lk]);
        n++;
      }
    }
    applySettings(data.settings);
    applied = true;
    return n;
  }

  /* The scene builds its buffers before this fetch resolves, so density is a
     draw range on the snowfall that already exists rather than a rebuild. */
  function applySettings(settings) {
    if (!settings) return;
    var snow = settings.snow;
    if (snow == null) return;
    window.KAGE_SNOW = Math.max(0, Math.min(1, Number(snow)));
    var tries = 0;
    (function push() {
      var K = window.__kage;
      var W = K && K.WORLD;
      if (W && W.snow && W.snow.set) { W.snow.set(window.KAGE_SNOW); return; }
      if (tries++ < 24) setTimeout(push, 250);
    })();
  }

  function relayout() {
    /* the copy can change the height of a chapter, and the page's scroll
       markers were measured against the old one */
    if (!applied) return;
    requestAnimationFrame(function () {
      try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    });
  }

  function boot() {
    var draft = readDraft();
    if (draft) {
      if (draft.settings && draft.settings.snow != null)
        window.KAGE_SNOW = Math.max(0, Math.min(1, Number(draft.settings.snow)));
      apply(draft);
      relayout();
      return;
    }
    if (!window.fetch) return;
    fetch('content.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data) return;
        apply(data);
        relayout();
      })
      .catch(function () { /* the markup remains the page */ });
  }

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
