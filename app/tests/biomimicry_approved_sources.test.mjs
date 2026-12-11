import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { resolvePromptValues, currentPromptVersion, buildCombinedPrompt, POSTER_IMAGE_FORMATS, buildApprovedPrompt, promptInputs, promptIssues, SCENES } from '../modules/biomimicry/prompt-source.js';
import { speakerParts, speechInputs, speechSegments } from '../modules/biomimicry/speech-source.js';

import { PRODUCT_OPTIONS, materialSummary, suggestResearchQuestion, productValue } from '../modules/biomimicry/product-options.js';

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
  assert.match(prompts[2], /biomimetic connection/);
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

test('simplified product options keep stable unique IDs and cover approved appearance choices', () => {
  for (const choices of Object.values(PRODUCT_OPTIONS)) {
    assert.equal(new Set(choices.map(choice => choice[0])).size, choices.length);
    assert.ok(choices.every(choice => choice[1] && choice[2]));
  }
  for (const [source, product] of [['size','size'], ['shape','shape'], ['colorApproach','color'], ['material','texture']]) {
    const labels = PRODUCT_OPTIONS[product].map(choice => choice[1]);
    for (const choice of content.fields.find(field => field.id === source).choices) {
      if (choice.he !== 'אחר') assert.ok(labels.includes(choice.he), choice.he);
    }
  }
});

test('prompt handoff never guesses a physical mechanism or performing part from unrelated data', () => {
  const research = { selectedIdea: 'a', ideas: [{id:'a',problem:'החלקה'}] };
  const product = { function:'עוזר ללכת בלי להחליק', howWorks:'לובשים', natureLink:'בהשראת השממית',
    options:{function:'movement'}, parts:[{name:'סוליה',role:'אחיזה',material:'גומי'},{name:'שרוך',role:'סגירה'}] };
  const values = promptInputs(research, product, 'he');
  assert.equal(values.action, 'עוזר לזוז');
  assert.equal(values.problem, 'החלקה');
  assert.equal(values.mechanism, undefined);
  assert.equal(values.part, '');
  assert.equal(values.material, 'גומי');
  const explicit = promptInputs(research, {...product, physicalMechanism:'חיכוך', performingPart:'סוליה'}, 'he');
  assert.equal(explicit.mechanism, 'חיכוך');
  assert.equal(explicit.part, 'סוליה');
  assert.equal(promptInputs(research, {...product, parts:[product.parts[0]]}, 'he').part, 'סוליה');
});

test('Gecko Shoes forwards structured and older design answers without dropping choices', () => {
  const product = {
    name: 'Gecko Shoes', color: 'ירוק', colorIds: ['green', 'black'], colorDetails: 'פס בהיר',
    usageSteps: 'נועלים והולכים', howWorks: 'לוחצים על הרצפה',
    options: { audience: ['children', 'adults'], where: ['school', 'home'], texture: ['rough', 'flexible'],
      howWorks: ['wear', 'push'], natureLink: ['shape', 'structure'] },
    parts: [{ name: 'סוליה', material: 'גומי', materialReason: 'גמיש וחזק' },
      { name: 'תוספת', material: 'סיליקון', properties: ['other'], propertyOther: 'דוחה אבק' }],
  };
  const values = promptInputs({}, product, 'he');
  assert.match(values.user, /ילדים.*מבוגרים/);
  assert.match(values.where, /בית הספר.*בית/);
  assert.match(values.howItWorks, /בצורה.*במבנה/);
  assert.match(values.usage, /נועלים והולכים.*לובשים.*לוחצים/);
  assert.match(values.colorDetails, /ירוק.*שחור.*פס בהיר/);
  assert.match(values.material, /מחוספס.*גומי.*חזק.*דוחה אבק/);
  assert.equal(promptInputs({}, { options: { where: 'home' } }, 'ar').where, 'المنزل');
  assert.equal(promptInputs({}, { parts: [{ material: 'גומי', materialReason: 'לא גמיש' }] }, 'he').material, 'גומי · לא גמיש');
});

test('explicit location choices replace stale legacy labels in both summary and prompt', () => {
  const product = { where: 'בית', options: { where: ['school','outside'] } };
  assert.equal(productValue(product,'where','he'), 'בית הספר, חוץ');
  assert.equal(promptInputs({},product,'he').where, 'בית הספר, חוץ');
  assert.equal(product.where,'בית');
});
test('summary displays historical material properties only once and retains explanations', () => {
  assert.equal(materialSummary({material:'גומי',properties:['strong','flexible'],materialReason:'חזק וגמיש'},'he'),'גומי · חזק · גמיש');
  assert.match(materialSummary({material:'גומי',properties:['strong'],materialReason:'החומר נבחר כדי להגן על כף הרגל'},'he'), /החומר נבחר/);
});
test('generated research question is concise in both supported languages', () => {
  const he = suggestResearchQuestion({problem:'ילדים מחליקים במסדרונות ועל רצפות חלקות בבית הספר.'},{system:'grip'},{organism:'שממית הבתים',system:'אחיזה והידבקות'},'he');
  assert.equal(he,'כיצד נוכל להיעזר במנגנון האחיזה של שממית הבתים כדי למנוע החלקה?');
  assert.ok(he.length <= 75);
  const ar = suggestResearchQuestion({problem:'ينزلق الأطفال في المدرسة'},{system:'grip'},{organism:'الوزغة المنزلية',system:'الالتصاق'},'ar');
  assert.ok(ar.length <= 75 && ar.endsWith('؟'));
});

test('combined prompt requests three separate consistent images matching the actual poster frames', () => {
  const profile = JSON.parse(readFileSync(new URL('../programs/biomimicry-elementary.json', import.meta.url),'utf-8'));
  for (const format of Object.values(POSTER_IMAGE_FORMATS)) {
    const box = profile.boxes.find(box=>box.id===format.target);
    assert.ok(box);
    if (format.target === 'main-image-box') assert.equal(format.width,format.height);
    else { assert.equal(format.width,box.width); assert.equal(format.height,box.height); }
  }
  const values = Object.fromEntries(content.fields.map(field=>[field.id,field.label.he]));
  values.productName = 'Gecko Shoes';
  const version={values,camera:{overview:'אלכסוני (¾)',organism:'צד',inspiration:'תקריב'}};
  const text=buildCombinedPrompt(content,version,'he');
  assert.match(text,/THREE separate high-resolution images/);
  assert.match(text,/1024:1024/);
  assert.match(text,/357:162/);
  assert.match(text,/OVERVIEW/);
  assert.match(text,/ORGANISM/);
  assert.match(text,/INSPIRATION/);
  assert.match(text,/Gecko Shoes/);
  assert.match(text,/Do not combine into a collage/);
  assert.equal((text.match(/Product name:/g)||[]).length,1);
  assert.match(buildCombinedPrompt(content,{...version,feedback:{changeText:'שינוי צבע'}},'he'),/שינוי צבע/);
});

test('current product answers supersede historical completions and invalidate an outdated prompt', () => {
  const upstream={where:'בית הספר, חוץ',location:'בית הספר, חוץ',mechanism:'סיבים גמישים',solutionType:'מגן',part:'',bg:''};
  const completions={where:'בית',location:'בתנועה/הליכה',mechanism:'חיכוך',part:'סיבי אחיזה',bg:'לבן נקי'};
  const values=resolvePromptValues(upstream,completions,['סיבי אחיזה','סוליה']);
  assert.equal(values.where,'בית הספר, חוץ');
  assert.equal(values.location,'בית הספר, חוץ');
  assert.equal(values.mechanism,'סיבים גמישים');
  assert.equal(values.part,'סיבי אחיזה');
  assert.equal(values.bg,'לבן נקי');
  assert.equal(resolvePromptValues(upstream,completions,['סוליה']).part,'');
  const revisions={research:1,product:2},camera={overview:'a',organism:'b',inspiration:'c'};
  const version={outputMode:'poster-three-v2',values,camera,revisions};
  assert.equal(currentPromptVersion(version,values,camera,revisions),true);
  assert.equal(currentPromptVersion(version,values,camera,{...revisions,product:3}),false);
  assert.equal(currentPromptVersion(version,{...values,part:''},camera,revisions),false);
  assert.equal(currentPromptVersion(version,values,{...camera,overview:'d'},revisions),false);
  assert.equal(currentPromptVersion({...version,outputMode:undefined},values,camera,revisions),false);
});
