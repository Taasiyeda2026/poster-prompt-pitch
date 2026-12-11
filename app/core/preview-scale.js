// Shared preview-only sizing for the poster editors.
//
// The poster keeps its 794x1123 source box. The editor only sets a screen-only
// CSS transform scale on #poster (see editor-workspace.css); print, A4 and the
// professional PDF paths force `transform` themselves (editor print CSS and
// core/cloud/poster-print.js), so none of these numbers reach a printed or
// exported poster, and the poster's own layout is never measured while scaled.
(function () {
  'use strict';
  var MOBILE_MAX = 720;        // at or below this width the panel is an overlay
  var POSTER_WIDTH = 794;      // source poster width in CSS px
  var TARGET_SHARE = 0.46;     // poster shown at ~46% of the viewport width
  var MIN_SCALE = 0.4;
  var MAX_SCALE = 1.6;
  var SIDE_PADDING = 14;       // matches --ew-pad-x in editor-workspace.css
  var SCROLLBAR_ALLOWANCE = 17;

  function clamp(low, high, value) { return Math.max(low, Math.min(high, value)); }
  function wrap() { return document.getElementById('wrap'); }

  function panelWidth() {
    var panel = document.getElementById('sp');
    if (!panel || panel.hidden || !document.body.classList.contains('panel-open')) return 0;
    return panel.getBoundingClientRect().width || 0;
  }

  // Scale applied to #poster for the current viewport (display only).
  function compute() {
    var width = window.innerWidth;
    if (width <= MOBILE_MAX) return clamp(0.33, 1, Math.max(260, width - 40) / 824);
    var available = width - panelWidth() - 2 * SIDE_PADDING - SCROLLBAR_ALLOWANCE;
    return clamp(MIN_SCALE, MAX_SCALE, Math.min(width * TARGET_SHARE / POSTER_WIDTH, available / POSTER_WIDTH));
  }

  function apply(poster, scale) {
    poster.style.zoom = '';
    poster.style.setProperty('--ew-scale', String(scale));
  }

  // The poster pane scrolls on its own on desktop widths; on narrow screens the page scrolls.
  function paneScrolls() {
    var pane = wrap();
    return Boolean(pane) && window.getComputedStyle(pane).position === 'fixed';
  }
  function scrollTop() {
    var pane = wrap();
    return paneScrolls() ? pane.scrollTop : window.scrollY;
  }
  function scrollToTop() {
    var pane = wrap();
    if (paneScrolls()) pane.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function refit() {
    if (typeof window.fitPreview === 'function') window.fitPreview();
  }

  // Keep both scroll positions while the 50x70 capture temporarily restyles the page.
  var saved = null;
  function watchCapture() {
    var html = document.documentElement;
    var was = html.classList.contains('poster-professional');
    new MutationObserver(function () {
      var now = html.classList.contains('poster-professional');
      if (now === was) return;
      was = now;
      var pane = wrap(), body = document.querySelector('#sp .spb');
      if (now) {
        saved = { pane: pane ? pane.scrollTop : 0, body: body ? body.scrollTop : 0, page: window.scrollY };
      } else if (saved) {
        var restore = saved;
        saved = null;
        if (pane) pane.scrollTop = restore.pane;
        if (body) body.scrollTop = restore.body;
        window.scrollTo(0, restore.page);
      }
    }).observe(html, { attributes: true, attributeFilter: ['class'] });
  }

  // Answer boxes follow their content: refit with the editor's own fit function when the width changes.
  function refitAnswers() {
    document.querySelectorAll('#fill-list textarea').forEach(function (area) {
      if (typeof area._fit === 'function') area._fit();
    });
  }
  var refitFrame = 0;
  function scheduleRefitAnswers() {
    if (refitFrame) return;
    refitFrame = window.requestAnimationFrame(function () { refitFrame = 0; refitAnswers(); });
  }

  function init() {
    // The panel opening or closing resizes the poster pane: refit straight away.
    new MutationObserver(refit).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    watchCapture();
    window.addEventListener('resize', scheduleRefitAnswers);
  }

  window.PosterPreviewScale = { compute: compute, apply: apply, scrollTop: scrollTop, scrollToTop: scrollToTop, paneScrolls: paneScrolls };
  if (document.body) init();
  else document.addEventListener('DOMContentLoaded', init);
})();
