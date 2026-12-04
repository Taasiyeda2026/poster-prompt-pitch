// Central poster font catalog and lazy loader, shared by every poster editor.
// Only families whose files are in assets/fonts and whose license permits
// redistribution are listed. Choco and Hafonton "Pil Kahol" are intentionally
// absent: see assets/fonts/README.md.
(function (root) {
  'use strict';

  const baseUrl = (() => {
    try {
      const src = document.currentScript?.src || '';
      return src ? new URL('../../assets/fonts/', src).href : '';
    } catch { return ''; }
  })();

  const WEIGHT_LABELS = {
    he: { 100: 'דק מאוד', 200: 'דק', 300: 'קל', 400: 'רגיל', 500: 'בינוני', 600: 'מודגש למחצה', 700: 'מודגש', 800: 'מודגש מאוד', 900: 'שחור' },
    ar: { 100: 'رفيع جدًا', 200: 'رفيع', 300: 'خفيف', 400: 'عادي', 500: 'متوسط', 600: 'شبه عريض', 700: 'عريض', 800: 'عريض جدًا', 900: 'أسود' },
  };
  const SAMPLES = {
    he: 'כך ייראה הטקסט בפוסטר שלכם',
    ar: 'هكذا سيظهر النص في ملصقكم',
    en: 'The quick brown fox jumps over the lazy dog',
  };
  const CATEGORY_LABELS = {
    he: { print: 'פונטים מודפסים', handwriting: 'פונטים בכתב יד' },
    ar: { print: 'خطوط مطبوعة', handwriting: 'خطوط بخط اليد' },
  };

  const statics = (weights, file) => weights.map(weight => ({ weight, file: file(weight) }));
  const plexNames = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold' };
  const tajawalNames = { 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' };

  // `css: true` means the family is already declared by assets/fonts/heebo.css.
  const FONTS = [
    { id: 'heebo', family: 'Heebo', category: 'print', scripts: ['he'], css: true,
      names: { he: 'Heebo', ar: 'Heebo' }, variable: { file: 'heebo.css', min: 100, max: 900 } },
    { id: 'alef', family: 'Alef', category: 'print', scripts: ['he'],
      names: { he: 'אלף', ar: 'Alef' },
      faces: [{ weight: 400, file: 'Alef-regular.ttf' }, { weight: 700, file: 'Alef-bold.ttf' }] },
    { id: 'arimo', family: 'Arimo', category: 'print', scripts: ['he'],
      names: { he: 'Arimo', ar: 'Arimo' }, variable: { file: 'Arimo-VariableFont_wght.ttf', min: 400, max: 700 } },
    { id: 'rubik', family: 'Rubik', category: 'print', scripts: ['he', 'ar'],
      names: { he: 'Rubik', ar: 'روبيك' }, variable: { file: 'Rubik-VariableFont_wght.ttf', min: 300, max: 900 } },
    { id: 'ibm-plex-sans-hebrew', family: 'IBM Plex Sans Hebrew', category: 'print', scripts: ['he'],
      names: { he: 'IBM Plex Sans Hebrew', ar: 'IBM Plex Sans Hebrew' },
      faces: statics([100, 200, 300, 400, 500, 600, 700], w => `IBMPlexSansHebrew-${plexNames[w]}.ttf`) },
    { id: 'cairo', family: 'Cairo', category: 'print', scripts: ['ar'],
      names: { he: 'Cairo', ar: 'القاهرة' }, variable: { file: 'Cairo-VariableFont_slnt,wght.ttf', min: 200, max: 900 } },
    { id: 'tajawal', family: 'Tajawal', category: 'print', scripts: ['ar'],
      names: { he: 'Tajawal', ar: 'تجوّل' },
      faces: statics([200, 300, 400, 500, 700, 800, 900], w => `Tajawal-${tajawalNames[w]}.ttf`) },
    { id: 'gveret-levin', family: 'Gveret Levin', category: 'handwriting', scripts: ['he'],
      names: { he: 'גברת לוין', ar: 'Gveret Levin' }, faces: [{ weight: 400, file: 'GveretLevin-Regular.ttf' }] },
    { id: 'playpen-sans-hebrew', family: 'Playpen Sans Hebrew', category: 'handwriting', scripts: ['he'],
      names: { he: 'Playpen Sans Hebrew', ar: 'Playpen Sans Hebrew' },
      variable: { file: 'PlaypenSansHebrew-VariableFont_wght.ttf', min: 100, max: 800 } },
    // Latin-only: bundled for English text, never offered for Hebrew or Arabic posters.
    { id: 'lora', family: 'Lora', category: 'print', scripts: ['en'],
      names: { he: 'Lora', ar: 'Lora' }, variable: { file: 'Lora-VariableFont_wght.ttf', min: 400, max: 700 } },
    { id: 'alice', family: 'Alice', category: 'print', scripts: ['en'],
      names: { he: 'Alice', ar: 'Alice' }, faces: [{ weight: 400, file: 'Alice-Regular.ttf' }] },
  ];

  const byId = new Map(FONTS.map(font => [font.id, font]));
  const loads = new Map();

  function normalizeLang(lang) { return lang === 'ar' ? 'ar' : 'he'; }
  function get(id) { return byId.get(id) || null; }
  function supports(font, lang) { return Boolean(font) && font.scripts.includes(normalizeLang(lang)); }
  function list(lang, category) {
    return FONTS.filter(font => supports(font, lang) && (!category || font.category === category));
  }
  function weights(font) {
    if (!font) return [];
    if (font.faces) return font.faces.map(face => face.weight);
    const { min, max } = font.variable;
    return [100, 200, 300, 400, 500, 600, 700, 800, 900].filter(weight => weight >= min && weight <= max);
  }
  function nearestWeight(font, wanted) {
    const available = weights(font);
    if (!available.length) return wanted;
    return available.reduce((best, weight) => Math.abs(weight - wanted) < Math.abs(best - wanted) ? weight : best);
  }
  function displayName(font, lang) { return font.names[normalizeLang(lang)] || font.family; }
  function sample(lang) { return SAMPLES[normalizeLang(lang)]; }
  function weightLabel(weight, lang) { return WEIGHT_LABELS[normalizeLang(lang)][weight] || String(weight); }
  function categoryLabel(category, lang) { return CATEGORY_LABELS[normalizeLang(lang)][category]; }
  function cssFamily(font) { return `'${font.family}',Arial,sans-serif`; }

  function loadFace(font, face) {
    const key = `${font.id}:${face.weight ?? 'v'}`;
    if (loads.has(key)) return loads.get(key);
    let promise;
    if (font.css) {
      promise = document.fonts.load(`${face.weight || 400} 16px '${font.family}'`, SAMPLES.he + SAMPLES.en);
    } else {
      const descriptor = face.weight ? String(face.weight) : `${font.variable.min} ${font.variable.max}`;
      // Tajawal also has CSS-declared faces in the shared and legacy editors.
      // Reuse a matching face instead of creating a duplicate that can leave
      // FontFaceSet.check() false even after the selected font has loaded.
      const existing = [...document.fonts].filter(item =>
        item.family.replace(/^['"]|['"]$/g, '') === font.family &&
        item.weight === descriptor && item.style === 'normal');
      if (existing.length) {
        promise = Promise.all(existing.map(item => item.load()));
      } else {
        const source = new FontFace(font.family, `url("${baseUrl + encodeURIComponent(face.file)}")`, { weight: descriptor, style: 'normal', display: 'swap' });
        document.fonts.add(source);
        promise = source.load();
      }
    }
    promise = promise.then(() => true, () => { loads.delete(key); return false; });
    loads.set(key, promise);
    return promise;
  }

  // Resolves to true when every requested face is available. Loads only what is asked.
  function ensure(id, wantedWeights) {
    const font = get(id);
    if (!font || typeof document === 'undefined' || !document.fonts) return Promise.resolve(false);
    let targets;
    if (font.faces) {
      const wanted = (wantedWeights?.length ? wantedWeights : [400]).map(weight => nearestWeight(font, weight));
      targets = font.faces.filter(face => wanted.includes(face.weight));
    } else targets = [{ weight: null, file: font.variable.file, wantedWeight: nearestWeight(font, wantedWeights?.[0] || 400) }];
    return Promise.all(targets.map(face => loadFace(font, face.weight ? face : { ...face, weight: font.css ? face.wantedWeight : null }))).then(results => results.every(Boolean));
  }

  // Everything the typography settings reference, so a PDF never prints fallback glyphs.
  function ensureForTypography(typography, lang) {
    const used = new Map();
    const add = (id, weight) => {
      const font = get(id);
      if (!supports(font, lang)) return;
      const set = used.get(id) || new Set();
      if (weight) set.add(weight); else [400, 700, 900].forEach(value => set.add(value));
      used.set(id, set);
    };
    for (const setting of Object.values(typography || {})) add(setting?.font, setting?.weight);
    const poster = typography?.poster?.font;
    if (poster) for (const area of ['title', 'questions', 'answers']) if (!typography[area]?.font) add(poster, typography[area]?.weight);
    return Promise.all([...used].map(([id, set]) => ensure(id, [...set]))).then(results => document.fonts.ready.then(() => results.every(Boolean)));
  }

  const api = { FONTS, get, list, supports, weights, nearestWeight, displayName, sample, weightLabel, categoryLabel, cssFamily, ensure, ensureForTypography, normalizeLang };
  root.PosterFonts = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
