import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';
const db = new PGlite({ extensions: { pgcrypto } });
const files = fs
  .readdirSync('supabase/migrations')
  .sort()
  .map((f) => 'supabase/migrations/' + f);
for (const f of [
  'supabase/tests/dashboard_fixture.sql',
  ...files,
  files.find((f) => f.endsWith('_management_participants.sql')),
])
  try {
    await db.exec(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    console.log(f, e.message, e.detail, e.where);
    process.exit(1);
  }
import assert from 'node:assert/strict';
import { loadProgramProfile } from '../core/program-profile.js';
const json = (p) => JSON.parse(fs.readFileSync('app/' + p));
const out = {};
await db.exec(`update central_poster_private.program_rollout set cloud_enabled=true,modules=modules || '{"poster":true}'::jsonb;
insert into public.activities(row_id,emp_id,school_id,school,gefen_number,activity_season)
select distinct on(program) program,101,1,'Test',gefen_number,season from central_poster_private.program_activities where season='school_2027';`);
for (const [program, entry] of Object.entries(json('programs/registry.json'))) {
  const profile = await loadProgramProfile(program, entry, json);
  const rpc = async (action, p = {}, uid = 101) => {
    await db.exec(
      "set role authenticated;set request.jwt.claim.sub='00000000-0000-0000-0000-000000000" + uid + "'",
    );
    try {
      return (await db.query('select public.central_poster($1,$2) r', [action, { program, ...p }])).rows[0].r;
    } finally {
      await db.exec('reset role');
    }
  };
  const token = () => crypto.randomUUID().replaceAll('-', '').repeat(2);
  const session = token();
  const created = await rpc('staff_create', {
    activityId: program,
    ticket: token(),
    session,
    requestId: crypto.randomUUID(),
    participants: ['A'],
  });
  const { id } = created;
  assert(id, program + JSON.stringify(created));
  globalThis.window = {
    posterCloudConfig: { url: 'https://fixture.invalid', publishableKey: 'fixture' },
    posterProfile: profile,
  };
  const transport = await import('../core/cloud/transport.js?program=' + program);
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('data:')) return original(url);
    assert.equal(url.origin, 'https://fixture.invalid');
    assert.equal(url.searchParams.get('id'), id);
    assert.equal(url.searchParams.get('program'), program);
    assert.equal(options.method, 'PUT');
    assert.equal(options.headers['x-poster-session'], session);
    const hash = url.searchParams.get('image');
    assert.equal(
      hash,
      Buffer.from(await crypto.subtle.digest('SHA-256', await options.body.arrayBuffer())).toString('hex'),
    );
    await db.query("insert into storage.objects values ('central-posters',$1)", [id + '/' + hash]);
    return new Response();
  };
  const media = transport.createPosterMedia(id, { session });
  const pixel =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const rounds = [];
  for (const revision of [0, 1]) {
    const values = Object.fromEntries(
      profile.questions.map((q) => [q.id, program + '-' + revision + '-' + q.id + '\n <b> &  ']),
    );
    for (const key in values) if (/^student\d+$/.test(key)) values[key] = key + '-' + revision;
    const state = await transport.encodePosterState(
      {
        values: { ...values, 'poster-students': revision ? 'B, C' : '', unknown: 'x'.repeat(3000) },
        images: { main: pixel },
        language: revision ? 'ar' : 'he',
        participants: revision ? ['A2, B', 'B'] : ['A'],
        design: { opacity: 0 },
      },
      media,
    );
    const saved = await rpc('save', { id, session, revision, state }, 999);
    assert.equal(saved.revision, revision + 1, program + JSON.stringify(saved));
    const loaded = await rpc('load', { id });
    assert.deepEqual(loaded.state, state);
    assert.equal((await rpc('load', { id }, 103)).error, 'denied');
    const activity = (await rpc('manage')).activities.find((a) => a.id === program);
    assert.equal(
      activity.posters[0].participants,
      [
        revision ? 'A2, B, C' : 'A',
        ...Object.entries(values)
          .filter(([key]) => /^student\d+$/.test(key))
          .map(([, v]) => v),
      ].join(', '),
    );
    assert.equal(activity.posters[0].revision, revision + 1);
    rounds.push({ activity, loaded });
  }
  globalThis.fetch = original;
  out[program] = rounds;
  console.log(program, profile.questions.length);
}
fs.writeFileSync(process.argv[2], JSON.stringify(out));
await db.close();
