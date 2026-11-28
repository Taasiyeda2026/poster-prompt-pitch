/**
 * Course-site entry helpers for the central poster engine.
 * Course sites keep branding and open a deep link; they do not host the engine.
 */
export const CENTRAL_PROGRAMS = Object.freeze({
  spacetech: { slug: 'spacetech', gefen: ['57651'], modules: ['poster', 'research', 'prompt', 'presentation'] },
  premium: { slug: 'premium', gefen: ['960', '52279'], modules: ['poster', 'research', 'prompt', 'presentation', 'pitch'] },
  'portzot-derech': { slug: 'portzot-derech', gefen: ['67861'], modules: ['poster', 'prompt', 'pitch'] },
  'rokhim-olam': { slug: 'rokhim-olam', gefen: ['46091'], modules: ['poster', 'presentation', 'pitch'] },
  'biomimicry-elementary': { slug: 'biomimicry-elementary', gefen: ['6089'], modules: [] },
  'biomimicry-middle': { slug: 'biomimicry-middle', gefen: ['53828'], modules: [] },
  'artificial-intelligence': { slug: 'artificial-intelligence', gefen: ['9545'], modules: [] },
  'applied-ai': { slug: 'applied-ai', gefen: ['53819'], modules: [] },
});

/** Approved return paths only — never navigate using a free returnUrl query value. */
export const APPROVED_COURSE_RETURNS = Object.freeze({
  spacetech: ['/spin-off/', '/spin-off/index.html', '/spin-off/poster.html'],
  premium: ['/Premium/', '/Premium/index.html', '/Premium/premium%20web/newsletter10.html', '/Premium/premium web/newsletter10.html'],
  'portzot-derech': ['/portzot-derech/', '/portzot-derech/index.html', '/portzot-derech/final/final.html'],
  'rokhim-olam': ['/poster-prompt-pitch/', '/poster-prompt-pitch/index.html', './', 'index.html'],
});

export function centralPosterUrl(origin, program, module = 'poster', { cloud = false, lang } = {}) {
  const info = CENTRAL_PROGRAMS[program];
  if (!info) throw new Error('Unknown program');
  if (module !== 'poster' && module !== 'hub' && !info.modules.includes(module)) {
    throw new Error('Module not enabled for program');
  }
  const base = String(origin || '').replace(/\/$/, '');
  const path = module === 'poster' ? `/app/${info.slug}/` : `/app/${info.slug}/${module}/`;
  const url = new URL(path, base.endsWith('/') ? base : base + '/');
  if (cloud) url.searchParams.set('mode', 'cloud');
  if (lang) url.searchParams.set('lang', lang);
  return url.href;
}

export function openCentralPoster(origin, program, module, options) {
  const href = centralPosterUrl(origin, program, module, options);
  window.location.assign(href);
}
