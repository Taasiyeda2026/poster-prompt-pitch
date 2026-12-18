/**
 * Course-site entry helpers for the central poster engine.
 * Course sites keep branding and open a deep link; they do not host the engine.
 */
export const CENTRAL_PROGRAMS = Object.freeze({
  spacetech: { slug: 'spacetech', gefen: ['57651'], modules: ['poster', 'research', 'prompt', 'presentation'], publicEntry: true },
  premium: { slug: 'premium', gefen: ['960', '52279'], modules: ['poster', 'research', 'prompt', 'presentation', 'pitch'], publicEntry: true },
  'portzot-derech': { slug: 'portzot-derech', gefen: ['3604', '67861'], modules: ['poster', 'prompt', 'pitch'], publicEntry: false },
  'rokhim-olam': { slug: 'rokhim-olam', gefen: ['46091'], modules: ['poster', 'presentation', 'pitch'], publicEntry: false },
  'biomimicry-elementary': { slug: 'biomimicry-elementary', gefen: ['6089'], modules: [], publicEntry: false },
  'biomimicry-middle': { slug: 'biomimicry-middle', gefen: ['53828'], modules: [], publicEntry: false },
  'artificial-intelligence': { slug: 'artificial-intelligence', gefen: ['9545'], modules: [], publicEntry: false },
  'applied-ai': { slug: 'applied-ai', gefen: ['53819'], modules: [], publicEntry: false },
});

/** Production Pages root including the repository segment. */
export const CENTRAL_PAGES_ORIGIN = 'https://taasiyeda2026.github.io/poster-prompt-pitch';

/** Approved return paths only — never navigate using a free returnUrl query value. */
export const APPROVED_COURSE_RETURNS = Object.freeze({
  spacetech: ['/spin-off/', '/spin-off/index.html', '/spin-off/poster.html'],
  premium: ['/Premium/', '/Premium/index.html', '/Premium/premium%20web/newsletter10.html', '/Premium/premium web/newsletter10.html'],
  'portzot-derech': ['/portzot-derech/', '/portzot-derech/index.html', '/portzot-derech/final/final.html'],
  'rokhim-olam': ['/poster-prompt-pitch/', '/poster-prompt-pitch/index.html', './', 'index.html'],
});

/**
 * Build a deep link under the engine root.
 * `origin` must be the site root that contains `/app/` (e.g. Pages repo URL),
 * not a bare host — absolute `/app/...` paths would drop the repository name.
 */
export function centralPosterUrl(origin, program, module = 'poster', { cloud = false, lang } = {}) {
  const info = CENTRAL_PROGRAMS[program];
  if (!info) throw new Error('Unknown program');
  if (module !== 'poster' && module !== 'hub' && !info.modules.includes(module)) {
    throw new Error('Module not enabled for program');
  }
  const root = String(origin || CENTRAL_PAGES_ORIGIN).replace(/\/$/, '');
  const suffix = module === 'poster'
    ? `app/${info.slug}/`
    : module === 'hub'
      ? `app/${info.slug}/hub/`
      : `app/${info.slug}/${module}/`;
  const url = new URL(`${root}/${suffix}`);
  if (cloud) url.searchParams.set('mode', 'cloud');
  if (lang) url.searchParams.set('lang', lang);
  return url.href;
}

export function openCentralPoster(origin, program, module, options) {
  const href = centralPosterUrl(origin, program, module, options);
  window.location.assign(href);
}
