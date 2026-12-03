// Blur ("glow") controls for the poster design tab: one row per text area with a
// none / white / black choice and a 0-100% intensity slider.
(function (root) {
  'use strict';

  const isArabic = () => new URLSearchParams(location.search).get('lang') === 'ar';
  const TEXT = {
    he: {
      heading: 'טשטוש מאחורי הטקסט', none: 'ללא', light: 'לבן', dark: 'שחור', intensity: 'עוצמה',
      areas: { title: 'כותרת הפרויקט', desc: 'תיאור הפרויקט', slogan: 'משפט הסיום', logo: 'לוגו' },
      hint: 'הטשטוש רך ומאחורי הטקסט בלבד; הטקסט עצמו נשאר חד.',
    },
    ar: {
      heading: 'تغبيش خلف النص', none: 'بدون', light: 'أبيض', dark: 'أسود', intensity: 'الشدة',
      areas: { title: 'عنوان المشروع', desc: 'وصف المشروع', slogan: 'جملة الختام', logo: 'الشعار' },
      hint: 'التغبيش ناعم وخلف النص فقط؛ يبقى النص نفسه واضحًا.',
    },
  };
  const MODES = ['none', 'light', 'dark'];

  function clampIntensity(value, fallback = 100) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(100, Math.max(0, Math.round(number)));
  }

  // Effective opacity multiplier applied to the blurred shape (0 hides it, 1 is the original look).
  function strength(mode, intensity) {
    return mode === 'none' ? 0 : clampIntensity(intensity) / 100;
  }

  function mount(container, { kinds, getMode, getIntensity, setMode, setIntensity, getNote = () => '' }) {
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
        range.max = '100';
        range.step = '1';
        range.value = String(intensity);
        range.id = `${kind}-glow-intensity`;
        range.setAttribute('aria-label', `${t.intensity}: ${t.areas[kind]}`);
        range.disabled = mode === 'none';
        const output = document.createElement('output');
        output.id = `${kind}-glow-value`;
        output.htmlFor = range.id;
        output.textContent = `${intensity}%`;
        range.addEventListener('input', () => {
          const value = clampIntensity(range.value);
          output.textContent = `${value}%`;
          setIntensity(kind, value);
        });
        slider.append(range, output);
        row.append(label, modes, slider);
        const note = getNote(kind);
        if (note) {
          const hint = document.createElement('p');
          hint.className = 'dp-glow-note';
          hint.textContent = note[lang()] || '';
          row.append(hint);
        }
        section.append(row);
      }
      const hint = document.createElement('p');
      hint.className = 'dp-hint';
      hint.textContent = t.hint;
      section.append(hint);
    }

    window.addEventListener('poster:language-changed', render);
    render();
    return { refresh: render };
  }

  const api = { mount, clampIntensity, strength, MODES };
  root.PosterGlowControls = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
