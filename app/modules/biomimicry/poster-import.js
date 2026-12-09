import { importBiomimicryPoster } from '../../core/cloud/biomimicry-project.js';
import { element } from '../contract.js';
import { action, formatResearch, section } from './workspace.js';
import { projectMedia } from './media.js';
import { VIEWS } from './prompt.js';

export function posterSources(research, product, prompt, lang) {
  const source = formatResearch(research, lang);
  return {
    'poster-project': [product.name],
    'short-desc': [research.challenge, product.ideaUpdate || source.idea],
    problem: [product.problem],
    need: [product.need],
    organism: [source.organism, research.organism?.habitatName?.[lang], research.reason],
    system: [source.system],
    mechanism: [source.mechanism, ...((research.parts ?? []).map(part => [part.name, part.role].filter(Boolean).join(' – ')))],
    function: [research.helps, research.advantage],
    question: [product.researchQuestion || source.researchQuestion],
    product: [product.function, product.usageSteps],
    solution: [product.natureLink, product.howWorks],
    feedback: [prompt.feedback, product.peerFeedback],
    improvement: [prompt.changes, product.improvement],
    conclusion: [research.summary, research.principle],
  };
}

async function copyOrganismImage(reference, ctx) {
  const imageUrl = new URL(reference);
  const catalogUrl = new URL(ctx.profile.projectWorkspace.researchUrl);
  const catalogBase = new URL('images/', catalogUrl);
  if (imageUrl.origin !== catalogBase.origin || !imageUrl.pathname.startsWith(catalogBase.pathname) ||
      !/\.(webp|png|jpe?g)$/i.test(imageUrl.pathname) || imageUrl.search || imageUrl.hash ||
      imageUrl.username || imageUrl.password) throw new Error('invalid');
  const response = await fetch(imageUrl, {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('image');
  return projectMedia(ctx.projectBinding, false).upload(await response.blob());
}

export function renderPosterImport(ctx, inputs, t, readOnly, navigate, track) {
  const { research, product, prompt } = inputs;
  const { state } = ctx.projectBinding.poster;
  const values = { ...state.values };
  const media = { ...state.media };
  const answers = posterSources(research, product, prompt, ctx.language);
  const status = element('p', { role: 'status' });
  const rows = element('div', { className: 'bio-poster-fields' });
  const fields = new Map();
  const images = new Map();

  function setupQuestions() {
    fields.clear();
    rows.replaceChildren();
    for (const q of ctx.profile.questions.filter(item => Object.hasOwn(answers, item.id))) {
      const title = q.label[ctx.language];
      const source = answers[q.id].filter(Boolean).join('\n');
      const question = element('fieldset', { className: 'bio-part' }, [
        element('legend', { textContent: title }),
        element('p', { className: 'bio-source', dir: 'auto',
          textContent: source || t('אין תשובת מקור. תוכלו לענות במילים שלכם.', 'لا توجد إجابة في البحث. اكتبوا بكلماتكم.') }),
      ]);
      if (values[q.id] || readOnly) {
        question.append(element('p', { className: 'bio-current', dir: 'auto',
          textContent: values[q.id] ? t('בפוסטר: ', 'في الملصق: ') + values[q.id] : '' }));
      } else {
        const chosen = element('input', { type: 'checkbox', disabled: true });
        const input = element('textarea', { rows: 2, maxLength: q.maxLength, dir: 'auto' });
        const counter = element('output', { textContent: `0 / ${q.maxLength}`, dir: 'ltr' });
        input.addEventListener('input', () => {
          chosen.disabled = !input.value.trim() || input.value.length > q.maxLength;
          if (chosen.disabled) chosen.checked = false;
          counter.textContent = `${input.value.length} / ${q.maxLength}`;
        });
        fields.set(q.id, { input, chosen });
        question.append(
          element('label', { className: 'module-field' }, [t('הניסוח לפוסטר', 'الصياغة للملصق'), input, counter]),
          element('label', { className: 'bio-check' }, [chosen, t('בחירה להעברה', 'اختيار للنقل')]),
        );
      }
      rows.append(question);
    }
  }

  const pictures = element('div', { className: 'bio-poster-pictures' });
  function setupPictures() {
    images.clear();
    pictures.replaceChildren();
    const previews = element('div', { className: 'bio-picture-grid' });
    const catalog = research.organism?.image;
    const store = projectMedia(ctx.projectBinding);
    for (const [key, label] of [['organism', t('האורגניזם', 'الكائن الحي')],
      ...Object.entries(VIEWS).map(([slot, copy]) => [slot, t(...copy)])]) {
      const reference = key === 'organism' ? catalog : prompt.images?.[key];
      if (!reference) continue;
      const figure = element('figure', {}, [element('figcaption', { textContent: label })]);
      const image = element('img', { alt: label, loading: 'lazy', referrerPolicy: 'no-referrer' });
      figure.prepend(image);
      if (key === 'organism') {
        try {
          const allowedBase = new URL('images/', ctx.profile.projectWorkspace.researchUrl);
          const url = new URL(reference);
          if (url.origin === allowedBase.origin && url.pathname.startsWith(allowedBase.pathname)) image.src = url.href;
        } catch { /* An older catalog reference might no longer be available. */ }
      } else {
        void store.read(reference).then(blob => {
          if (!image.isConnected) return;
          const url = URL.createObjectURL(blob);
          image.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
          image.addEventListener('error', () => URL.revokeObjectURL(url), { once: true });
          image.src = url;
        }).catch(() => { image.hidden = true; });
      }
      previews.append(figure);
    }
    pictures.append(previews);
    const slots = [
      ['main', t('הדגם שלנו', 'نموذجنا'), Object.keys(VIEWS).filter(key => prompt.images?.[key])],
      ['one', t('תמונת האורגניזם', 'صورة الكائن الحي'), catalog ? ['organism'] : []],
      ['two', t('המנגנון במוצר שלנו', 'الآلية في منتجنا'), prompt.images?.inspiration ? ['inspiration'] : []],
    ];
    for (const [slot, title, choices] of slots) {
      if (media[slot] || readOnly) {
        pictures.append(element('p', { textContent: media[slot] ? t(`${title} · כבר שובצה תמונה`, `${title} · توجد صورة في الملصق`) : title }));
        continue;
      }
      const select = element('select');
      select.append(new Option(t('בחירת תמונה', 'اختيار صورة'), ''));
      for (const key of choices) {
        select.append(new Option(key === 'organism' ? title : t(...VIEWS[key]), key));
      }
      select.disabled = !choices.length;
      pictures.append(element('label', { className: 'module-field' }, [element('span', { textContent: title }), select]));
      images.set(slot, select);
    }
  }
  setupQuestions();
  setupPictures();

  async function apply() {
    const selectedFields = Object.fromEntries([...fields].filter(([, choice]) => choice.chosen.checked)
      .map(([key, choice]) => [key, choice.input.value]));
    const selectedMedia = {};
    let unableToUpload = false;
    for (const [slot, select] of images) {
      if (!select.value) continue;
      if (select.value === 'organism') {
        try {
          selectedMedia[slot] = await copyOrganismImage(research.organism.image, ctx);
        } catch {
          unableToUpload = true;
        }
      } else selectedMedia[slot] = prompt.images[select.value];
    }
    if (!Object.keys(selectedFields).length && !Object.keys(selectedMedia).length) {
      status.textContent = unableToUpload
        ? t('תמונת האורגניזם לא נטענה. נסו שוב או פתחו את עורך הפוסטר.', 'تعذّر تحميل صورة الكائن الحي. حاولوا مجددًا أو افتحوا محرّر الملصق.')
        : t('בחרו שדות או תמונות להעברה.', 'اختاروا حقولًا أو صورًا لنقلها.');
      return;
    }
    try {
      const result = await importBiomimicryPoster(ctx.projectBinding, selectedFields, selectedMedia);
      Object.assign(values, result.values);
      Object.assign(media, result.media);
      const drafts = new Map([...fields].map(([key, field]) => [key, field.input.value]));
      setupQuestions();
      setupPictures();
      for (const [key, field] of fields) {
        const previous = drafts.get(key);
        if (previous) {
          field.input.value = previous;
          field.input.dispatchEvent(new Event('input'));
        }
      }
      const message = t(`הועברו ${result.applied.length} שדות או תמונות. ${result.kept.length} כבר היו בפוסטר ונשמרו.`,
        `نُقل ${result.applied.length} من الحقول أو الصور. بقي ${result.kept.length} مما كان محفوظًا في الملصق.`);
      status.textContent = unableToUpload ? message + ' ' +
        t('תמונת האורגניזם לא נטענה. אפשר לנסות שוב.', 'تعذّر تحميل صورة الكائن الحي. يمكنكم المحاولة مجددًا.') : message;
    } catch {
      status.textContent = t('ההעברה נכשלה. הטיוטות עדיין כאן.', 'تعذّر النقل. المسودّات ما زالت هنا.');
    }
  }

  const controls = [
    ...(readOnly ? [] : [
      action(t('בחירת כל השדות שמולאו', 'اختيار كل الحقول التي عُبّئت'), () => {
        for (const { chosen } of fields.values()) chosen.checked = !chosen.disabled;
      }),
      action(t('שמירת הבחירה בפוסטר', 'حفظ الاختيار في الملصق'), () => track(apply())),
    ]),
    action(t('פתיחת עורך הפוסטר', 'فتح محرّر الملصق'), navigate),
  ];
  const box = section(t('הכנת הפוסטר', 'إعداد الملصق'), [
    element('p', { textContent: t('קראו את המקור, נסחו תשובה קצרה ובחרו מה להעביר לפוסטר.',
      'اقرؤوا نص المصدر، وصوغوا إجابة قصيرة واختاروا ما تريدون نقله إلى الملصق.') }),
    rows, pictures, element('div', { className: 'module-toolbar-row' }, controls), status,
  ]);
  box.id = 'poster-import';
  return box;
}
