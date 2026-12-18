const CACHE = 'taasiyeda-poster-pilot-static-v75';
const PREFIX = 'taasiyeda-poster-pilot-static-';
const SCOPE = new URL('./', self.location.href).pathname;
const STATIC_PATHS = new Set([
  'core/editor.css',
  'core/editor-workspace.css',
  'core/preview-scale.js',
  'core/themes/premium-light.css',
  'core/themes/rokhim-light.css',
  'core/themes/biomimicry.css',
  'core/editor.js',
  'core/poster-draft-fields.js',
  'core/poster-workspace.js',
  'core/start.js',
  'core/design/fonts.js',
  'core/design/typography.js',
  'core/design/glow-controls.js',
  'core/design/panel-sections.js',
  'core/design/toolbar.js',
  'core/design/design.css',
  'core/cloud/toolbar-kit.js',
  'core/program-profile.js',
  'core/drafts.js',
  'core/base-path.js',
  'core/module-start.js',
  'core/hub-start.js',
  'core/cloud/group-session.js',
  'core/cloud/sandbox-handoff.js',
  'core/cloud/admin-sandbox-panel.js',
  'core/cloud/activity-archive.js',
  'core/cloud/active-season.js',
  'core/cloud/management-handoff.js',
  'core/cloud/management-overview.js',
  'core/cloud/instructor-codes-panel.js',
  'core/cloud/poster-print.js',
  'core/cloud/direct-poster-pdf.js',
  'assets/backgrounds/artificial-intelligence-bg.webp',
  'core/cloud/module-cloud.js',
  'modules/shell.css',
  'spacetech/group-header.css',
  'spacetech/group-header.js',
  'modules/contract.js',
  'modules/shell.js',
  'modules/research/index.js',
  'modules/prompt/index.js',
  'modules/prompt/wizard-generate.js',
  'modules/prompt/wizard-strings.js',
  'modules/presentation/index.js',
  'modules/pitch/index.js',
].map(path => SCOPE + path));

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode === 'navigate' ||
      url.origin !== self.location.origin || url.search || !STATIC_PATHS.has(url.pathname) ||
      request.headers.has('Authorization')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const staticRequest = new Request(url.href, { credentials: 'omit' });
    try {
      const response = await fetch(staticRequest);
      if (response.ok && !response.redirected && !/\b(?:private|no-store)\b/i.test(response.headers.get('Cache-Control') ?? '')) {
        await cache.put(staticRequest, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await cache.match(staticRequest);
      if (cached) return cached;
      throw error;
    }
  })());
});
