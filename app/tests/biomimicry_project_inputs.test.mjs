import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitProjectAnswer, prefillPosterValues, projectAnswers, projectModuleInputs } from '../modules/biomimicry/project-inputs.js';
import { bindExistingProjectModule } from '../modules/biomimicry/existing-module-cloud.js';

const state = {
  values: { 'poster-project': 'existing poster title', prototype: 'legacy answer', problem: '' },
  modules: {
    research: { state: { organism: { name: { he: 'שממית', ar: 'وزغة' } }, helps: 'נצמדת לקיר' } },
    product: { state: { name: 'product work in progress', problem: 'صعوبة الثبات', researchQuestion: 'איך נשפר אחיזה؟' } },
  },
};

test('saved group work supplies input without replacing old poster answers', () => {
  const original = structuredClone(state);
  assert.deepEqual(projectAnswers(state, 'ar').organism, ['وزغة']);
  const input = projectModuleInputs(state, 'ar');
  assert.equal(input['poster-project'], 'existing poster title');
  assert.equal(input.prototype, 'legacy answer');
  assert.equal(input.problem, 'صعوبة الثبات');
  assert.equal(input.question, 'איך נשפר אחיזה؟');
  assert.equal(input.organism, 'وزغة');
  assert.deepEqual(state, original);
});

test('the existing draft contract passes module revisions through to the server', async t => {
  const events = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /\/rpc\/biomimicry_project_module$/);
    const request = JSON.parse(options.body);
    events.push(request);
    if (request.p_action === 'read') {
      return Response.json({ status: 'in_progress', revision: 3, state: { sections: { opening: 'saved' } } });
    }
    return Response.json({ error: 'conflict' });
  });
  const cloud = bindExistingProjectModule({
    access: { program: 'biomimicry-elementary', session: 'synthetic' },
    runtime: { url: 'https://fixture.test', publishableKey: 'synthetic' },
    poster: { id: '10000000-0000-4000-8000-000000000101', state, title: 'test' },
  }, 'pitch', 'ar');
  assert.deepEqual(await cloud.readModule(), { sections: { opening: 'saved' } });
  assert.equal((await cloud.readPosterValues()).organism, 'وزغة');
  await assert.rejects(cloud.writeModule({ sections: { opening: 'edited' } }), /conflict/);
  assert.equal(events[1].p.revision, 3);
  assert.equal(events[1].p.module, 'pitch');
  assert.equal(events[1].p.state.sections.opening, 'edited');
});


test('poster fills eligible blanks using whole sentences and keeps manually cleared answers', () => {
  const questions = [
    { id: 'poster-project', maxLength: 40 },
    { id: 'problem', maxLength: 70 },
    { id: 'organism', maxLength: 40 },
  ];
  const draft = { ...state, biomimicryReview: { edited: { problem: true } } };
  const filled = prefillPosterValues(draft, state, questions, 'ar');
  assert.equal(filled.values['poster-project'], 'existing poster title');
  assert.equal(filled.values.problem, '');
  assert.equal(filled.values.organism, 'وزغة');
  const reviewed = { ...state, biomimicryReview: { feedback: { mechanism: true } } };
  assert.equal(projectAnswers(reviewed, 'ar').feedback[0], 'شرح الصلة بالطبيعة');
  assert.equal(fitProjectAnswer(['החלקנו. ' + 'המשך '.repeat(100)], 10, 'he'), 'החלקנו.');
  assert.equal(fitProjectAnswer(['משפט '.repeat(50)], 10, 'he'), '');
});

test('the researched organism and reviewed imitation take precedence over draft proposal fallbacks', () => {
  const project = { modules: {
    research: { revision: 2, state: { organism: { name: { he: 'סלביניה' } }, mechanism: 'שערות זעירות' } },
    product: { state: { researchReviewedRevision: 2, natureLink: 'תעלות מחקות מבנה עלה' } },
  } };
  const draft = { values: { organism: 'לוטוס', solution: 'מקור מוקדם' } };
  const questions = ['organism', 'mechanism', 'solution'].map(id => ({ id, maxLength: 115 }));
  const filled = prefillPosterValues(draft, project, questions, 'he', draft.values);
  assert.deepEqual(filled.values, {
    organism: 'סלביניה', mechanism: 'שערות זעירות', solution: 'תעלות מחקות מבנה עלה',
  });
  const edited = prefillPosterValues({ ...draft, biomimicryReview: { edited: { organism: true } } },
    project, questions, 'he', draft.values);
  assert.equal(edited.values.organism, 'לוטוס');
  assert.equal(edited.researchSuggestions.organism, 'סלביניה');
});
