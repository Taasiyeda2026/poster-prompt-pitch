// Design tab layout: groups the existing design controls into compact, collapsible sections
// (background, text, colours and opacity, background behind text, logo area). The controls
// themselves, their ids and their behaviour are untouched; they are only moved into sections.
(function () {
  'use strict';

  const TEXT = {
    he: { background: 'בחירת רקע לפוסטר', colors: 'צבעים ושקיפות', glow: 'רקע מאחורי הטקסט', logo: 'עיצוב אזור הלוגואים' },
    ar: { background: 'اختيار خلفية الملصق', colors: 'الألوان والشفافية', glow: 'خلفية خلف النص', logo: 'تصميم منطقة الشعارات' },
  };
  const language = () => (new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'he');
  const G = id => document.getElementById(id);
  const sections = [];

  function between(first, last) {
    const nodes = [];
    for (let node = first; node; node = node.nextElementSibling) {
      nodes.push(node);
      if (node === last) return nodes;
    }
    return [];
  }

  function wrap(key, nodes, open) {
    if (!nodes.length || nodes[0].closest('.ew-section')) return null;
    const section = document.createElement('section');
    section.className = 'dp-section dp-typography ew-section';
    section.dataset.section = key;
    section.dataset.open = String(open);
    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'dp-head';
    head.id = `ew-head-${key}`;
    head.setAttribute('aria-expanded', String(open));
    head.setAttribute('aria-controls', `ew-body-${key}`);
    const title = document.createElement('span');
    title.className = 'dp-head-title';
    head.append(title, Object.assign(document.createElement('span'), { className: 'dp-chevron', textContent: '▾' }));
    const body = document.createElement('div');
    body.className = 'dp-body';
    body.id = `ew-body-${key}`;
    body.setAttribute('role', 'region');
    body.setAttribute('aria-labelledby', head.id);
    body.hidden = !open;
    nodes[0].before(section);
    body.append(...nodes);
    section.append(head, body);
    head.addEventListener('click', () => {
      const expand = body.hidden;
      body.hidden = !expand;
      section.dataset.open = String(expand);
      head.setAttribute('aria-expanded', String(expand));
    });
    sections.push({ key, title });
    return section;
  }

  function build() {
    const tab = G('tab-design');
    if (!tab || tab.dataset.sectioned) return;
    tab.dataset.sectioned = 'true';
    const gallery = G('poster-background-gallery')?.closest('.fg');
    if (gallery) wrap('background', [gallery], true);
    const colorsFirst = G('border-color')?.closest('.fg-c'), colorsLast = G('box-opacity')?.closest('.fg');
    if (colorsFirst && colorsLast) wrap('colors', between(colorsFirst, colorsLast), true);
    const glow = G('design-glow-mount');
    if (glow) wrap('glow', [glow], false);
    const logoFirst = G('logo-frame-show')?.closest('.fg'), logoLast = G('logo-frame-ornament')?.closest('.fg');
    if (logoFirst && logoLast) {
      const heading = logoFirst.previousElementSibling?.classList.contains('st') ? logoFirst.previousElementSibling : null;
      wrap('logo', between(heading || logoFirst, logoLast), false);
    }
    refresh();
  }

  function refresh() {
    const text = TEXT[language()];
    for (const { key, title } of sections) title.textContent = text[key];
  }

  build();
  window.addEventListener('poster:language-changed', refresh);
})();
