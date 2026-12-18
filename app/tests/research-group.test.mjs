import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadProgramProfile } from '../core/program-profile.js';
import { existingProposal, prefillResearchPoster, proposalFields } from '../core/cloud/research-group.js';

const readJson = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
const registry = await readJson('programs/registry.json');
for (const [program, entry] of Object.entries(registry)) {
  test(program + ' reuses the course fields and leaves the draft intact', async () => {
    const profile = await loadProgramProfile(program, entry, readJson);
    const group = {
      linked: true, fields: [], topics: [], members: ['אחת','اثنان'],
      proposal: { name: 'מיזם', solution: 'פתרון', audience: 'ילדים', organism: 'עץ', inspiration: 'השראה' },
    };
    const fields = proposalFields(profile, group);
    for (const key of ['name','product_type','solution','audience']) {
      const field = fields.find(item => item.key === key);
      assert.ok(field?.labels.every(Boolean));
    }
    assert.equal(proposalFields(profile, { ...group, fields: [{ key: 'technology' }] })
      .some(field => field.key === 'technology'), false);
    const nameKey = program === 'portzot-derech' ? 'projectName' : 'poster-project';
    const draft = { values: { [nameKey]: 'שם קיים' }, images: { logo: 'saved' } };
    const filled = prefillResearchPoster(profile, draft, group);
    assert.deepEqual(filled.images, draft.images);
    assert.equal(filled.values[nameKey], 'שם קיים');
    assert.equal(existingProposal(profile, filled.values).solution, 'פתרון');
    assert.deepEqual(filled.participants, group.members);
    assert.equal(draft.values['poster-students'], undefined);
  });
}

test('both AI courses use the safety topic and never show a duplicate approval question', async () => {
  for (const program of ['artificial-intelligence','applied-ai']) {
    const profile = await loadProgramProfile(program, registry[program], readJson);
    const group = { fields: [{ key: 'safety_fit' }, { key: 'topic_fit' }, { key: 'technology' }], topics: [] };
    const fields = proposalFields(profile, group).map(field => field.key);
    assert.deepEqual(fields, ['name','product_type','audience','solution','ai_application']);
    assert.deepEqual(proposalFields(profile, { ...group, topics: ['בטיחות'] }).map(field => field.key),
      [...fields,'safety_fit']);
  }
});

test('poster handoff preserves existing names and uses matching saved audience and product types', async () => {
  const profile = await loadProgramProfile('rokhim-olam', registry['rokhim-olam'], readJson);
  const draft = { values: { 'poster-students': 'اسم محفوظ', 'c-org': 'קהל שנשמר' }, participants: ['اسم محفوظ'] };
  const group = { linked: true, members: ['תלמידה אחרת'], proposal: { audience: 'קהל חדש', solution: 'פתרון' } };
  const filled = prefillResearchPoster(profile, draft, group);
  assert.equal(filled.values['poster-students'], 'اسم محفوظ');
  assert.deepEqual(filled.participants, ['اسم محفوظ']);
  assert.equal(existingProposal(profile, filled.values).audience, 'קהל שנשמר');
  assert.equal(filled.values.sol, 'פתרון');
  const premium = await loadProgramProfile('premium', registry.premium, readJson);
  assert.equal(existingProposal(premium, { 'solution-type': 'digital' }).product_type, 'מערכת דיגיטלית');
});
