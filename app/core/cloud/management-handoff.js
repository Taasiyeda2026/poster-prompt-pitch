const posterIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const posterModes = new Set(['view','edit','pdf','pdf-large']);
const programs = new Set([
  'spacetech', 'premium', 'portzot-derech', 'rokhim-olam',
  'biomimicry-elementary', 'biomimicry-middle', 'artificial-intelligence', 'applied-ai',
]);

function sanitizeClassPrint(value) {
  if (!value || typeof value !== 'object') return null;
  const activityId = String(value.activityId || '');
  if (!/^[a-z0-9._:-]{1,128}$/i.test(activityId)) return null;
  if (!programs.has(value.program)) return null;
  const posterIds = [...new Set(
    (Array.isArray(value.posterIds) ? value.posterIds : [])
      .map(id => String(id || ''))
      .filter(id => posterIdPattern.test(id))
  )];
  if (!posterIds.length || posterIds.length > 200) return null;
  return {
    activityId,
    posterIds,
    program: value.program,
    programName: String(value.programName || '').slice(0, 120),
    school: String(value.school || '').slice(0, 120),
    classGroup: String(value.classGroup || '').slice(0, 120),
  };
}

export function readManagementSelection(win = window) {
  const url = new URL(win.location.href);
  const posterId = url.searchParams.get('managePoster');
  const mode = url.searchParams.get('manageMode');
  if (!posterIdPattern.test(posterId ?? '') || !posterModes.has(mode)) return null;
  url.searchParams.delete('managePoster');
  url.searchParams.delete('manageMode');
  win.history.replaceState(null,'',url);
  return {posterId,mode};
}

export function notifyManagementChanged(win = window) {
  win.opener?.postMessage({type:'poster-management:changed'},win.location.origin);
}

// In-memory, single-use handoff. No JWT in URL or storage.
export function openManagement(program, language, token, win = window, archive = null, selection = null, classPrint = null) {
  if (!programs.has(program)) throw new Error('denied');
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), x=>x.toString(16).padStart(2,'0')).join('');
  const url = new URL('./'+program+'/', document.baseURI);
  const params = new URLSearchParams({mode:'cloud',view:'management',lang:language,handoff:nonce});
  const job = sanitizeClassPrint(classPrint);
  if (selection && job) throw new Error('invalid');
  if (selection) {
    if (archive || !posterIdPattern.test(selection.posterId ?? '') || !posterModes.has(selection.mode)) throw new Error('invalid');
    params.set('managePoster', selection.posterId);
    params.set('manageMode', selection.mode);
  }
  if (archive) {
    if (!/^[a-z0-9._:-]{1,128}$/i.test(archive.activityId ?? '') ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(archive.posterId ?? '') ||
        !['spacetech','central'].includes(archive.sourceSystem) ||
        archive.program !== program || !['view','pdf','pdf-large'].includes(archive.mode)) throw new Error('invalid');
    params.set('archiveActivity', archive.activityId);
    params.set('archivePoster', archive.posterId);
    params.set('archiveSource', archive.sourceSystem);
    params.set('archiveProgram', archive.program);
    params.set('archiveMode', archive.mode);
  }
  if (job) {
    if (archive || job.program !== program) throw new Error('invalid');
    params.set('classPrint', '1');
  }
  url.search = params;
  let child, timer;
  const cleanup = () => { win.removeEventListener('message', receive); clearTimeout(timer); };
  const receive = event => {
    if (event.origin !== win.location.origin || event.source !== child || event.data?.type !== 'poster-management:ready' || event.data?.state !== nonce) return;
    try { if(child.location.pathname !== url.pathname) return; } catch {return;}
    child.postMessage({
      type: 'poster-management:session',
      state: nonce,
      access_token: token,
      ...(job ? { classPrint: job } : {}),
    }, win.location.origin);
    cleanup();
  };
  win.addEventListener('message',receive);
  child=win.open(url.href,'_blank');
  if (!child) {cleanup();throw new Error('popup_blocked');}
  timer=setTimeout(cleanup,30000);
  return child;
}
export function receiveManagement(win = window) {
  const url=new URL(win.location.href), nonce=url.searchParams.get('handoff');
  const parent=win.opener;
  if (!/^[a-f0-9]{64}$/.test(nonce||'') || !parent) return Promise.resolve(null);
  const match = url.pathname.match(/^(.*\/app\/)(spacetech|premium|portzot-derech|rokhim-olam|biomimicry-elementary|biomimicry-middle|artificial-intelligence|applied-ai)\/(?:index\.html)?$/);
  if (!match) return Promise.resolve(null);
  const base = match[1];
  try { if (![base,base+'index.html'].includes(parent.location.pathname) || parent.location.origin!==url.origin) return Promise.resolve(null); } catch { return Promise.resolve(null); }
  url.searchParams.delete('handoff');
  url.searchParams.delete('classPrint');
  win.history.replaceState(null,'',url);
  return new Promise(resolve=>{
    let timer, settled=false;
    const finish=payload=>{if(settled)return;settled=true;clearTimeout(timer);win.removeEventListener('message',receive);resolve(payload);};
    const receive=event=>{
      if(event.origin!==url.origin || event.source!==parent || event.data?.type!=='poster-management:session' || event.data?.state!==nonce)return;
      const token = typeof event.data.access_token==='string'&&event.data.access_token?event.data.access_token:null;
      finish(token ? { token, classPrint: sanitizeClassPrint(event.data.classPrint) } : null);
    };
    win.addEventListener('message',receive);
    timer=setTimeout(()=>finish(null),5000);
    parent.postMessage({type:'poster-management:ready',state:nonce},url.origin);
  });
}
