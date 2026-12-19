/** Shared app base-path helpers for GitHub Pages and local static hosting. */

const MODULE_SEGMENT = new Set(['research', 'product', 'prompt', 'presentation', 'pitch', 'hub']);

export function appBasePath(pathname = location.pathname) {
  const parts = String(pathname || '').split('/').filter(Boolean);
  const index = parts.indexOf('app');
  if (index < 0) return '/app/';
  return '/' + parts.slice(0, index + 1).join('/') + '/';
}

export function parseAppRoute(pathname = location.pathname) {
  const parts = String(pathname || '').split('/').filter(Boolean);
  const index = parts.indexOf('app');
  if (index < 0) return { base: '/app/', program: '', moduleId: '' };
  const program = parts[index + 1] || '';
  const next = parts[index + 2] || '';
  const moduleId = MODULE_SEGMENT.has(next) ? next : '';
  return { base: appBasePath(pathname), program, moduleId };
}

export function appUrl(path = '', pathname = location.pathname) {
  const base = appBasePath(pathname);
  const clean = String(path || '').replace(/^\/+/, '');
  if (!clean || clean === 'app' || clean.startsWith('app/')) {
    return base + clean.replace(/^app\/?/, '');
  }
  return base + clean;
}

export function programHomeUrl(program, pathname = location.pathname) {
  return appUrl(`${program}/`, pathname);
}

export function moduleUrl(program, moduleId, pathname = location.pathname) {
  if (!moduleId || moduleId === 'poster') return programHomeUrl(program, pathname);
  if (moduleId === 'hub') return appUrl(`${program}/hub/`, pathname);
  return appUrl(`${program}/${moduleId}/`, pathname);
}

export function serviceWorkerUrl(pathname = location.pathname) {
  return appUrl('sw.js', pathname);
}

export function serviceWorkerScope(pathname = location.pathname) {
  return appBasePath(pathname);
}

/** Inline-safe snippet that writes <base href> before other relative URLs resolve. */
export function baseHrefBootstrap() {
  return `(function(){var p=location.pathname.split('/').filter(Boolean);var i=p.indexOf('app');if(i<0)return;document.write('<base href="/'+p.slice(0,i+1).join('/')+'/">');})();`;
}

/** Course chrome is independent of poster artwork and saved draft design. */
export async function applyCourseUiTheme(profile) {
  const themes={'premium-light':'core/themes/premium-light.css','rokhim-light':'core/themes/rokhim-light.css','biomimicry-elementary':'core/themes/biomimicry.css','biomimicry-middle':'core/themes/biomimicry.css'};
  const name=profile?.uiTheme;
  if(!Object.hasOwn(themes,name))return;
  const root=document.documentElement;
  root.dataset.uiTheme=name;
  const artwork=typeof profile?.uiBackground==='string'?profile.uiBackground.trim():'';
  if(artwork){
    root.dataset.courseUiBackground='true';
    root.style.setProperty('--course-ui-artwork',`url("${appUrl(artwork)}")`);
  }else{
    delete root.dataset.courseUiBackground;
    root.style.removeProperty('--course-ui-artwork');
  }
  if(document.querySelector('link[data-course-ui-theme]'))return;
  const link=document.createElement('link');link.rel='stylesheet';link.href=appUrl(themes[name]);link.dataset.courseUiTheme=name;
  await new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=()=>reject(new Error('Course UI stylesheet unavailable'));document.head.append(link);});
}

export function projectModuleUrl(profile, moduleId, language) {
  if (profile.program === 'portzot-derech' && ['research', 'prompt', 'poster'].includes(moduleId)) {
    const poster = new URL('https://portzot-derech.org/poster-builder/?workspace=1');
    poster.searchParams.set('lang', language);
    poster.searchParams.set('stage', moduleId);
    return poster;
  }
  if (profile.program !== 'biomimicry-elementary' || !profile.projectWorkspace?.enabled || moduleId !== 'research') return null;
  const url = new URL(profile.projectWorkspace.researchUrl);
  url.searchParams.set('lang', language === 'ar' ? 'ar' : 'he');
  return url;
}
