// Each row lists the old field keys in new display order. Keep instruction
// slots empty so field indices match the pipe-delimited worksheet.
const fields = [
  ['1-0'], ['2-0'], ['3-0'], ['5-0'], [null,'7-1','7-2','7-3'],
  ['8-0'], ['9-0','11-0'], ['10-0'], ['12-0','12-1'], ['14-0','14-1'], ['15-0','15-1'],
  ['16-0','17-1','16-1','17-2','16-2','17-3'], ['18-0'], [], ['20-0','21-0'],
  ['23-0'], ['24-0'], ['25-1','26-1','27-1','25-2','26-2','27-3','25-3','26-3','27-5'],
  [null,'29-1','29-2','29-3'], ['33-2','33-4','33-6'], ['32-0'],
  ['34-0','35-1','35-2'], [null,'36-1','36-2'], ['37-0']
];

export function migrateResearch(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { __worksheet: 2 };
  if (data.__worksheet === 2) return data;
  const next = {}, legacy = {};
  for (const [key,value] of Object.entries(data)) {
    if (/^q\d+-/.test(key)) legacy[key] = value;
    else next[key] = value;
  }
  fields.forEach((row,i) => row.forEach((old,j) => {
    if (!old) return;
    for (const suffix of ['', '-other']) {
      const key = 'q'+old+suffix;
      if (!Object.hasOwn(legacy,key)) continue;
      next['q'+(i+1)+'-'+j+suffix] = legacy[key];
      delete legacy[key];
    }
  }));
  // A general idea rating cannot be expanded into three independent ratings.
  // Retain removed questions and free-form notes without scoring them.
  if (Object.keys(legacy).length) next.__legacy37 = legacy;
  next.__worksheet = 2;
  return next;
}

export function researchLabel(answers, language, kind, index) {
  const idea = kind === 'idea';
  const key = idea ? 'q12-'+(2*index) : 'q5-'+(index+1);
  const name = language === 'ar' ? (idea?'الفكرة':'المتطلب') : (idea?'רעיון':'דרישה');
  const text = answers[key] || (!idea && answers.__legacy37?.['q33-'+(index*2+1)]);
  return name+' '+(index+1)+(text?' · '+text:'');
}

// Historical notes stay available without creating extra editable questions.
export function legacyNotes(answers, lang) {
  const ar = lang === 'ar';
  const labels = ar ? {
    4:'الصعوبة',6:'أهمية الحل',13:'ما تعلّمناه',19:'تقييم الفكرة',22:'ميزة الفكرة',
    27:'سبب الحاجة إلى الوسيلة',28:'تكامل المكوّنات',30:'نقاط الفحص',31:'طريقة الفحص',33:'المتطلب'
  } : {
    4:'הקושי',6:'חשיבות הפתרון',13:'מה למדנו',19:'התאמת רעיון',22:'יתרון הרעיון',
    27:'נחיצות האמצעי',28:'שילוב המרכיבים',30:'נושאים לבדיקה',31:'דרך הבדיקה',33:'דרישה'
  };
  const ratings = ar ? ['تستوفي جميع المتطلبات','تستوفي بعض المتطلبات','لا تستوفي المتطلبات']
    : ['מתאים לכל הדרישות','מתאים לחלק מהדרישות','אינו מתאים'];
  const checks = ar ? ['الاستجابة للمشكلة','الملاءمة للمستخدمين','سهولة الاستخدام','السلامة','تكامل المكوّنات والقدرات','استيفاء المتطلبات','أمر آخر']
    : ['מענה לבעיה','התאמה למשתמשים','נוחות השימוש','בטיחות','שילוב המרכיבים והיכולות','עמידה בדרישות','אחר'];
  const notes = [];
  for (const [key,value] of Object.entries(answers.__legacy37 ?? {})) {
    const [n,i] = key.slice(1).split('-').map(Number);
    let label = labels[n] || key;
    if ([19,27,33].includes(n)) label += ' '+Math.ceil(i/2);
    const text = n===19 ? ratings[value] : Array.isArray(value) && n===30
      ? value.map(index=>checks[index]).join(', ') : value;
    if (text) notes.push(label+' — '+text);
  }
  return notes;
}

// Existing destinations only. A station does not grant access or imply completion.
// O-02 keeps the summary with lesson 7 without renumbering saved answers.
export const worksheetSections = Object.freeze([
  [5,1,5],[5,6,11],[6,12,15],[7,16,19],[7,20,23],[7,24,24],
].map(([lesson,first,last],i)=>Object.freeze({section:i+1,lesson,first,last})));

export function workspaceDestinations(enabled,progress){
  const result=[];
  for(const id of ['research','poster','prompt','pitch','presentation']){
    if(!enabled.includes(id))continue;
    if(id==='research'){
      for(const info of worksheetSections){
        const {first,last}=info;
        const questions=Array.from({length:last-first+1},(_,i)=>first+i);
        result.push({...info,module:id,station:info.section,
          complete:questions.filter(q=>progress.complete.has(q)).length,
          answered:questions.filter(q=>progress.answered.has(q)).length,
          resume:questions.find(q=>!progress.complete.has(q))??null});
      }
    }else if(['poster','prompt','pitch','presentation'].includes(id)){
      const station={poster:7,prompt:8,pitch:9,presentation:10}[id];
      result.push({module:id,station,lesson:station<=8?8:9});
    }
  }
  return result;
}

const multiple={2:6,3:6,9:7,13:4,22:5};
function completeQuestion(answers,n){
  const row=n===14?Array(9).fill(true):fields[n-1];
  return row.every((field,i)=>{
    if(field===null || (n===10 && i===1 && answers['q10-0']!==0))return true;
    const key='q'+n+'-'+i, value=answers[key];
    if(i===0 && multiple[n]){
      const size=multiple[n];
      return Array.isArray(value)&&value.length>0&&value.every(v=>Number.isInteger(v)&&v>=0&&v<size)
        &&(!value.includes(size-1)||Boolean(answers[key+'-other']?.trim?.()));
    }
    if(n===14||n===20||(n===10&&i===0))return Number.isInteger(value)&&value>=0&&value<3;
    return typeof value==='string'&&!!value.trim();
  });
}

// Count answered questions, independently of the lesson currently displayed.
export function worksheetProgress(data) {
  const answers = migrateResearch(data);
  const answered = new Set();
  for (const [key, value] of Object.entries(answers)) {
    const match = /^q([1-9]\d*)-(\d+)(?:-other)?$/.exec(key);
    if (!match) continue;
    const number = Number(match[1]);
    const index = Number(match[2]);
    if (number > fields.length || index >= (number === 14 ? 9 : fields[number - 1].length)) continue;
    if (number !== 14 && fields[number - 1][index] === null) continue;
    if (key === 'q10-1' && answers['q10-0'] !== 0) continue;
    if (key.endsWith('-other') && Array.isArray(answers[key.slice(0, -6)])) continue;
    if (Array.isArray(value) ? value.length : typeof value === 'number' || (typeof value === 'string' && value.trim())) {
      answered.add(number);
    }
  }
  const firstGap = fields.findIndex((_, i) => !answered.has(i + 1)) + 1;
  const lesson = worksheetSections.find(s=>s.first<=firstGap && s.last>=firstGap)?.lesson ?? null;
  const complete=new Set([...answered].filter(n=>completeQuestion(answers,n)));
  return { answered, complete, total: fields.length, lesson };
}
