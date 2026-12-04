// Typography panel for the poster design tab. Shared by every poster editor.
// State shape: { poster|title|questions|answers: { font: catalogId|null, weight: 100..900|null } }
(function (root) {
  'use strict';

  const AREAS = ['poster', 'title', 'questions', 'answers'];
  const DEFAULT_FONT = { he: 'heebo', ar: 'tajawal' };
  const isArabic = () => new URLSearchParams(location.search).get('lang') === 'ar';
  const currentLang = () => (isArabic() ? 'ar' : 'he');

  const TEXT = {
    he: {
      heading: 'עיצוב הטקסט', targets: { poster: 'כל הפוסטר', title: 'כותרת הפרויקט', questions: 'כותרות השאלות', answers: 'תוכן התשובות' },
      targetsLabel: 'אזור בפוסטר', fontsLabel: 'בחירת פונט', weightLabel: 'הדגשה', bold: 'מודגש', extraBold: 'מודגש מאוד',
      defaultPoster: 'ברירת מחדל של הפוסטר', defaultInherit: 'כמו שאר הפוסטר', inUse: 'בשימוש', loading: 'טוען פונט…',
      reset: 'איפוס האזור', resetAll: 'איפוס עיצוב הטקסט', none: 'אין פונטים בכתב יד זמינים לשפה זו.',
    },
    ar: {
      heading: 'تنسيق النص', targets: { poster: 'كل الملصق', title: 'عنوان المشروع', questions: 'عناوين الأسئلة', answers: 'محتوى الإجابات' },
      targetsLabel: 'منطقة الملصق', fontsLabel: 'اختيار الخط', weightLabel: 'تمييز النص', bold: 'عريض', extraBold: 'عريض جدًا',
      defaultPoster: 'الخط الافتراضي للملصق', defaultInherit: 'مثل باقي الملصق', inUse: 'قيد الاستخدام', loading: 'جارٍ تحميل الخط…',
      reset: 'إعادة ضبط المنطقة', resetAll: 'إعادة ضبط تنسيق النص', none: 'لا توجد خطوط بخط اليد لهذه اللغة.',
    },
  };

  const FAMILY_SELECTORS = {
    poster: ['#poster', '#poster *'],
    title: ['#poster #poster-project', '#poster #poster-project::placeholder'],
    questions: ['#poster .bq', '#poster .bq *'],
    answers: ['#poster .box textarea', '#poster .box textarea::placeholder', '#poster .box input[type=text]', '#poster .box input[type=text]::placeholder', '#poster .numbered-answer', '#poster .numbered-answer *', '#poster .space-footer-text', '#poster #slogan-output', '#poster #slogan-output *'],
  };
  const WEIGHT_SELECTORS = {
    poster: FAMILY_SELECTORS.poster,
    title: FAMILY_SELECTORS.title,
    questions: FAMILY_SELECTORS.questions,
    answers: ['#poster .box textarea', '#poster .box textarea::placeholder', '#poster .box input[type=text]', '#poster .box input[type=text]::placeholder', '#poster .numbered-answer', '#poster .numbered-answer span', '#poster .space-footer-text', '#poster #slogan-output', '#poster #slogan-output *'],
  };

  function fonts() { return root.PosterFonts; }

  // Style numbers are UI labels only; never change stored font IDs.
  function styleLabel(font, lang) {
    const index = fonts().list(lang).findIndex(item => item.id === font.id);
    return index < 0 ? TEXT[lang].defaultPoster : (lang === 'ar' ? 'النمط ' : 'סגנון ') + (index + 1);
  }

  // Explicit font choices override high-specificity course theme defaults.
  function scopedSelectors(selectors) {
    return selectors.map(selector => selector.replace('#poster', '#poster#poster#poster')).join(',');
  }

  function headingArea(area) { return area === 'title' || area === 'questions'; }

  function headingWeights(font) {
    const available = fonts().weights(font);
    return [700, 800].filter(weight => available.includes(weight));
  }

  function sanitize(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const area of AREAS) {
      const entry = raw[area];
      if (!entry || typeof entry !== 'object') continue;
      const font = typeof entry.font === 'string' && fonts().get(entry.font) ? entry.font : null;
      const weight = Number.isInteger(entry.weight) && entry.weight >= 100 && entry.weight <= 900 ? entry.weight : null;
      if (font || weight) out[area] = { font, weight };
    }
    return out;
  }

  // The font that actually renders an area, honoring the writing language.
  function effectiveFontId(state, area, lang) {
    const usable = id => id && fonts().supports(fonts().get(id), lang);
    const own = area === 'poster' ? null : state[area]?.font;
    if (usable(own)) return own;
    if (usable(state.poster?.font)) return state.poster.font;
    return DEFAULT_FONT[lang];
  }

  function buildCss(state, lang) {
    if (!Object.keys(state).length) return '';
    const rules = ['#poster{font-synthesis:none}'];
    for (const area of AREAS) {
      const entry = state[area];
      if (!entry) continue;
      const fontId = effectiveFontId(state, area, lang);
      const font = fonts().get(fontId);
      if (entry.font && fonts().supports(fonts().get(entry.font), lang)) {
        rules.push(`${scopedSelectors(FAMILY_SELECTORS[area])}{font-family:${fonts().cssFamily(font)}!important}`);
      }
      // New answer font choices have no weight control and use normal weight.
      // Explicit legacy weights remain readable until the user changes that area.
      const weight = entry.weight ?? (area === 'answers' && entry.font && fonts().supports(fonts().get(entry.font), lang) ? 400 : null);
      if (weight) {
        rules.push(`${scopedSelectors(WEIGHT_SELECTORS[area])}{font-weight:${fonts().nearestWeight(font, weight)}!important}`);
      }
    }
    return rules.join('\n');
  }

  function ready(state, lang) {
    const used = { ...state };
    used.default = { font: DEFAULT_FONT[lang], weight: null };
    return fonts().ensureForTypography(used, lang);
  }

  function create({ container, getLang = currentLang, onChange, onLayout, isReadOnly = () => false }) {
    let state = {};
    let target = 'poster';
    let open = false;
    let rendered = false;
    const style = document.createElement('style');
    style.id = 'poster-typography-style';
    document.head.append(style);

    const section = document.createElement('section');
    section.className = 'dp-section dp-typography';
    section.id = 'typography-section';
    container.append(section);

    function copy() { return TEXT[getLang()]; }

    function apply() {
      const lang = getLang();
      style.textContent = buildCss(state, lang);
      onLayout?.();
      return ready(state, lang).then(loaded => { onLayout?.(); return loaded; });
    }

    function commit(next) {
      state = sanitize(next);
      render();
      const loaded = apply();
      onChange?.(getState());
      return loaded;
    }

    function getState() { return JSON.parse(JSON.stringify(state)); }

    function patchTarget(patch) {
      const next = { ...state };
      const merged = { font: null, weight: null, ...next[target], ...patch };
      if (merged.font === null && merged.weight === null) delete next[target];
      else next[target] = merged;
      commit(next);
    }

    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    }

    function fontCard(font, lang) {
      const selected = target === 'poster' ? state.poster?.font === font.id : state[target]?.font === font.id;
      const card = el('button', 'dp-font-card');
      card.type = 'button';
      card.dataset.font = font.id;
      card.setAttribute('aria-pressed', String(selected));
      const family = fonts().cssFamily(font);
      const name = el('span', 'dp-font-name', styleLabel(font, lang));
      name.style.fontFamily = family;
      const sample = el('span', 'dp-font-sample', fonts().sample(lang));
      sample.style.fontFamily = family;
      card.append(name, sample, el('span', 'dp-font-check', '✓'));
      card.addEventListener('click', () => {
        const weight = headingArea(target)
          ? (headingWeights(font).includes(state[target]?.weight) ? state[target].weight : 700)
          : null;
        patchTarget({ font: font.id, weight });
      });
      return card;
    }

    function renderBody() {
      const lang = getLang();
      const t = copy();
      const body = section.querySelector('.dp-body');
      body.replaceChildren();
      const targets = el('div', 'dp-targets');
      targets.setAttribute('role', 'group');
      targets.setAttribute('aria-label', t.targetsLabel);
      for (const area of AREAS) {
        const tab = el('button', 'dp-target', t.targets[area]);
        tab.type = 'button';
        tab.dataset.target = area;
        tab.setAttribute('aria-pressed', String(area === target));
        if (state[area]) tab.dataset.custom = 'true';
        tab.addEventListener('click', () => { target = area; renderBody(); });
        targets.append(tab);
      }
      body.append(targets);

      const effective = fonts().get(effectiveFontId(state, target, lang));
      const status = el('p', 'dp-status');
      const inherited = target !== 'poster' && !state[target]?.font;
      status.textContent = `${t.inUse}: ${styleLabel(effective, lang)}${inherited ? ` · ${t.defaultInherit}` : ''}`;
      status.style.fontFamily = fonts().cssFamily(effective);
      status.setAttribute('role', 'status');
      body.append(status);

      const defaultCard = el('button', 'dp-default', target === 'poster' ? t.defaultPoster : t.defaultInherit);
      defaultCard.type = 'button';
      defaultCard.dataset.font = '';
      defaultCard.setAttribute('aria-pressed', String(!state[target]?.font));
      defaultCard.addEventListener('click', () => patchTarget({ font: null, weight: null }));
      body.append(defaultCard);

      const wrap = el('div', 'dp-group');
      const grid = el('div', 'dp-grid');
      grid.setAttribute('role', 'group');
      grid.setAttribute('aria-label', t.fontsLabel);
      for (const font of fonts().list(lang)) {
        // Only offer real bold-capable faces for headings; keep all body styles.
        if (!headingArea(target) || headingWeights(font).length) grid.append(fontCard(font, lang));
      }
      wrap.append(grid);
      body.append(wrap);

      const headingFont = headingWeights(effective).length ? effective : fonts().get(DEFAULT_FONT[lang]);
      const weights = headingWeights(headingFont);
      if (headingArea(target) && weights.length) {
        const wrap = el('div', 'dp-group');
        wrap.append(el('h4', 'dp-group-title', t.weightLabel));
        const chips = el('div', 'dp-weights');
        chips.setAttribute('role', 'group');
        chips.setAttribute('aria-label', t.weightLabel);
        const current = state[target]?.weight ?? null;
        const make = (value, label) => {
          const chip = el('button', 'dp-weight', label);
          chip.type = 'button';
          chip.dataset.weight = String(value);
          chip.setAttribute('aria-pressed', String(current === value));
          if (value) { chip.style.fontFamily = fonts().cssFamily(headingFont); chip.style.fontWeight = String(value); }
          chip.addEventListener('click', () => patchTarget({
            ...(headingFont.id !== effective.id ? {font: headingFont.id} : {}),
            weight: value,
          }));
          return chip;
        };
        for (const weight of weights) chips.append(make(weight, weight === 700 ? t.bold : t.extraBold));
        wrap.append(chips);
        body.append(wrap);
        fonts().ensure(headingFont.id, weights).then(() => onLayout?.());
      }

      const actions = el('div', 'dp-actions');
      const reset = el('button', 'dp-reset', t.reset);
      reset.type = 'button';
      reset.disabled = !state[target];
      reset.addEventListener('click', () => { const next = { ...state }; delete next[target]; commit(next); });
      const resetAll = el('button', 'dp-reset', t.resetAll);
      resetAll.type = 'button';
      resetAll.disabled = !Object.keys(state).length;
      resetAll.addEventListener('click', () => commit({}));
      actions.append(reset, resetAll);
      body.append(actions);
      for (const font of [...fonts().list(lang), effective]) fonts().ensure(font.id, [400]).then(() => onLayout?.());
    }

    function render() {
      const t = copy();
      section.lang = getLang();
      if (!rendered) {
        const head = el('button', 'dp-head');
        head.type = 'button';
        head.setAttribute('aria-controls', 'typography-body');
        head.append(el('span', 'dp-head-title'), el('span', 'dp-chevron', '▾'));
        head.addEventListener('click', () => {
          open = !open;
          render();
        });
        const body = el('div', 'dp-body');
        body.id = 'typography-body';
        section.append(head, body);
        rendered = true;
      }
      const head = section.querySelector('.dp-head');
      head.querySelector('.dp-head-title').textContent = t.heading;
      head.setAttribute('aria-expanded', String(open));
      section.dataset.open = String(open);
      const body = section.querySelector('.dp-body');
      body.hidden = !open;
      if (open) renderBody();
      else body.replaceChildren();
    }

    window.addEventListener('poster:language-changed', () => { render(); apply(); });
    render();
    return {
      getState,
      setState(raw) { state = sanitize(raw); render(); return apply(); },
      apply,
      ready: () => ready(state, getLang()),
      render,
    };
  }

  const api = { create, sanitize, buildCss, effectiveFontId, styleLabel, headingWeights, DEFAULT_FONT, AREAS };
  root.PosterTypography = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
