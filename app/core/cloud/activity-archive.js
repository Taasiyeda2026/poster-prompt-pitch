import { mountPosterDetails } from './management-details.js';
import {professionalPdfLabel} from './direct-poster-pdf.js';
import { ACTIVE_ACTIVITY_SEASON, filterActiveSeasonActivities, isActiveSeason, seasonLabel } from './active-season.js';

let runtimePromise;

async function cloudConfig() {
  if (window.posterCloudConfig?.url && window.posterCloudConfig?.publishableKey) {
    return window.posterCloudConfig;
  }
  if (!runtimePromise) {
    runtimePromise = fetch(new URL('../../cloud-runtime.json', import.meta.url), { cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error('network');
        return response.json();
      })
      .then(config => {
        const endpoint = new URL(config.url);
        const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
        if (endpoint.username || endpoint.password ||
            !(endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && loopback)) ||
            typeof config.publishableKey !== 'string' || !config.publishableKey) {
          throw new Error('denied');
        }
        return { ...config, url: config.url.replace(/\/$/, '') };
      });
  }
  return runtimePromise;
}
const programLabels = {
  he: {
    spacetech: 'טכנולוגיות החלל',
    premium: 'פרימיום',
    'portzot-derech': 'פורצות דרך',
    'rokhim-olam': 'רוקחים עולם',
    'biomimicry-elementary': 'ביומימיקרי יסודי',
    'biomimicry-middle': 'ביומימיקרי חטיבה',
    'artificial-intelligence': 'בינה מלאכותית',
    'applied-ai': 'יישומי AI',
  },
  ar: {
    spacetech: 'تكنولوجيا الفضاء',
    premium: 'ريادة الأعمال – بريميوم',
    'portzot-derech': 'رائدات المستقبل',
    'rokhim-olam': 'صيادلة المستقبل',
    'biomimicry-elementary': 'المحاكاة الحيوية (ابتدائي)',
    'biomimicry-middle': 'المحاكاة الحيوية (إعدادي)',
    'artificial-intelligence': 'الذكاء الاصطناعي',
    'applied-ai': 'تطبيقات الذكاء الاصطناعي',
  },
};

async function archiveRequest(action, params, bearer) {
  const cloud = await cloudConfig();
  const response = await fetch(cloud.url + '/rest/v1/rpc/poster_activity_archive', {
    method: 'POST',
    headers: {
      apikey: cloud.publishableKey,
      'Content-Type': 'application/json',
      ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
    },
    body: JSON.stringify({ p_action: action, p: params }),
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error([401, 403].includes(response.status) ? 'denied' : 'network');
  const result = await response.json();
  if (result?.error) throw new Error(result.error);
  return result;
}

export function listDeletedActivities(bearer) {
  return archiveRequest('list', {}, bearer);
}

export function loadDeletedPoster(params, bearer) {
  return archiveRequest('load', params, bearer);
}

export async function prepareArchivedPoster(context, bearer) {
  const result = await loadDeletedPoster(context, bearer);
  const media = createArchiveMedia(context, bearer);
  const { decodePosterState } = await import('./poster-media-state.js');
  const draft = await decodePosterState(result.poster.state, media);
  const schoolLogo = draft.images.logo || (result.poster.schoolLogo && result.poster.schoolId
    ? await media.download(result.poster.schoolLogo, result.poster.schoolId)
    : null);
  return { ...result, draft, media, schoolLogo };
}

export function createArchiveMedia(context, bearer) {
  const downloaded = new Map();
  async function download(hash, schoolId = null) {
    const key = `${hash}:${schoolId ?? ''}`;
    if (downloaded.has(key)) return downloaded.get(key);
    const cloud = await cloudConfig();
    const url = new URL(cloud.url + '/functions/v1/poster-activity-archive-media');
    url.search = new URLSearchParams({
      activityId: context.activityId,
      sourceSystem: context.sourceSystem,
      posterId: context.posterId,
      program: context.program,
      image: hash,
      ...(schoolId ? { schoolId: String(schoolId) } : {}),
    });
    const response = await fetch(url, {
      headers: {
        apikey: cloud.publishableKey,
        ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error('network');
    const blob = await response.blob();
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    downloaded.set(key, dataUrl);
    return dataUrl;
  }
  return {
    download,
    upload: async () => { throw new Error('denied'); },
  };
}

export function mountActivityArchive({ container, getBearer, getLanguage, onOpen, canPrint, onPrint }) {
  const section = document.createElement('section');
  section.className = 'activity-archive';
  section.hidden = true;
  const heading = document.createElement('h2');
  const note = document.createElement('p');
  note.setAttribute('role', 'status');
  const filters = document.createElement('div');
  filters.className = 'activity-archive-filters';
  const search = document.createElement('input');
  search.type = 'search';
  const school = document.createElement('select');
  const program = document.createElement('select');
  const season = document.createElement('select');
  season.hidden = true;
  const results = document.createElement('div');
  results.className = 'activity-archive-results';
  filters.append(search, school, program, season);
  section.append(heading, note, filters, results);
  container.append(section);

  let activities = [];
  let loading = false;
  const tr = (he, ar) => getLanguage() === 'ar' ? ar : he;
  const programName = slug => programLabels[getLanguage()]?.[slug] ?? slug;
  const seasonName = value => seasonLabel(value, getLanguage()) || String(value ?? '');

  function setOptions(control, items, label, allLabel) {
    const previous = control.value;
    control.replaceChildren();
    const all = document.createElement('option');
    all.value = '';
    all.textContent = allLabel;
    control.append(all);
    for (const [value, text] of items) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      control.append(option);
    }
    if (items.some(([value]) => value === previous)) control.value = previous;
    control.setAttribute('aria-label', label);
  }

  function refreshLabels() {
    heading.textContent = tr('ארכיון פעילויות שנמחקו', 'أرشيف الأنشطة المحذوفة');
    note.textContent = tr(
      'הארכיון זמין למנהלים בלבד. הנתונים לקריאה בלבד וקודי הקבוצות אינם מוצגים.',
      'الأرشيف متاح للمديرين فقط. البيانات للقراءة فقط ولا تظهر رموز المجموعات.'
    );
    search.placeholder = tr('חיפוש בית ספר או פעילות', 'البحث عن مدرسة أو نشاط');
    setOptions(school, unique(activities.map(item => {
      const value = String(item.snapshot?.school ?? item.snapshot?.schoolId ?? '');
      return [value, value];
    })), tr('בית ספר', 'المدرسة'), tr('כל בתי הספר', 'كل المدارس'));
    setOptions(program, unique(activities.flatMap(item => (item.groups ?? []).map(group => {
      const value = String(group.program ?? '');
      return [value, programName(value)];
    }))), tr('תוכנית', 'البرنامج'), tr('כל התוכניות', 'كل البرامج'));
    const seasons = unique(activities.map(item => {
      const value = String(item.snapshot?.season ?? '');
      return [value, seasonName(value)];
    }));
    // Active policy is a single school year: hide the year picker unless more sneak in.
    if (seasons.length <= 1) {
      season.hidden = true;
      season.value = seasons[0]?.[0] || ACTIVE_ACTIVITY_SEASON;
    } else {
      season.hidden = false;
      setOptions(season, seasons, tr('שנת לימודים', 'السنة الدراسية'), tr('כל השנים', 'كل السنوات'));
      if (!season.value) season.value = ACTIVE_ACTIVITY_SEASON;
    }
  }

  function unique(entries) {
    const values = new Map(entries.filter(([value]) => value).map(([value, text]) => [value, text]));
    return Array.from(values.entries()).sort((a, b) => a[1].localeCompare(b[1], getLanguage()));
  }

  function render() {
    results.replaceChildren();
    const query = search.value.trim().toLocaleLowerCase();
    const filtered = activities.filter(item => {
      const snapshot = item.snapshot ?? {};
      const groups = item.groups ?? [];
      const schoolText = String(snapshot.school ?? snapshot.schoolId ?? '');
      const matchesQuery = !query || [schoolText, snapshot.authority, snapshot.activityName,
        snapshot.gefenNumber, item.activityId, ...groups.flatMap(group => [group.title, group.participants])]
        .some(value => String(value ?? '').toLocaleLowerCase().includes(query));
      return (!school.value || schoolText === school.value) &&
        (!program.value || groups.some(group => group.program === program.value)) &&
        isActiveSeason(snapshot.season) &&
        (!season.hidden ? (!season.value || String(snapshot.season ?? '') === season.value) : true) &&
        matchesQuery;
    });
    if (!filtered.length) {
      note.textContent = tr('לא נמצאו פעילויות בארכיון לפי הסינון.', 'لم يتم العثور على أنشطة في الأرشيف حسب التصفية.');
      return;
    }
    refreshLabels();
    note.textContent = tr(
      'הארכיון זמין למנהלים בלבד. הנתונים לקריאה בלבד וקודי הקבוצות אינם מוצגים.',
      'الأرشيف متاح للمديرين فقط. البيانات للقراءة فقط ولا تظهر رموز المجموعات.'
    );
    for (const item of filtered) {
      const snapshot = item.snapshot ?? {};
      const row = document.createElement('details');
      row.className = 'activity-archive-item';
      const summary = document.createElement('summary');
      const name = document.createElement('strong');
      name.textContent = String(snapshot.school ?? snapshot.schoolId ?? item.activityId);
      const meta = document.createElement('span');
      const programs = [...new Set((item.groups ?? []).map(group => programName(group.program)))];
      meta.textContent = [
        snapshot.authority,
        programs.join(' · '),
        seasonName(snapshot.season),
        tr('נמחקה', 'حُذف'),
        new Date(item.deletedAt).toLocaleDateString(getLanguage() === 'ar' ? 'ar' : 'he-IL'),
      ].filter(Boolean).join(' · ');
      summary.append(name, meta);
      row.append(summary);
      const identifier = document.createElement('p');
      identifier.textContent = tr('מזהה פעילות', 'معرّف النشاط') + ': ' + item.activityId;
      identifier.dir = 'auto';
      row.append(identifier);
      for (const group of item.groups ?? []) {
        const card = document.createElement('article');
        card.className = 'activity-archive-group';
        const title = document.createElement('strong');
        title.textContent = group.title || tr('פוסטר ללא שם', 'ملصق بلا عنوان');
        const detail = document.createElement('p');
        detail.textContent = [
          programName(group.program),
          group.participants,
          group.submittedAt ? tr('הוגש', 'تم التسليم') : tr('טיוטה', 'مسودة'),
          group.updatedAt ? new Date(group.updatedAt).toLocaleString(getLanguage() === 'ar' ? 'ar' : 'he-IL') : '',
        ].filter(Boolean).join(' · ');
        const actions = document.createElement('div');
        actions.className = 'activity-archive-actions';
        const context = {
          activityId: item.activityId,
          posterId: group.id,
          sourceSystem: group.sourceSystem,
          program: group.program,
        };
        for (const [mode, label] of [
          ['view', tr('צפייה', 'عرض')],
          ['pdf', 'PDF'],
        ]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = label;
          button.addEventListener('click', () => onOpen(context, mode, button));
          actions.append(button);
        }
        if (canPrint?.()) {
          const press = document.createElement('button');
          press.type = 'button';
          press.textContent = professionalPdfLabel(tr);
          press.addEventListener('click', () => onPrint(press, context));
          actions.append(press);
        }
        card.append(title, detail, actions);
        mountPosterDetails(card, group.program, group, { ...item.snapshot, id: item.activityId },
          async () => (await loadDeletedPoster(context, getBearer())).poster,
          getBearer, getLanguage() === 'ar',
          hash => createArchiveMedia(context, getBearer()).download(hash));
        row.append(card);
      }
      results.append(row);
    }
  }

  async function refresh() {
    if (loading) return;
    loading = true;
    note.textContent = tr('טוען ארכיון…', 'جارٍ تحميل الأرشيف…');
    try {
      const result = await listDeletedActivities(getBearer());
      activities = filterActiveSeasonActivities(Array.isArray(result.activities) ? result.activities : []);
      refreshLabels();
      render();
    } catch {
      activities = [];
      results.replaceChildren();
      note.textContent = tr('לא ניתן לטעון את הארכיון כרגע.', 'تعذّر تحميل الأرشيف حاليًا.');
    } finally {
      loading = false;
    }
  }

  for (const control of [search, school, program, season]) {
    control.addEventListener(control === search ? 'input' : 'change', render);
  }
  return {
    section,
    async show() {
      section.hidden = false;
      await refresh();
    },
    hide() {
      section.hidden = true;
    },
    refresh,
    refreshLabels,
  };
}
