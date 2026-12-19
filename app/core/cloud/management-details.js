import { isPosterImage } from './poster-media-state.js';
import { participantNames, posterIdentityDefaults, posterLanguage } from './poster-identity.js';
import { AI_UI, WIZARD_UI } from '../../modules/prompt/wizard-strings.js';
import { researchFields } from '../../modules/biomimicry/research-fields.js';
import { appBasePath } from '../base-path.js';
import { loadProgramProfile } from '../program-profile.js';
import { MODULE_LABELS, normalizeResearchSections } from '../../modules/contract.js';
import { fields as productFields } from '../../modules/biomimicry/product-fields.js';
import { projectMedia } from '../../modules/biomimicry/media.js';
import { createPosterMedia } from '../../spacetech/poster-cloud.js';

async function readJson(path) {
  const response = await fetch(appBasePath() + path, { cache: 'no-store' });
  if (!response.ok) throw Error('network');
  return response.json();
}

// Only Portzot uses the external question catalog. Prefer historical snapshots.
async function pitchQuestions(poster, activity) {
  const pitch = poster.state.modules?.pitch;
  const saved = pitch?.state?.pitch_questions ?? pitch?.pitch_questions ??
    poster.state.pitch_questions ?? poster.pitch_questions ?? activity.pitch_questions;
  if (Array.isArray(saved)) return saved;
  if (!pitch) return [];
  const runtime = await readJson('cloud-runtime.json');
  const url = new URL('/rest/v1/pitch_questions', runtime.url);
  url.search = new URLSearchParams({ select:'id,label,order_index', is_active:'eq.true', order:'order_index.asc' });
  const response = await fetch(url, {
    headers: { apikey: runtime.publishableKey, 'Accept-Profile':'portzot' },
    credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error('network');
  return response.json();
}

function overrides(rows) {
  const result = new Map();
  if (!Array.isArray(rows)) return result;
  for (const row of rows) {
    const id = row?.id ?? row?.[0];
    const label = row?.label ?? row?.[1];
    if (typeof id === 'string' && (typeof label === 'string' ? label.trim() : label?.he || label?.ar))
      result.set(id, label);
  }
  return result;
}

export function roster(state) {
  if (state.rosterEdited) return participantNames(state.values?.['poster-students'] ?? state.participants).join(', ');
  return [...new Set(participantNames([
    state.participants, state.values?.['poster-students'], state.values?.students, state.values?.studentNames,
    ...Object.entries(state.values ?? {}).filter(([key]) => /^student\d+$/.test(key)).map(([, value]) => value),
  ]))].join(', ');
}

function append(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text ?? '';
  parent.append(node);
  return node;
}

function render(body, poster, activity, profile, content, download, fallbackLanguage) {
  const state = poster.state;
  const lang = posterLanguage(state, fallbackLanguage);
  body.lang = lang;
  body.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;min-width:0;text-align:start';
  const t = (he, ar) => (lang === 'ar' ? ar : he);
  function local(value) {
    const he = value?.he ?? value;
    return lang === 'ar' ? (value?.ar ?? profile.translations?.[he] ?? he) : he;
  }
  const labels = {
    id: t('מזהה פוסטר', 'معرّف الملصق'),
    code: t('קוד הקבוצה', 'رمز المجموعة'),
    activityId: t('מזהה פעילות', 'معرّف النشاط'),
    program: t('תוכנית', 'البرنامج'),
    school: t('בית ספר', 'المدرسة'),
    authority: t('רשות', 'السلطة'),
    instructors: t('מדריכים', 'المرشدون'),
    classGroup: t('כיתה', 'الصف'),
    grade: t('שכבה', 'المرحلة'),
    revision: t('גרסה', 'الإصدار'),
    createdAt: t('נוצר', 'تاريخ الإنشاء'),
    updatedAt: t('עודכן', 'آخر تحديث'),
    submittedAt: t('הוגש', 'تاريخ التقديم'),
    posterName: t('שם הפוסטר', 'اسم الملصق'),
    groupName: t('שם הקבוצה', 'اسم المجموعة'),
    title: t('כותרת', 'العنوان'),
    subtitle: t('כותרת משנה', 'العنوان الفرعي'),
    participants: t('חברי הקבוצה', 'أعضاء المجموعة'),
    participantCount: t('מספר חברי הקבוצה', 'عدد أعضاء المجموعة'),
    background: t('רקע הפוסטר', 'خلفية الملصق'),
    logo: t('לוגו', 'الشعار'),
    research: t('שאלות חקר', 'أسئلة البحث'),
    design: t('עיצוב', 'التصميم'),
    biomimicryReview: t('משוב', 'ملاحظات'),
    media: t('תמונות', 'الصور'),
    'poster-school': t('בית ספר', 'المدرسة'),
    'poster-class': t('כיתה', 'الصف'),
  };
  function field(parent, key, value, title = labels[key] ?? key, media = false) {
    if (value == null) return;
    const row = append(parent, 'div');
    row.style.marginBlock = '0.5em';
    row.dataset.field = key;
    append(row, 'strong', title);
    if (typeof value === 'object') {
      for (const [id, entry] of Object.entries(value))
        field(
          row,
          id,
          entry,
          Array.isArray(value) ? Number(id) + 1 : undefined,
          key === 'images' ? 'project' : media,
        );
      return;
    }
    if (isPosterImage(value)) {
      const img = append(row, 'img');
      img.alt = title;
      img.loading = 'lazy';
      img.style.maxWidth = '100%';
      img.src = value;
      return;
    }
    const answer = append(row, 'div', value);
    answer.dir = 'auto';
    if (/^[a-f0-9]{64}$/.test(value) && (media || /image|photo|hash/i.test(key))) {
      const btn = append(row, 'button', t('פתיחת תמונה', 'عرض الصورة'));
      btn.type = 'button';
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const src = await download(value, media !== true);
          const img = new Image();
          img.alt = title;
          img.style.maxWidth = '100%';
          img.src = src;
          await img.decode();
          btn.replaceWith(img);
        } catch {
          btn.textContent = t('טעינת התמונה נכשלה. ניסיון נוסף', 'تعذّر التحميل. إعادة المحاولة');
          btn.disabled = false;
        }
      };
    }
  }
  for (const key of [
    'id',
    'code',
    'activityId',
    'program',
    'createdAt',
    'updatedAt',
    'submittedAt',
    'revision',
  ])
    field(body, key, poster[key]);
  const defaults = posterIdentityDefaults(poster, activity);
  field(body, 'school', defaults['poster-school'][lang]);
  field(body, 'classGroup', defaults['poster-class'][lang]);
  for (const key of ['authority', 'grade', 'instructors']) field(body, key, activity[key]);
  const names = roster(state) || (!state.rosterEdited ? participantNames(poster.groupMembers ?? poster.participants).join(', ') : '');
  field(body, 'participants', names);
  field(body, 'participantCount', participantNames(names).length);
  for (const key of ['posterName', 'groupName', 'title', 'subtitle']) field(body, key, poster[key]);
  const { values = {}, modules = {}, participants, media, ...extra } = state;
  const remaining = new Map(Object.entries(values ?? {}));
  for (const [id, localized] of Object.entries(defaults)) {
    const value = remaining.get(id);
    if (state.identityAuto?.[id] !== false && (!String(value ?? '').trim() ||
        value === state.identityAuto?.[id] || Object.values(localized).includes(value))) {
      remaining.set(id, localized[lang]);
    }
  }
  remaining.delete('poster-students');
  if (typeof values?.students === 'string') remaining.delete('students');
  append(body, 'h3', local(profile.brand?.title ?? MODULE_LABELS.poster));
  if (profile.brand?.subtitle && !profile.fixedSubtitle) append(body, 'h4', local(profile.brand.subtitle));
  if (profile.fixedSubtitle) append(body, 'h4', local(profile.fixedSubtitle));
  const chapters = new Set();
  const questions = [...profile.questions];
  const schoolLabels = overrides(profile.program === 'portzot-derech'
    ? state.questions_config ?? poster.questions_config ?? activity.questions_config : null);
  if (profile.captionField?.id && !questions.some((q) => q.id === profile.captionField.id))
    questions.push(profile.captionField);
  for (const q of questions) {
    if (/^student\d+$/.test(q.id)) {
      remaining.delete(q.id);
      continue;
    }
    const boxId = profile.answerGroups?.find((group) => group.fields.includes(q.id))?.boxId ?? 'c-' + q.id;
    const box = profile.boxes?.find((item) => item.id === boxId);
    const chapter = profile.sectionHeadings?.find(
      (item) => box && box.left >= item.left && box.left < item.left + item.width,
    );
    if (chapter && !chapters.has(chapter)) {
      append(body, 'h3', local(chapter));
      chapters.add(chapter);
    }
    const heading =
      profile.fillGroups?.[q.id]?.[0] ??
      (box?.heading !== q.label?.he && box?.id === 'c-' + q.id ? box?.heading : null);
    if (heading) append(body, 'h4', local(heading));
    const legacy = Object.keys(profile.legacyFieldMap ?? {}).find(name => profile.legacyFieldMap[name] === q.id);
    const key = [q.id, q.bindTo, legacy].find(name => name && remaining.has(name)) ?? q.id;
    const [, base, ordinal] = q.id.match(/^(.+?)_(\d+)$/) ?? [];
    const variant = values?.productType ?? values?.['solution-type'] ?? state.productType;
    const dynamic = profile.dynamicQuestions?.[base ?? q.id]?.[variant]?.question;
    const label = dynamic ? dynamic + (ordinal ? ' ' + ordinal : '') : q.label ?? q.accessibleLabel ?? q.id;
    field(body, key, remaining.get(key) ?? '', local(schoolLabels.get(q.id) ?? label));
    remaining.delete(key);
  }
  for (const [key, value] of remaining) {
    if (!/^student\d+$/.test(key)) field(body, key, value, local(schoolLabels.get(key) ?? profile.legacyFieldLabels?.[key]));
  }
  for (const [key, value] of Object.entries(media ?? {})) {
    const index = ['main', 'one', 'two'].indexOf(key);
    field(body, key, value, local(profile.imageLabels?.[index]) ?? labels[key] ?? labels.media + ' · ' + key, true);
  }
  const moduleIds = new Set([...(profile.studentWorkspace?.modules ?? []), ...Object.keys(modules ?? {})]);
  for (const id of moduleIds) {
    if (!Object.hasOwn(modules ?? {}, id)) continue;
    const entry = modules[id];
    append(body, 'h3', local(MODULE_LABELS[id]) ?? id);
    const data = content[id] ?? {};
    const configured = id === 'pitch' && Array.isArray(content.pitchRows)
      ? overrides(content.pitchRows.filter(row => row && row.is_active !== false)
          .sort((a,b) => a.order_index - b.order_index)) : new Map();
    const pitchDefs = [...configured].map(([id,label]) => ({id,label}));
    const sections = id === 'research' ? (normalizeResearchSections(data, lang) ?? []) : [];
    if (pitchDefs.length || (!sections.length && data.questions && !data.sections)) {
      sections.push({ questions: [...pitchDefs, ...(data.questions ?? []).filter(q => !configured.has(q.id))] });
    }
    const source = entry?.state ?? entry;
    const bag = source?.answers ?? source?.values ?? source;
    if (data.title) append(body, 'h4', local(data.title));
    if (!bag || typeof bag !== 'object') {
      field(body, id, entry);
      continue;
    }
    const rest = new Map(Object.entries(bag));
    if (profile.program === 'biomimicry-elementary' && ['product', 'research'].includes(id)) {
      for (const [key, pair] of Object.entries(id === 'product' ? productFields : researchFields)) {
        field(body, key, rest.get(key), t(...pair));
        rest.delete(key);
      }
    }
    function ordered(parent, key, definitions) {
      if (!Array.isArray(definitions) || !parent?.[key] || typeof parent[key] !== 'object') return;
      const items = new Map(Object.entries(parent[key]));
      for (const def of definitions) {
        const name = String(def.id);
        field(body, name, items.get(name), local(def.label ?? def.title ?? name));
        items.delete(name);
      }
      for (const [name, value] of items) field(body, name, value);
      rest.delete(key);
    }
    if (bag === source) {
      if (id === 'presentation') ordered(source, 'notes', data.slides ?? [
        { id:'intro', title:{he:'הפתרון שלנו', ar:'حلّنا'} }
      ]);
      ordered(source, 'roles', data.presenterRoles);
      ordered(source, 'sections', pitchDefs.length ? sections[0].questions : data.sections ?? data.questions);
      for (const [container, key, defs] of [
        ['approvedPrompt', 'completions', data.fields],
        [
          'approvedSpeech',
          'edits',
          Object.entries(data.placeholders ?? {}).map(([id, label]) => ({ id, label })),
        ],
      ]) {
        if (!source[container]?.[key] || !Array.isArray(defs)) continue;
        ordered(source[container], key, defs);
        const siblings = { ...source[container] };
        delete siblings[key];
        rest.set(container, siblings);
      }
    }
    for (const section of sections) {
      if (section.title) append(body, 'h4', local(section.title));
      for (const q of section.questions ?? []) {
        const key = String(q.id ?? q.number);
        field(body, key, rest.get(key), [local(q.label), local(q.prompt)].filter(Boolean).join('\n') || key);
        rest.delete(key);
      }
    }
    if (id === 'prompt' && data.wizard) {
      const promptLabels = {
        ...WIZARD_UI,
        ...AI_UI,
        name: WIZARD_UI.nameLabel,
        purpose: WIZARD_UI.purposeLabel,
        domain: WIZARD_UI.domainQuestion,
      };
      for (const [key, value] of rest)
        field(body, key, value, local(promptLabels[key] ?? data.wizard.chipGroups?.[key]?.label));
    } else {
      for (const [key, value] of rest) field(body, key, value);
    }
    if (bag !== source)
      for (const [key, value] of Object.entries(source)) if (value !== bag) field(body, key, value);
    if (source !== entry)
      for (const [key, value] of Object.entries(entry)) if (key !== 'state') field(body, key, value);
  }
  for (const [key, value] of Object.entries(extra)) {
    if (['identityAuto', 'rosterEdited'].includes(key)) continue;
    if (['questions_config','pitch_questions'].includes(key) && profile.program === 'portzot-derech') continue;
    const parent = key === 'design' ? append(body, 'details') : body;
    if (parent !== body) append(parent, 'summary', labels.design);
    field(parent, key, value);
  }
}

// Fetch on expansion, never open an editor, restore a local draft or start a group session.
export function mountPosterDetails(card, program, summary, activity, load, getBearer, arabic, downloadArchived) {
  const panel = append(card, 'details');
  panel.className = 'poster-details';
  panel.style.cssText = 'grid-column:1/-1;min-width:0';
  append(panel, 'summary', arabic ? 'الأسئلة والإجابات والمنتجات' : 'שאלות, תשובות ותוצרים').style.cursor =
    'pointer';
  const body = append(panel, 'div');
  let generation = 0;
  panel.ontoggle = async () => {
    const ticket = ++generation;
    body.replaceChildren();
    if (!panel.open) return;
    body.textContent = arabic ? 'جارٍ التحميل…' : 'בטעינה…';
    try {
      const [poster, registry] = await Promise.all([load(), readJson('programs/registry.json')]);
      if (
        !poster?.state ||
        poster.id !== summary.id ||
        poster.activityId !== activity.id ||
        (poster.program && poster.program !== program)
      )
        throw Error('denied');
      const profile = await loadProgramProfile(program, registry[program], readJson);
      const content = Object.create(null);
      if (program === 'portzot-derech')
        content.pitchRows = await pitchQuestions(poster, activity).catch(() => []);
      await Promise.all(
        Object.keys(poster.state.modules ?? {}).map(async (id) => {
          const path = profile.moduleContent?.[id];
          if (typeof path === 'string') content[id] = await readJson(path).catch(() => null);
        }),
      );
      if (ticket !== generation || !panel.isConnected || !panel.open) return;
      body.replaceChildren();
      async function download(hash, project) {
        if (downloadArchived) return downloadArchived(hash);
        const access = { bearer: getBearer(), program };
        if (!access.bearer) throw Error('denied');
        if (registry[program].managementBackend === 'legacy')
          return createPosterMedia(poster.id, access).download(hash);
        const runtime = await readJson('cloud-runtime.json');
        const endpoint = new URL(runtime.url);
        if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname))
          throw Error('denied');
        const blob = await projectMedia({ runtime, access, poster }, project).read(hash);
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      }
      render(body, poster, activity, profile, content, download, arabic ? 'ar' : 'he');
    } catch {
      if (ticket === generation) body.textContent = arabic ? 'تعذّر تحميل الملصق' : 'טעינת הפוסטר נכשלה';
    }
  };
}
