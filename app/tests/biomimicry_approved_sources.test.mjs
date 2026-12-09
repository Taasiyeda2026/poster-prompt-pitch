import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildApprovedPrompt, promptInputs, promptIssues, SCENES } from '../modules/biomimicry/prompt-source.js';
import { speakerParts, speechInputs, speechSegments } from '../modules/biomimicry/speech-source.js';

const read = name => JSON.parse(readFileSync(new URL(
  '../modules/content/biomimicry-elementary/' + name, import.meta.url), 'utf-8'));
const content = read('approved-prompt.json');
const speech = read('approved-speech.json');
const original = readFileSync(new URL(
  '../../docs/integration/biomimicry-sources/biomimicry_degem_ai.html.txt', import.meta.url), 'utf-8');

test('24 original ids and choice values are preserved and every question is localized', () => {
  assert.deepEqual(content.fields.map(field => field.number), Array.from({ length: 24 }, (_, i) => i + 1));
  assert.equal(new Set(content.fields.map(field => field.id)).size, 24);
  for (const field of content.fields) {
    assert.ok(field.label.he && field.label.ar);
    assert.match(original, new RegExp("label: '" + field.label.he + "'"));
    if (field.choices) {
      const pattern = new RegExp('name="' + field.id + '" value="([^"]+)"', 'g');
      assert.deepEqual(field.choices.map(choice => choice.he), [...original.matchAll(pattern)].map(match => match[1]));
      assert.ok(field.choices.every(choice => choice.ar));
    }
  }
  assert.ok(original.includes(content.prompt));
});

test('the same saved inputs produce three distinct views and keep the original refinement rules', () => {
  const values = Object.fromEntries(content.fields.map(field => [field.id, field.label.he]));
  values.angles = Object.keys(SCENES);
  values.productFunction = 'מייצב את המשטח';
  values.productName = 'מוצר בדיקה';
  assert.deepEqual(promptIssues(values), { longFunction: false, scenes: false });
  const prompts = Object.keys(SCENES).map(scene => buildApprovedPrompt(content, { values }, scene));
  assert.equal(new Set(prompts).size, 3);
  assert.ok(prompts.every(prompt => prompt.includes('Product name: מוצר בדיקה')));
  assert.ok(prompts.every(prompt => prompt.includes('NO people or hands holding the product')));
  assert.ok(prompts.every(prompt => !prompt.includes('exactly 2')));
  assert.match(buildApprovedPrompt(content, { values, feedback: { changeText: 'גוון בהיר' } }, 'usage'), /גוון בהיר/);
  assert.match(prompts[2], /mechanism in nature/);
});

test('the input map covers all source fields and prefers the localized habitat even for a stored slug', () => {
  const research = { organism: { name: { he: 'צפרדע', ar: 'ضفدع' }, habitat: 'pond', habitatName: { he: 'ביצה', ar: 'بركة' } }, helps: 'תנועה' };
  assert.deepEqual(Object.keys(promptInputs(research, {}, 'he')), content.fields.map(field => field.id));
  assert.equal(speechInputs({}, research, {}, 'ar').habitat, 'بركة');
  const existing = speechInputs({ title: 'Product title', state: { values: { 'poster-project': 'Product title' } } },
    research, {}, 'he');
  assert.equal(existing.name, 'Product title');
  assert.equal(existing.team, undefined);
});

test('speaker assignment preserves PDF order and gives 1–8 participants content', () => {
  const template = speechSegments(speech, { name: 'מוצר בדיקה', organism: 'צפרדע' }, 'he');
  assert.equal(template[0].text, 'שלום,');
  assert.equal(template.at(-1).text, 'תודה על ההקשבה.');
  for (let count = 1; count <= 8; count++) {
    const names = Array.from({ length: count }, (_, i) => 'תלמיד ' + (i + 1));
    const assigned = speakerParts(template, names);
    assert.deepEqual(assigned.map(speaker => speaker.name), names);
    assert.deepEqual(assigned.flatMap(speaker => speaker.lines), template);
    assert.ok(assigned.every(speaker => speaker.lines.length > 0));
    if (count === 4) assert.ok(assigned.every((speaker, i) => speaker.lines.every(line => Number(line.part) === i + 1)));
  }
  assert.equal(speechSegments(speech, {}, 'ar')[0].text, 'مرحبًا،');
});
