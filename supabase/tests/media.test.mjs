import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const origin = 'https://poster.example.test';
const id = '00000000-0000-0000-0000-000000000201';
const bytes = Buffer.from('89504e470d0a1a0a00000000', 'hex');
const digest = createHash('sha256').update(bytes).digest('hex');
let handler;
const originalFetch = globalThis.fetch;
before(async () => {
  globalThis.Deno = {
    env: { get: key => ({
      SUPABASE_URL: 'https://supabase.example.test',
      SUPABASE_ANON_KEY: 'fixture-public',
      SUPABASE_SERVICE_ROLE_KEY: 'fixture-server',
      POSTER_ALLOWED_ORIGINS: origin,
    })[key] },
    serve: fn => { handler = fn; },
  };
  await import('../functions/central-poster-media/index.ts');
});
after(() => { globalThis.fetch = originalFetch; delete globalThis.Deno; });

function request(query, { method = 'GET', requestOrigin = origin, body } = {}) {
  return new Request('https://media.example.test/?' + new URLSearchParams(query), {
    method,
    headers: { origin: requestOrigin, 'x-poster-session': 'synthetic', 'content-type': 'image/png' },
    body,
  });
}

test('wrong origin and denied scope never reach private storage', async () => {
  let calls = 0;
  globalThis.fetch = async (url, { body }) => {
    calls++;
    assert.match(url, /rpc\/central_poster$/);
    assert.equal(JSON.parse(body).p.program, 'premium');
    return Response.json({ allowed: false });
  };
  const query = { program: 'premium', id, image: digest };
  assert.equal((await handler(request(query, { requestOrigin: 'https://wrong.test' }))).status, 403);
  assert.equal(calls, 0);
  assert.equal((await handler(request(query))).status, 403);
  assert.equal(calls, 1);
});

test('verified image writes are content-addressed and private', async () => {
  const writes = [];
  globalThis.fetch = async (url, { body, method, headers }) => {
    if (url.includes('/rpc/')) {
      assert.equal(JSON.parse(body).p.session, 'synthetic');
      assert.equal(headers.has('Authorization'), false);
      return Response.json({ allowed: true });
    }
    assert.equal(headers.get('authorization'), 'Bearer fixture-server');
    if (!method) return new Response(null, { status: 404 });
    writes.push(url);
    return new Response(null, { status: 200 });
  };
  const response = await handler(request({ program: 'premium', id, image: digest }, { method: 'PUT', body: bytes }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(writes, ['https://supabase.example.test/storage/v1/object/central-posters/' + id + '/' + digest]);
  const bad = await handler(request({ program: 'premium', id, image: 'a'.repeat(64) }, { method: 'PUT', body: bytes }));
  assert.equal(bad.status, 400);
  assert.equal(writes.length, 1);
});

test('school logo key includes approved program and school scope', async () => {
  globalThis.fetch = async (url, { body }) => {
    if (url.includes('/rpc/')) {
      assert.deepEqual(JSON.parse(body), {
        p_action: 'logo_media', p: { program: 'premium', id, schoolId: '1', hash: digest, mode: 'read', session: 'synthetic' }
      });
      return Response.json({ allowed: true, schoolId: '1' });
    }
    assert.match(url, /central-posters\/schools\/premium\/1\//);
    return new Response(bytes, { headers: { 'content-type': 'image/png' } });
  };
  const result = await handler(request({ program: 'premium', id, schoolId: '1', image: digest }));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
});

test('an authorized shared school logo uses the same object for two programs', async () => {
  const paths = [];
  globalThis.fetch = async (url, { body }) => {
    if (url.includes('/rpc/')) {
      assert.match(url, /rpc\/poster_shared_school_logo$/);
      const request = JSON.parse(body);
      assert.equal(request.p_action, 'poster_media');
      assert.equal(request.p.schoolId, '1');
      return Response.json({ allowed: true, schoolId: '1' });
    }
    paths.push(url);
    return new Response(bytes, { headers: { 'content-type': 'image/png' } });
  };
  for (const program of ['premium','spacetech']) {
    assert.equal((await handler(request({ program,id,schoolId:'1',shared:'1',image:digest }))).status,200);
  }
  const path = 'https://supabase.example.test/storage/v1/object/authenticated/central-posters/schools/shared/1/' + digest;
  assert.deepEqual(paths,[path,path]);
});

test('project images use separate authorization and the existing private media bucket', async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url);
    if (url.endsWith('/rpc/biomimicry_project_media')) {
      assert.deepEqual(JSON.parse(options.body), {
        p_action: 'media', p: { program: 'biomimicry-elementary', id, hash: digest, mode: 'read', session: 'synthetic', schoolId: null },
      });
      return Response.json({ allowed: true });
    }
    return new Response(bytes, { headers: { 'Content-Type': 'image/png' } });
  };
  const query = { program: 'biomimicry-elementary', id, image: digest, project: '1' };
  assert.equal((await handler(request({ ...query, program: 'premium' }))).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await handler(request(query))).status, 200);
  assert.match(calls[1], new RegExp('/central-posters/' + id + '/' + digest + '$'));
});

test('feedback GET resolves only the assigned snapshot owner and rejects writes',async()=>{
  const owner='00000000-0000-0000-0000-000000000202';
  const query={program:'portzot-derech',image:digest,id,review:'1',sourceId:id};
  let calls=0;
  globalThis.fetch=async(url,opts)=>{
    calls++;
    if(calls===1){
      assert.ok(url.endsWith('/rpc/research_group_workspace'));
      const {p,p_action}=JSON.parse(opts.body);
      assert.equal(p_action,'portzot_review_image');
      assert.equal(p.id,id);
      assert.equal(p.hash,digest);
      assert.equal(p.mode,'read');
      return Response.json({allowed:true,sourceId:owner});
    }
    assert.ok(url.endsWith('/authenticated/central-posters/'+owner+'/'+digest));
    return new Response(bytes,{headers:{'content-type':'image/png'}});
  };
  assert.equal((await handler(request(query,{method:'PUT',body:bytes}))).status,403);
  assert.equal((await handler(request({...query,program:'spacetech'}))).status,403);
  assert.equal(calls,0);
  assert.equal((await handler(request(query))).status,200);
  assert.equal(calls,2);
});
