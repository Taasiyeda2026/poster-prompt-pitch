// In-memory, single-use handoff. No JWT in URL or storage.
export function openManagement(program, language, token, win = window) {
  if (!['spacetech', 'premium', 'rokhim-olam', 'biomimicry-elementary', 'biomimicry-middle'].includes(program)) throw new Error('denied');
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), x=>x.toString(16).padStart(2,'0')).join('');
  const url = new URL('./'+program+'/', document.baseURI);
  url.search = new URLSearchParams({mode:'cloud',view:'management',lang:language,handoff:nonce});
  let child, timer;
  const cleanup = () => { win.removeEventListener('message', receive); clearTimeout(timer); };
  const receive = event => {
    if (event.origin !== win.location.origin || event.source !== child || event.data?.type !== 'poster-management:ready' || event.data?.state !== nonce) return;
    try { if(child.location.pathname !== url.pathname) return; } catch {return;}
    child.postMessage({type:'poster-management:session',state:nonce,access_token:token}, win.location.origin);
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
  const match = url.pathname.match(/^(.*\/app\/)(spacetech|premium|rokhim-olam|biomimicry-elementary|biomimicry-middle)\/(?:index\.html)?$/);
  if (!match) return Promise.resolve(null);
  const base = match[1];
  try { if (![base,base+'index.html'].includes(parent.location.pathname) || parent.location.origin!==url.origin) return Promise.resolve(null); } catch { return Promise.resolve(null); }
  url.searchParams.delete('handoff');win.history.replaceState(null,'',url);
  return new Promise(resolve=>{
    let timer, settled=false;
    const finish=token=>{if(settled)return;settled=true;clearTimeout(timer);win.removeEventListener('message',receive);resolve(token);};
    const receive=event=>{
      if(event.origin!==url.origin || event.source!==parent || event.data?.type!=='poster-management:session' || event.data?.state!==nonce)return;
      finish(typeof event.data.access_token==='string'&&event.data.access_token?event.data.access_token:null);
    };
    win.addEventListener('message',receive);
    timer=setTimeout(()=>finish(null),5000);
    parent.postMessage({type:'poster-management:ready',state:nonce},url.origin);
  });
}
