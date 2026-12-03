// Shared pieces of the poster editing toolbar (icon buttons, code + status chip).
const ICONS = {
  back: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  workspace: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  exit: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
};

export function createToolbarKit(t) {
  function setControlLabel(control) {
    const text = t(control.dataset.translationKey);
    const label = control.querySelector('.tb-label');
    if (label) label.textContent = text; else control.textContent = text;
    if (control.classList.contains('tb-icon')) {
      control.title = text;
      control.setAttribute('aria-label', text);
    }
  }

  function iconButton(text, icon, action, parent) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'tb-icon';
    control.dataset.translationKey = text;
    control.dataset.icon = icon;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = ICONS[icon];
    const label = document.createElement('span');
    label.className = 'tb-label';
    control.append(svg, label);
    setControlLabel(control);
    control.addEventListener('click', action);
    parent.append(control);
    return control;
  }

  function statusTone(key) {
    return key === 'שומר...' ? 'saving' : key.startsWith('נשמר') ? 'saved' : 'error';
  }

  function posterIdBox(parent, code) {
    const box = document.createElement('div');
    box.className = 'tb-poster-id';
    const strong = document.createElement('strong');
    strong.textContent = t('קוד הפוסטר') + ': ' + code;
    strong.dataset.posterCode = code;
    const indicator = document.createElement('span');
    indicator.setAttribute('role', 'status');
    box.append(strong, indicator);
    parent.append(box);
    return indicator;
  }

  return { setControlLabel, iconButton, statusTone, posterIdBox };
}
