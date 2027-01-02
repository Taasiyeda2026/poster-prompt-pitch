import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { worksheetProgress, migrateResearch, legacyNotes } from '../spacetech/research-schema.js';
import { prefillSpacePoster, spaceCandidates } from '../spacetech/research-poster.js';

globalThis.window = {};
await import('../spacetech/research-data.js');
const content = JSON.parse(readFileSync(new URL('../modules/content/spacetech/research.json',import.meta.url)));

test('both worksheet sources have identical stage order, lessons and field keys',()=>{
  for (const lang of ['he','ar']) {
    const stages=content.locales[lang].stages;
    assert.deepEqual(stages.map(s=>s.lesson),[5,5,6,7,7,7]);
    assert.deepEqual(stages.map(s=>s.questions.length),[5,6,4,4,4,1]);
    const rows=window.researchSource[lang].split('\n').filter(l=>/^\d/.test(l));
    assert.equal(rows.length,24);
    stages.flatMap(s=>s.questions).forEach((q,i)=>{
      const [number,title,...parts]=rows[i].split('|');
      assert.equal(+number,i+1);
      assert.equal(q.number,i+1);
      assert.equal(q.label[lang],title);
      assert.deepEqual(q.fields.map(f=>f.key),parts.map((part,j)=>part.startsWith('!')?undefined:'q'+number+'-'+j));
    });
  }
});

test('migration is idempotent, retains every old value once and never infers matrix cells',()=>{
  const old=Object.fromEntries(Array.from({length:37},(_,i)=>Array.from({length:7},(_,j)=>{
    const key='q'+(i+1)+'-'+j;
    return [key,key];
  })).flat());
  old['q34-0-other']='teacher';
  old['identity-0']='team';
  const migrated=migrateResearch(old);
  const {__legacy37,__worksheet,...current}=migrated;
  assert.deepEqual([...Object.values(current),...Object.values(__legacy37)].sort(),Object.values(old).sort());
  assert.equal(current['q12-3'],'q17-2');
  assert.equal(current['q18-8'],'q27-5');
  assert.equal(current['q22-0-other'],'teacher');
  assert.equal(current['q14-0'],undefined);
  const restored=JSON.parse(JSON.stringify(migrated));
  restored['q16-0']='edited';
  assert.deepEqual(migrateResearch(restored),restored);
  assert.match(legacyNotes(migrateResearch({'q19-2':0}),'he')[0],/לכל הדרישות/);
});

test('poster uses only corresponding answers, preserving manual and oversized text',()=>{
  const research={__worksheet:2,'q2-0':[0],'q9-0':[0],'q10-0':0,'q22-0':[1]};
  for (const n of [1,4,5,8,9,10,11,12,15,16,17,18,19,23,24]) {
    for(let i=0;i<9;i++)research['q'+n+'-'+i]??=n+'.'+i;
  }
  Object.assign(research,{'q20-0':0,'q20-1':1,'q20-2':2,'q22-1':'liked','q22-2':'change'});
  const fields=spaceCandidates(research,'he');
  assert.deepEqual(fields,{
    'poster-project':'16.0','solution-type':'','short-desc':'17.0',problem:'1.0',target:'ילדים – 4.0',
    research1:'8.0 – דרך הפעולה – 9.1',research2:'כן – 10.1 – 11.0 – 11.1',
    findings1:'12.0 – 12.1',findings2:'12.2 – 12.3',findings3:'12.4 – 12.5',
    question:'15.0 – 15.1',requirements1:'5.1',requirements2:'5.2',requirements3:'5.3',
    solution:'18.0 – 18.1 – 18.2 – 18.3 – 18.4 – 18.5 – 18.6 – 18.7 – 18.8',
    use1:'19.1',use2:'19.2',use3:'19.3',feedback:'1. מתאים, 2. מתאים חלקית, 3. עדיין לא ברור',
    improvement:'מורה – liked – change',value:'23.1 – 23.2',slogan:'24.0'
  });
  research['q10-0']=1;
  const next=prefillSpacePoster({research,values:{problem:'manual'}},'ar',{solution:12});
  assert.equal(next.values.problem,'manual');
  assert.equal(next.researchSuggestions.solution,fields.solution);
  assert.equal(next.values.research2,'لا – 11.0 – 11.1');
  assert.equal(next.values.target,'أطفال – 4.0');
});

test('worksheet and hub share progress for current and historical answers', () => {
  const old = {'q37-0':'last', 'q19-1':0};
  assert.deepEqual([...worksheetProgress(old).answered], [24]);
  assert.equal(old.__worksheet, undefined);
  const data = {__worksheet:2,'q1-0':' ', 'q2-0':[0], 'q10-1':'hidden', 'q14-8':0, 'q25-0':'future', 'q5-0':'note'};
  assert.deepEqual([...worksheetProgress(data).answered], [2,14]);
  for (let n=1;n<=24;n++) data['q'+n+'-'+([5,19,23].includes(n)?1:0)]='answer';
  assert.equal(worksheetProgress(data).answered.size,24);
  assert.equal(worksheetProgress(data).total,24);
});

test('resume targets the first lesson with an unanswered question', () => {
  const answers = {__worksheet:2};
  for (let n=1;n<=24;n++) {
    assert.equal(worksheetProgress(answers).lesson, n<=11 ? 5 : n<=15 ? 6 : 7);
    answers['q'+n+'-'+([5,19,23].includes(n)?1:0)]='text';
  }
  assert.equal(worksheetProgress(answers).lesson, null);
  answers['q2-0']=[];
  answers['q2-0-other']='hidden';
  assert.equal(worksheetProgress(answers).lesson, 5);
});

test('workspace resolves ten existing destinations without activating disabled modules',async()=>{
  const {workspaceDestinations}=await import('../spacetech/research-schema.js');
  const progress=worksheetProgress({__worksheet:2,'q1-0':'one','q24-0':'late'});
  const all=workspaceDestinations(['research','prompt','poster','pitch','presentation'],progress);
  assert.equal(all.length,10);
  assert.deepEqual(all.slice(0,6).map(s=>s.lesson),[5,5,6,7,7,7]);
  assert.deepEqual(all.slice(0,6).map(s=>s.resume),[2,6,12,16,20,null]);
  assert.deepEqual(workspaceDestinations(['poster','poster','other'],progress),[{module:'poster',station:7,lesson:8}]);
  assert.equal(all[5].answered,1);
  assert.equal(all.some(s=>'completed' in s),false);
});

test('partial, conditional, other and matrix responses count separately from completion',()=>{
  const data={__worksheet:2,'q2-0':[5],'q10-0':0,'q14-0':1,'q24-0':'yes'};
  assert.equal(worksheetProgress(data).answered.size,4);
  assert.deepEqual([...worksheetProgress(data).complete],[24]);
  data['q2-0-other']='other';
  data['q10-1']='example';
  for(let i=1;i<9;i++)data['q14-'+i]=i%3;
  assert.deepEqual([...worksheetProgress(data).complete],[2,10,14,24]);
});
