import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyAiPoster,generatePrompt} from '../modules/prompt/wizard-generate.js';
import {posterFieldValues} from '../modules/contract.js';
const content=JSON.parse(readFileSync(new URL('../modules/content/artificial-intelligence/prompt.json',import.meta.url),'utf8'));
const {wizard}=content;
const poster={'poster-project':'מיזם בדיקה','short-desc':'עוזר אישי','target':'תלמידים','problem':'קושי בתכנון','solution':'תכנון משימות','ai-integration':'המלצות מותאמות','requirements1':'ממשק נגיש','use1':'מזינים משימה','use2':'מקבלים המלצה','poster-school':'PRIVATE','ai-tool-1':'DESIGN_TOOL'};
test('prefill latest poster, exclude identities and development tool names, preserve edits',()=>{
 let state=applyAiPoster({kind:'',values:{},step:0}, {...poster,'solution-type':'app'},wizard.productTypes,'he');
 assert.equal(state.kind,'app');assert.equal(state.values.aiIntegration,poster['ai-integration']);assert.equal(state.values.operation,'מזינים משימה\nמקבלים המלצה');
 state.values.appearance='מסך נקי';state.outputs=[{body:'old'}];state.step=2;
 const unchanged=applyAiPoster(state,{...poster,'solution-type':'app'},wizard.productTypes,'he');
 assert.equal(unchanged.step,2);assert.equal(unchanged.values.appearance,'מסך נקי');
 const stored = JSON.parse(JSON.stringify(state));
 stored.posterContext = Object.fromEntries(Object.entries(stored.posterContext).reverse());
 assert.deepEqual(applyAiPoster(stored,{...poster,'solution-type':'app'},wizard.productTypes,'he').outputs,state.outputs);
 state.values.purpose='תיאור שהקבוצה ערכה';
 state.values.target='';
 const updated=applyAiPoster(state,{...poster,'solution-type':'web','ai-integration':'זיהוי תמונות'},wizard.productTypes,'ar');
 assert.equal(updated.kind,'web');assert.equal(updated.values.aiIntegration,'זיהוי תמונות');assert.equal(updated.step,2);assert.equal(updated.outputs.length,0);
 assert.equal(updated.values.operation,'מזינים משימה\nמקבלים המלצה');assert.equal(updated.values.appearance,'מסך נקי');
 assert.equal(updated.values.purpose,'תיאור שהקבוצה ערכה');
 assert.equal(updated.values.target,'');
 assert.ok(!JSON.stringify(updated).includes('PRIVATE'));assert.ok(!JSON.stringify(updated).includes('DESIGN_TOOL'));
});
for(const [kind,ratio,lang] of [['app','9:16','he'],['web','16:9','ar'],['smart','1:1','he']]){
 test(kind+' uses three independent AI-specific views',()=>{
  const state=applyAiPoster({kind:'',values:{},step:0},{...poster,'solution-type':kind},wizard.productTypes,lang);
  state.values.colors=[0];state.values.space=[0];
  const result=generatePrompt(wizard,state);
  assert.ok(result.includes(ratio));assert.ok(result.includes('המלצות מותאמות'));assert.ok(result.includes('AI IN THE SOLUTION'));
  assert.equal((result.match(/IMAGE [123] —/g)||[]).length,3);assert.ok(!/Space technology inspiration|PRIVATE|DESIGN_TOOL/.test(result));
  assert.ok(result.includes(lang==='ar'?'Arabic (RTL)':'Hebrew (RTL)'));
  assert.ok(result.includes(wizard.chipGroups.colors.choices[0].he));
 });
}
test('local poster drafts expose values',()=>assert.deepEqual(posterFieldValues({version:1,values:{'poster-project':'test'}}),{'poster-project':'test'}));
test('other templates retain existing generator',()=>assert.match(generatePrompt({},{kind:'app',values:{}}),/MAIN INTERFACE/));
