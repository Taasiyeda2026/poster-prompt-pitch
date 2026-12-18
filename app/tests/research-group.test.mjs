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
    for (const key of ['name','product_type','solution','audience','technology']) {
      const field = fields.find(item => item.key === key);
      assert.ok(field?.labels.every(Boolean));
    }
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
