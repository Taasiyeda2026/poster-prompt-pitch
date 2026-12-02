// Compact editing toolbar: turns the edit and design buttons into icon buttons
// (label stays visible on wide screens) and keeps their wording in the poster language.
(function () {
  'use strict';

  const ICONS = {
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    design: '<circle cx="13.5" cy="6.5" r="1.4"/><circle cx="17.5" cy="10.5" r="1.4"/><circle cx="8.5" cy="7.5" r="1.4"/><circle cx="6.5" cy="12.5" r="1.4"/><path d="M12 22a10 10 0 1 1 10-10c0 2.5-2 3-4 3h-2a2 2 0 0 0-1.4 3.4c.6.7.5 1.6-.1 2.2-.8.8-1.5 1.4-2.5 1.4Z"/>',
  };
  const TEXT = { he: { edit: 'עריכה', design: 'עיצוב' }, ar: { edit: 'تحرير', design: 'تصميم' } };
  const language = () => (new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'he');

  function build() {
    const acts = document.querySelector('#toolbar .tb-acts');
    if (!acts || acts.dataset.compact) return;
    acts.dataset.compact = 'true';
    const buttons = [...acts.children].filter(node => node.tagName === 'BUTTON' && node.hasAttribute('onclick'));
    ['edit', 'design'].forEach((tool, index) => {
      const control = buttons[index];
      if (!control) return;
      control.classList.add('tb-tool');
      control.dataset.tool = tool;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      svg.setAttribute('aria-hidden', 'true');
      svg.innerHTML = ICONS[tool];
      const label = document.createElement('span');
      label.className = 'tb-label';
      control.replaceChildren(svg, label);
    });
    refresh();
  }

  function refresh() {
    const text = TEXT[language()];
    for (const control of document.querySelectorAll('#toolbar .tb-tool')) {
      const value = text[control.dataset.tool];
      control.querySelector('.tb-label').textContent = value;
      control.title = value;
      control.setAttribute('aria-label', value);
    }
    const edit = document.querySelector('#toolbar .tb-tool[data-tool=edit]');
    if (edit) edit.setAttribute('aria-expanded', String(document.body.classList.contains('panel-open')));
  }

  build();
  window.addEventListener('poster:language-changed', refresh);
  new MutationObserver(refresh).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
