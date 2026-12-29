import { appBasePath } from '../base-path.js';
import { element } from '../../modules/contract.js';
import { clearGroupSession, loadGroupSession, saveGroupSession } from './group-session.js';
import { newSessionToken } from './module-cloud.js';
import { preparePosterRoster } from './poster-identity.js';
import { contentKey, sameContent } from './request-savings.js';

let configRequest;

export async function researchGroupRequest(action, params = {}, access = {}) {
  configRequest ??= fetch(new URL(appBasePath() + 'cloud-runtime.json', location.origin), { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw Error('network');
      return response.json();
    }).catch(error => { configRequest = null; throw error; });
  const config = await configRequest;
  const response = await fetch(config.url.replace(/\/$/, '') + '/rest/v1/rpc/research_group_workspace', {
    method: 'POST',
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20000),
    headers: {
      apikey: config.publishableKey,
      'Content-Type': 'application/json',
      ...(access.bearer ? { Authorization: 'Bearer ' + access.bearer } : {}),
    },
    body: JSON.stringify({ p_action: action, p: {
      ...params, ...(access.program ? { program: access.program } : {}),
      ...(access.session ? { session: access.session } : {}),
    } }),
  });
  const result = await response.json();
  if (result.code === 'PGRST202') return null;
  if (!response.ok) throw Error('network');
  if (result.error) throw Error(result.error);
  return result;
}

export async function resumeResearchGroup(code, language, program) {
  const session = newSessionToken();
  const result = await researchGroupRequest('resume', { code }, { session, program });
  if (!result) throw Error('network');
  if (program && (result.program !== program || !result.linked)) throw Error('code');
  clearGroupSession();
  saveGroupSession({ program: result.program, posterId: result.id, session, code, researchWorkspace: result.linked });
  const url = new URL(appBasePath() + result.program + '/hub/', location.origin);
  url.search = new URLSearchParams({ mode: 'cloud', lang: language, enter: '1' });
  location.assign(url);
}

const fieldLabels = {
  name: ['שם ההמצאה', 'اسم الاختراع'],
  product_type: ['סוג המוצר', 'نوع المنتج'],
  audience: ['קהל היעד', 'الفئة المستهدفة'],
  solution: ['הרעיון שלנו – מה הפתרון ואיך הוא פועל?', 'فكرتنا – ما الحل وكيف يعمل؟'],
  organism: ['מקור ההשראה מהטבע', 'مصدر الإلهام من الطبيعة'],
  inspiration: ['איזו תכונה מהטבע אימצנו במוצר?', 'ما الخاصية التي استوحيناها من الطبيعة في المنتج؟'],
  ai_application: ['מה הבינה המלאכותית עושה בפתרון?', 'ما وظيفة الذكاء الاصطناعي في الحل؟'],
  safety_fit: ['הקשר לתחום הבטיחות', 'العلاقة بمجال السلامة'],
  spinoff: ['איזו טכנולוגיית חלל נתנה לנו השראה?', 'ما تقنية الفضاء التي ألهمتنا؟'],
  topic_fit: ['כיצד הפתרון קשור לנושא הפעילות?', 'كيف يرتبط الحل بموضوع النشاط؟'],
};

const productLabels = {
  'מוצר פיזי': 'منتج مادي', 'אפליקציה': 'تطبيق', 'משחק': 'لعبة',
  'אתר אינטרנט': 'موقع إلكتروني', 'מערכת חכמה': 'نظام ذكي',
  'מוצר חכם': 'منتج ذكي', 'מערכת דיגיטלית': 'نظام رقمي', 'אחר': 'آخر',
};
const productIds = { physical: 'מוצר פיזי', app: 'אפליקציה', web: 'אתר אינטרנט',
  website: 'אתר אינטרנט', smart: 'מוצר חכם', digital: 'מערכת דיגיטלית' };
const defaultMap = { name: 'poster-project', audience: 'target', solution: 'solution' };
const programMaps = {
  'portzot-derech': { name: 'projectName', audience: 'audience', solution: 'solution' },
  'rokhim-olam': { name: 'poster-project', audience: 'org', solution: 'sol' },
  'biomimicry-elementary': { name: 'poster-project', solution: 'product', organism: 'organism', inspiration: 'solution' },
  'biomimicry-middle': { name: 'poster-project', organism: 'organism', solution: 'solution' },
  'artificial-intelligence': { ...defaultMap, ai_application: 'ai-integration' },
  'applied-ai': { ...defaultMap, ai_application: 'ai-integration' },
  spacetech: { ...defaultMap, spinoff: 'research2' },
};

const baseFields = ['name', 'product_type', 'audience', 'solution'];
const extraFields = {
  spacetech: ['spinoff'],
  'biomimicry-elementary': ['organism', 'inspiration'],
  'biomimicry-middle': ['organism', 'inspiration'],
  'artificial-intelligence': ['ai_application'],
  'applied-ai': ['ai_application'],
};

function mappedFields(profile) {
  return programMaps[profile.program] ?? defaultMap;
}

export function proposalFields(profile, group) {
  const isAi = profile.program === 'artificial-intelligence' || profile.program === 'applied-ai';
  const safetyRequired = isAi && group.topics.includes('בטיחות');
  const relevant = [...new Set([...baseFields, ...(extraFields[profile.program] ?? []),
    ...group.fields.map(field => field.key).filter(key => Object.hasOwn(fieldLabels, key)),
    ...(safetyRequired ? ['safety_fit'] : [])])]
    .filter(key => (key !== 'topic_fit' || (!isAi && group.topics.length)) && (key !== 'safety_fit' || safetyRequired));
  const types = profile.productTypes.map(type => productIds[type.id]).filter(Boolean);
  const configured = group.fields.find(field => field.key === 'product_type')?.options ?? Object.keys(productLabels);
  const allowed = new Set(types.length ? types : configured);
  const previousType = group.proposal?.product_type;
  if (previousType) allowed.add(previousType);
  return relevant.map(key => ({ key, labels: fieldLabels[key], options: key === 'product_type' ? [...allowed] : null }));
}

const hasAnswer = value => typeof value === 'string' && value.trim().length > 0;

export function existingProposal(profile, values) {
  const proposal = {};
  for (const [key, id] of Object.entries(mappedFields(profile))) {
    const answer = hasAnswer(values[id]) ? values[id] : values['c-' + id];
    if (hasAnswer(answer)) proposal[key] = answer;
  }
  const type = values['solution-type'] ?? values.productType;
  if (productIds[type]) proposal.product_type = productIds[type];
  return proposal;
}

export function prefillResearchPoster(profile, draft, group) {
  if (!group?.linked) return draft;
  const values = { ...draft.values };
  for (const [key, id] of Object.entries(mappedFields(profile))) {
    if (hasAnswer(group.proposal[key]) && !draft.researchTransfer?.edited?.[id] &&
        !draft.biomimicryReview?.edited?.[id] && !hasAnswer(values[id]) && !hasAnswer(values['c-' + id])) {
      const limit = profile.questions.find(question => question.id === id)?.maxLength;
      // Preserve the full answer in the original proposal. The poster keeps its existing limits.
      if (['spacetech', 'premium', 'biomimicry-elementary'].includes(profile.program) &&
          limit && group.proposal[key].length > limit) continue;
      values[id] = limit ? Array.from(group.proposal[key]).slice(0, limit).join('') : group.proposal[key];
    }
  }
  const isPortzot = profile.program === 'portzot-derech';
  const typeField = isPortzot ? 'productType' : 'solution-type';
  const savedType = group.proposal.product_type;
  const type = profile.productTypes.find(option => productIds[option.id] === savedType
    || (option.id === 'smart' && savedType === 'מערכת חכמה'));
  if (!values[typeField] && type && !draft.researchTransfer?.edited?.[typeField]) values[typeField] = type.id;
  const filled = preparePosterRoster({ ...draft, values }, group.members);
  if (isPortzot && !draft.rosterEdited) filled.participants?.slice(0, 3).forEach((name, index) => {
    const key = 'student' + (index + 1);
    if (!hasAnswer(values[key]) && hasAnswer(name)) filled.values[key] = name;
  });
  return filled;
}

export async function researchGroupForPoster(profile, posterId, access) {
  const current = loadGroupSession(profile.program);
  const ownsGroup = current?.posterId === posterId && current.session === access.session && Boolean(access.session);
  try {
    const group = await researchGroupRequest('load', { id: posterId }, { ...access, program: profile.program });
    if (group?.linked && ownsGroup) {
      const latest = loadGroupSession(profile.program);
      if (latest?.posterId === posterId && latest.session === access.session) {
        saveGroupSession({ ...latest, researchWorkspace: true });
      }
    }
    return group;
  } catch (error) {
    if (ownsGroup && current.researchWorkspace) throw error;
    return null;
  }
}

export function mountResearchGroup(container, { profile, group, initial, language, save, onDone, onBack, step, inline = false }) {
  const L = (he, ar) => language === 'ar' ? ar : he;
  const form = element('form', { className: 'module-section research-approval-form', lang: language, dir: 'rtl' });
  const fields = step === 'roster' ? [] : proposalFields(profile, group);
  const stored = { ...initial, ...Object.fromEntries(Object.entries(group.proposal).filter(([, value]) => hasAnswer(value))) };
  const isRoster = step === 'roster';
  const hasPrefilled = !isRoster && fields.some(({ key }) => hasAnswer(stored[key]) && !hasAnswer(group.proposal[key]));
  if (!inline) form.append(element('h2', { textContent: isRoster
    ? L('הכרת הקבוצה', 'التعرّف إلى المجموعة')
    : L('הרעיון שלנו – אפיון ראשוני', 'فكرتنا – التوصيف الأولي') }));
  if (!inline) form.append(element('p', { textContent: [L('קבוצה ', 'المجموعة ') + group.number,
    !isRoster && group.members.length ? group.members.join(', ') : ''].filter(Boolean).join(' · ') }));
  if (group.feedback) form.append(element('p', { textContent: L('הערה לתיקון', 'ملاحظة للتصحيح') + ' — ' + group.feedback }));
  const label = (text, control, parent = form) => {
    parent.append(element('label', { className: 'module-field' }, [element('span', { textContent: text }), control]));
    return control;
  };
  let readForm;
  if (inline) {
    const name = label(L('שם הקבוצה (רשות)', 'اسم المجموعة (اختياري)'),
      element('input', { name: 'groupName', value: group.name || '', maxLength: 80 }));
    form.classList.add('group-details');
    const count = label(L('מספר חברי הקבוצה', 'عدد أعضاء المجموعة'),
      element('select', { id: 'pc-cnt', name: 'memberCount' }));
    const roster = element('div', { id: 'pcf', className: 'pgrid' });
    form.append(roster);
    function renderMembers(size, names = []) {
      window.PosterDraftFields.renderParticipants(count, roster, size, names, language === 'ar', L('שם', 'الاسم'));
      for (const input of roster.querySelectorAll('input')) {
        input.name = 'members';
        input.maxLength = 80;
        input.required = true;
      }
    }
    renderMembers(group.members.length, group.members);
    count.addEventListener('change', () => renderMembers(count.value));
    readForm = () => ({
      name: name.value.trim(),
      members: Array.from(roster.querySelectorAll('input'), input => input.value.trim()),
      proposal: group.proposal,
    });
  } else if (isRoster) {
    const count = label(L('מספר חברי הקבוצה', 'عدد أعضاء المجموعة'), element('select'));
    for (let n = 1; n <= 8; n++) count.add(new Option(String(n), String(n)));
    count.value = String(group.members.length || 1);
    const roster = element('div');
    form.append(roster);
    const names = [...group.members];
    function resize() {
      [...roster.querySelectorAll('input')].forEach((input, index) => { names[index] = input.value; });
      roster.replaceChildren();
      for (let index = 0; index < Number(count.value); index++) {
        label(L('שם מלא ', 'الاسم الكامل ') + (index + 1),
          element('input', { value: names[index] ?? '', maxLength: 80, required: true }), roster);
      }
    }
    resize();
    count.addEventListener('change', resize);
    readForm = () => ({ name: group.name, members: [...roster.querySelectorAll('input')].map(input => input.value.trim()),
      proposal: group.proposal });
  } else {
    const controls = new Map();
    for (const { key, labels, options } of fields) {
      const input = options ? element('select') : element('textarea', { rows: 2, maxLength: 2000 });
      input.name = key;
      if (options) {
        input.add(new Option(L('בחרו', 'اختاروا'), ''));
        for (const option of options) input.add(new Option(language === 'ar' ? productLabels[option] ?? option : option, option));
      }
      input.value = stored[key] ?? '';
      input.required = true;
      controls.set(key, input);
      label(L(...labels) + (key === 'topic_fit' ? ' — ' + group.topics.join(', ') : ''), input);
    }
    readForm = () => ({ name: group.name, members: group.members,
      proposal: Object.fromEntries([...controls].map(([key, input]) => [key, input.value.trim()])) });
  }

  const button = element('button', { type: 'submit', className: 'shell-btn', textContent: inline ? L('שמירה', 'حفظ') : isRoster ? L('המשך', 'متابعة') : L('שמירה והמשך', 'حفظ ومتابعة') });
  const status = element('output');
  status.setAttribute('aria-live', 'polite');
  const actions = element('div', { className: 'research-approval-actions' }, [button, status]);
  form.append(actions);
  container.append(form);
  let timer;
  let saving;
  let dirty = false;
  let conflict = false;
  let version = group.version;
  let latestGroup = group;
  // The first save may also sync the linked idea, so only a save acknowledged
  // by this form establishes content that need not be sent again.
  let acknowledged = null;
  const groupKey = ({ name, members, proposal }) => typeof name === 'string' && Array.isArray(members) &&
    proposal && typeof proposal === 'object' ? contentKey({ name, members, proposal }) : null;
  async function persist() {
    if (conflict) return false;
    if (saving) {
      if (!(await saving)) return false;
      return persist();
    }
    if (!dirty) return true;
    const data = readForm();
    if (inline && (!data.members.length || data.members.length > 8 || data.members.some(value => !value || value.length > 80))) {
      status.textContent = L('יש להזין 1–8 שמות, עד 80 תווים לכל שם.', 'أدخلوا من اسم واحد إلى 8 أسماء، حتى 80 حرفًا لكل اسم.');
      return false;
    }
    if (data.members.some(name => !name)) return false;
    dirty = false;
    const sent = groupKey(data);
    if (sameContent(acknowledged, sent)) {
      if (inline) onDone(latestGroup);
      status.textContent = L('נשמר', 'تم الحفظ');
      return true;
    }
    acknowledged = null;
    saving = (async () => {
      try {
        const result = await save({ ...data, version });
        if (!result) throw Error('network');
        version = result.version;
        if (Number.isSafeInteger(result.version) && sameContent(groupKey(result), sent)) acknowledged = sent;
        latestGroup = { ...latestGroup, ...data, ...result };
        if (inline) onDone(latestGroup);
        status.textContent = L('נשמר', 'تم الحفظ');
        return true;
      } catch (error) {
        dirty = true;
        conflict = error.message === 'conflict';
        status.textContent = conflict
          ? L('המידע עודכן בחלון אחר. העתיקו את העריכה וטענו את העמוד מחדש.', 'حُدّثت المعلومات في نافذة أخرى. انسخوا التعديل وأعيدوا تحميل الصفحة.')
          : L('השמירה לא הצליחה. נסו שוב.', 'تعذّر الحفظ. حاولوا مجددًا.');
        return false;
      } finally { saving = null; }
    })();
    return saving;
  }
  form.addEventListener('input', () => {
    dirty = true;
    if (inline) status.textContent = '';
    clearTimeout(timer);
    timer = setTimeout(() => { if (container.isConnected && form.isConnected) void persist(); }, 650);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    clearTimeout(timer);
    button.disabled = true;
    try {
      dirty ||= hasPrefilled && latestGroup === group;
      if (await persist() && !inline) { window.removeEventListener('beforeunload', warn); await onDone(latestGroup); }
    } finally { button.disabled = false; }
  });
  if (onBack) {
    const back = element('button', { type: 'button', className: 'shell-btn', textContent: L('יציאה למרחב החקר', 'العودة إلى مساحة البحث') });
    back.addEventListener('click', async () => {
      clearTimeout(timer);
      if (await persist()) { window.removeEventListener('beforeunload', warn); onBack(); }
    });
    actions.append(back);
  }
  function warn(event) {
    if (!form.isConnected) {
      window.removeEventListener('beforeunload', warn);
    } else if (dirty || saving) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  window.addEventListener('beforeunload', warn);
  return { form, flush: persist };
}
