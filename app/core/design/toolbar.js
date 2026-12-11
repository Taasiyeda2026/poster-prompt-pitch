// Compact editing toolbar: edit, design, send and PDF as four identical icon buttons
// (label stays visible on wide screens), with their wording in the poster language.
(function () {
  'use strict';

  const ICONS = {
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    design: '<circle cx="13.5" cy="6.5" r="1.4"/><circle cx="17.5" cy="10.5" r="1.4"/><circle cx="8.5" cy="7.5" r="1.4"/><circle cx="6.5" cy="12.5" r="1.4"/><path d="M12 22a10 10 0 1 1 10-10c0 2.5-2 3-4 3h-2a2 2 0 0 0-1.4 3.4c.6.7.5 1.6-.1 2.2-.8.8-1.5 1.4-2.5 1.4Z"/>',
    submit: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/>',
  };
  const TEXT = {
    he: { edit: 'עריכה', design: 'עיצוב', submit: 'שליחה', pdf: 'PDF' },
    ar: { edit: 'تحرير', design: 'تصميم', submit: 'إرسال', pdf: 'PDF' },
  };
  const language = () => (new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'he');

  function decorate(control, tool) {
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
  }

  // The send button follows window.posterSubmit, which each editor sets once a poster is open
  // (null while read-only or archived). Saving stays automatic; submitting flushes first.
  let posterSubmit = window.posterSubmit;
  function syncActions() {
    const submit = document.getElementById('poster-submit');
    if (submit) submit.disabled = typeof posterSubmit !== 'function';
  }
  Object.defineProperty(window, 'posterSubmit', {
    configurable: true,
    get: () => posterSubmit,
    set: value => { posterSubmit = value; syncActions(); },
  });

  // Result of a send, kept visible (not inside the fill tab) wherever the user is working.
  function mountStatus() {
    if (document.getElementById('poster-submit-status')) return;
    const status = document.createElement('p');
    status.id = 'poster-submit-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    document.body.append(status);
    let timer = 0;
    new MutationObserver(() => {
      status.classList.remove('is-stale');
      clearTimeout(timer);
      if (status.textContent) timer = setTimeout(() => status.classList.add('is-stale'), 10000);
    }).observe(status, { childList: true, characterData: true, subtree: true });
  }

  function build() {
    const acts = document.querySelector('#toolbar .tb-acts');
    if (!acts || acts.dataset.compact) return;
    acts.dataset.compact = 'true';
    const buttons = [...acts.children].filter(node => node.tagName === 'BUTTON' && node.hasAttribute('onclick'));
    ['edit', 'design'].forEach((tool, index) => {
      if (buttons[index]) decorate(buttons[index], tool);
    });
    // Order, right to left: edit | design | send | PDF.
    const submit = document.createElement('button');
    submit.id = 'poster-submit';
    submit.type = 'button';
    submit.className = 'tbb';
    submit.addEventListener('click', () => window.posterSubmit?.());
    const pdf = document.createElement('button');
    pdf.id = 'poster-pdf';
    pdf.type = 'button';
    pdf.className = 'tbb';
    pdf.addEventListener('click', () => window.producePdf?.());
    decorate(submit, 'submit');
    decorate(pdf, 'pdf');
    (buttons[1] ?? buttons[0])?.after(submit, pdf);
    if (!submit.isConnected) acts.append(submit, pdf);
    mountStatus();
    syncActions();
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
