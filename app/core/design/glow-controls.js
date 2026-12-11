// Background-behind-text ("glow") controls for the poster design tab: one row per text
// area with a none / white / black choice next to its name, and an intensity slider that
// appears only while white or black is chosen. 0-100% is the original range; the project
// title, project description and logo area go one level further (101-125%) for a more
// opaque backing.
(function (root) {
  'use strict';

  const isArabic = () => new URLSearchParams(location.search).get('lang') === 'ar';
  const TEXT = {
    he: {
      heading: 'רקע מאחורי הטקסט', none: 'ללא', light: 'לבן', dark: 'שחור', intensity: 'עוצמה',
      areas: { title: 'כותרת הפרויקט', desc: 'תיאור הפרויקט', slogan: 'משפט הסיום', logo: 'לוגו' },
    },
    ar: {
      heading: 'خلفية خلف النص', none: 'بدون', light: 'أبيض', dark: 'أسود', intensity: 'الشدة',
      areas: { title: 'عنوان المشروع', desc: 'وصف المشروع', slogan: 'جملة الختام', logo: 'الشعار' },
    },
  };
  const MODES = ['none', 'light', 'dark'];

  const EXTENDED_KINDS = ['title', 'desc', 'logo'];
  const MAX_EXTENDED = 125;

  function maxIntensity(kind) {
    return EXTENDED_KINDS.includes(kind) ? MAX_EXTENDED : 100;
  }

  function clampIntensity(value, fallback = 100, max = 100) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(0, Math.round(number)));
  }

  // Effective opacity multiplier applied to the blurred shape (0 hides it, 1 is the original look).
  function strength(mode, intensity) {
    return mode === 'none' ? 0 : Math.min(100, clampIntensity(intensity, 100, MAX_EXTENDED)) / 100;
  }

  // 0 up to the original maximum, then 0..1 over the extra levels: raises the shape's own opacity.
  function boost(mode, intensity) {
    if (mode === 'none') return 0;
    return Math.min(1, Math.max(0, (clampIntensity(intensity, 100, MAX_EXTENDED) - 100) / (MAX_EXTENDED - 100)));
  }

  function mount(container, { kinds, getMode, getIntensity, setMode, setIntensity }) {
    const lang = () => (isArabic() ? 'ar' : 'he');
    const section = document.createElement('section');
    section.className = 'dp-section dp-glow';
    section.id = 'glow-section';
    container.append(section);

    function render() {
      const t = TEXT[lang()];
      section.lang = lang();
      section.replaceChildren();
      const heading = document.createElement('h3');
      heading.className = 'dp-heading';
      heading.textContent = t.heading;
      section.append(heading);
      for (const kind of kinds) {
        const mode = getMode(kind);
        const intensity = getIntensity(kind);
        const row = document.createElement('div');
        row.className = 'dp-glow-row';
        row.dataset.kind = kind;
        const label = document.createElement('div');
        label.className = 'dp-glow-label';
        label.textContent = t.areas[kind];
        const modes = document.createElement('div');
        modes.className = 'dp-glow-modes';
        modes.setAttribute('role', 'group');
        modes.setAttribute('aria-label', `${t.heading}: ${t.areas[kind]}`);
        for (const value of MODES) {
          const button = document.createElement('button');
          button.type = 'button';
          button.id = `${kind}-glow-${value}`;
          button.className = 'dp-glow-mode';
          button.dataset.mode = value;
          button.textContent = t[value];
          button.setAttribute('aria-pressed', String(mode === value));
          button.addEventListener('click', () => { setMode(kind, value); render(); });
          modes.append(button);
        }
        const slider = document.createElement('div');
        slider.className = 'dp-glow-slider';
        const range = document.createElement('input');
        range.type = 'range';
        range.min = '0';
        range.max = String(maxIntensity(kind));
        range.step = '1';
        range.value = String(intensity);
        range.id = `${kind}-glow-intensity`;
        range.setAttribute('aria-label', `${t.intensity}: ${t.areas[kind]}`);
        const output = document.createElement('output');
        output.id = `${kind}-glow-value`;
        output.htmlFor = range.id;
        output.textContent = `${intensity}%`;
        range.addEventListener('input', () => {
          const value = clampIntensity(range.value, 100, maxIntensity(kind));
          output.textContent = `${value}%`;
          setIntensity(kind, value);
        });
        slider.append(range, output);
        const head = document.createElement('div');
        head.className = 'dp-glow-head';
        head.append(label, modes);
        row.append(head);
        if (mode !== 'none') row.append(slider);
        section.append(row);
      }
    }

    window.addEventListener('poster:language-changed', render);
    render();
    return { refresh: render };
  }

  const api = { mount, clampIntensity, strength, boost, maxIntensity, MODES };
  root.PosterGlowControls = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
