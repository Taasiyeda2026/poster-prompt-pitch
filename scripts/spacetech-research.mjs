import { readFileSync, writeFileSync } from 'node:fs';

const path = 'app/spacetech/research-data.js';
const script = readFileSync(new URL('../'+path, import.meta.url),'utf8');
const source = JSON.parse(script.slice(script.indexOf('{'), script.lastIndexOf('}')+1));

function parse(raw, lang) {
  const stages = [];
  for (const line of raw.split('\n').slice(2)) {
    const [id, title, ...parts] = line.split('|');
    if (id.startsWith('@')) {
      stages.push({id: stages.length+1, lesson:[5,5,6,7,7,8][stages.length],
        title:{[lang]:id.slice(1)}, intro:{[lang]:title}, questions:[]});
      continue;
    }
    const fields = parts.map((part,i) => {
      if (part.startsWith('!')) return {instruction:part.slice(1)};
      const key = 'q'+id+'-'+i;
      if (/^[#%]/.test(part)) return {key,kind:part[0]==='#'?'multi':'choice',options:part.slice(1).split(';')};
      return {key,kind:'text',label:part,...(key==='q10-1'?{when:{'q10-0':0}}:{})};
    });
    const question = {number:Number(id),label:{[lang]:title},fields};
    if (fields.length===1) {
      question.kind=fields[0].kind;
      if (fields[0].options) question.options=fields[0].options;
      else question.prompt={[lang]:fields[0].label};
    } else question.kind=id==='14'?'matrix':'group';
    stages.at(-1).questions.push(question);
  }
  return {stages};
}

const content = {schemaVersion:1,module:'research',program:'spacetech',approvalNeeded:false,
  sourceProvenance:{path},locales:{he:parse(source.he,'he'),ar:parse(source.ar,'ar')}};
writeFileSync(new URL('../app/modules/content/spacetech/research.json',import.meta.url),JSON.stringify(content,null,2)+'\n');
