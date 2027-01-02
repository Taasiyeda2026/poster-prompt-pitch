const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
const MAX_BYTES = 8 * 1024 * 1024;
const HASH = /^[0-9a-f]{64}$/;

export function projectMedia(binding, project = true) {
  const { runtime, access, poster } = binding;
  async function request(hash, file, signal, review = false) {
    if (!HASH.test(hash)) throw new Error('invalid');
    const url = new URL(runtime.url + '/functions/v1/central-poster-media');
    url.search = new URLSearchParams({ program: access.program, id: poster.id, image: hash, ...(review ? {review:'1'} : !project && !file && access.program==='portzot-derech' ? {journey:'1'} : {}), ...(project ? { project: '1' } : {}) });
    const response = await fetch(url, {
      method: file ? 'PUT' : 'GET',
      headers: {
        apikey: runtime.publishableKey,
        ...(access.session ? { 'x-poster-session': access.session } : {}),
        ...(access.bearer ? { Authorization: 'Bearer ' + access.bearer } : {}),
        ...(file ? { 'Content-Type': file.type } : {}),
      },
      body: file,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error([400, 413, 415].includes(response.status) ? 'image' : 'network');
    return response;
  }
  return {
    async upload(file) {
      if (!TYPES.has(file.type) || !file.size || file.size > MAX_BYTES) throw new Error('image');
      const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      await request(hash, file);
      return hash;
    },
    async readReview(hash, signal) {
      return (await request(hash, null, signal, true)).blob();
    },
    async read(hash, signal) {
      const response = await request(hash, null, signal);
      return response.blob();
    },
  };
}
