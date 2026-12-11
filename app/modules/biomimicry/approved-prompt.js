import { element, labelFor } from '../contract.js';
import { action, check, mountProject, section, summary, textField } from './workspace.js';
import { projectMedia } from './media.js';
import { buildApprovedPrompt, promptInputs, promptIssues, SCENES } from './prompt-source.js';

const ANGLES = Object.keys(SCENES);
const FRAME = 'module-section';

function promptCompletion(field, values, update, language, t) {
  const label = field.number + '. ' + labelFor(field.label, language);
  if (!field.choices) {
    return textField(label, values, field.id, update, {
      max: field.id === 'productFunction' ? 150 : 650,
      placeholder: language === 'he' ? field.example : '',
    });
  }

  const row = element('fieldset', { className: FRAME }, [element('legend', { textContent: label })]);
  const options = field.choices.filter(choice => choice.he !== 'אחר');
  const other = field.choices.length !== options.length;
  if (field.id === 'usage') {
    const chosen = new Set((values.usage ?? '').split(', ').filter(Boolean));
    for (const choice of options) {
      const value = labelFor(choice, language);
      row.append(check(value, chosen.has(value), selected => {
        if (selected) chosen.add(value);
        else chosen.delete(value);
        values.usage = [...chosen].join(', ');
        update();
      }));
    }
    if (other) row.append(textField(t('אחר', 'أخرى'), values, 'usageOther', update, { lines: 1 }));
    return row;
  }
  const select = element('select', { name: field.id, ariaLabel: label }, [
    element('option', { value: '', textContent: '—' }),
    ...options.map(choice => element('option', { value: labelFor(choice, language), textContent: labelFor(choice, language) })),
    ...(other ? [element('option', { value: '__other', textContent: t('אחר', 'أخرى') })] : []),
  ]);
  const custom = textField(t('אחר', 'أخرى'), values, field.id, update, { lines: 1 });
  if (values[field.id]) {
    const option = options.find(choice => [choice.he, choice.ar].includes(values[field.id]));
    select.value = option ? labelFor(option, language) : other ? '__other' : '';
  }
  custom.hidden = select.value !== '__other';
  select.addEventListener('change', () => {
    custom.hidden = select.value !== '__other';
    values[field.id] = custom.hidden ? select.value : '';
    update();
  });
  row.append(select, custom);
  return row;
}

function showImage(host, blob) {
  const url = URL.createObjectURL(blob);
  const img = element('img', { src: url, alt: host.dataset.imageLabel, className: 'bio-render-image' });
  for (const event of ['load', 'error']) img.addEventListener(event, () => URL.revokeObjectURL(url), { once: true });
  host.replaceChildren(img);
}

export async function mountApprovedPrompt(root, ctx) {
  const { content, language, projectBinding } = ctx;
  const media = projectMedia(projectBinding);
  const uploads = new Set();
  async function waitForUploads() {
    while (uploads.size) await Promise.all(uploads);
  }
  const draw = (body, { state, sources, t, readOnly, changed, finish }) => {
    const labels = id => labelFor(content.fields.find(field => field.id === id)?.label ?? {}, language) || id;
    const upstream = promptInputs(sources.research.state ?? {}, sources.product.state ?? {}, language);
    const approved = state.approvedPrompt ??= {};
    const overrides = approved.completions ??= {};
    const versions = approved.versions ??= [];
    const camera = approved.camera ??= {};
    const angleOptions = content.fields.find(field => field.id === 'angles').choices;
    const defaults = { overview: angleOptions[3].he, usage: angleOptions[1].he, inspiration: angleOptions[4].he };
    const cameraChoices = element('details', { className: FRAME }, [
      element('summary', { textContent: t('זוויות צילום', 'زوايا التصوير') }),
      ...Object.entries(SCENES).map(([id, scene]) => {
        const select = element('select', { disabled: readOnly }, angleOptions.map(option =>
          element('option', { value: option.he, textContent: option[language] })));
        select.value = camera[id] ?? defaults[id];
        select.addEventListener('change', () => { camera[id] = select.value; changed(); });
        return element('label', { className: 'module-field' }, [scene[language], select]);
      }),
    ]);
    const images = state.images ??= {};
    const feedback = approved.feedback ??= { options: [] };
    const values = () => ({
      ...upstream, ...overrides,
      usage: [overrides.usage ?? upstream.usage, overrides.usageOther].filter(Boolean).join(', '),
      angles: ANGLES,
    });
    const message = element('p', { role: 'status', ariaLive: 'polite' });
    const panels = element('div', { className: 'bio-workspace' });
    const previousRenders = element('details', { className: FRAME });
    const imageHistory = state.imageHistory ??= [];
    function renderImagesHistory() {
      previousRenders.hidden = !imageHistory.length;
      previousRenders.replaceChildren(element('summary', {
        textContent: t('הדמיות קודמות', 'الصور السابقة'),
      }));
      if (!previousRenders.open) return;
      for (const entry of imageHistory) {
        if (images[entry.slot] === entry.hash) continue;
        const scene = SCENES[entry.slot];
        if (!scene) continue;
        const host = element('div');
        host.dataset.imageLabel = scene[language];
        media.read(entry.hash).then(blob => {
          if (host.isConnected) showImage(host, blob);
        }).catch(() => {
          if (host.isConnected) host.textContent = t('לא ניתן לטעון את ההדמיה.', 'تعذّر تحميل الصورة.');
        });
        previousRenders.append(section(scene[language], [
          host,
          ...(!readOnly ? [action(t('בחירה בהדמיה זו', 'اختيار هذه الصورة'), () => {
            replaceImage(entry.slot, entry.hash);
            renderVersions();
          })] : []),
        ]));
      }
    }
    function replaceImage(slot, hash) {
      const previous = images[slot];
      if (previous && previous !== hash &&
          !imageHistory.some(entry => entry.slot === slot && entry.hash === previous)) {
        imageHistory.push({ slot, hash: previous });
      }
      images[slot] = hash;
      changed();
      renderImagesHistory();
    }
    previousRenders.addEventListener('toggle', renderImagesHistory);
    const activeVersion = element('select', { ariaLabel: t('גרסאות קודמות', 'الإصدارات السابقة') });
    const dates = () => activeVersion.replaceChildren(...versions.map((entry, index) =>
      element('option', { value: String(index), textContent: new Date(entry.createdAt).toLocaleString(language) })));
    function renderVersions() {
      const current = versions[Number(activeVersion.value)];
      panels.replaceChildren();
      if (!current) return;
      for (const [id, scene] of Object.entries(SCENES)) {
        const text = buildApprovedPrompt(content, current, id, current.language ?? language);
        const imageHost = element('div');
        imageHost.dataset.imageLabel = scene[language];
        const currentImage = images[id];
        if (currentImage) {
          media.read(currentImage).then(blob => {
            if (imageHost.isConnected && images[id] === currentImage) showImage(imageHost, blob);
          }).catch(() => {
            imageHost.textContent = t('לא ניתן לטעון את ההדמיה.', 'تعذّر تحميل الصورة.');
          });
        }
        const contents = [
          element('textarea', { value: text, readOnly: true, dir: 'ltr', rows: 7, ariaLabel: scene[language] }),
          element('div', { className: 'bio-render-actions' }, [
            action(t('העתק', 'نسخ'), async () => {
              try {
                await navigator.clipboard.writeText(text);
                message.textContent = t('הפרומפט הועתק.', 'نُسخ الموجّه.');
              } catch {
                message.textContent = t('העתיקו את הטקסט ידנית.', 'انسخوا النص يدويًا.');
              }
            }),
            element('a', {
              className: 'shell-btn', href: 'https://gemini.google.com/', target: '_blank', rel: 'noopener noreferrer',
              textContent: t('פתח בג׳מיני', 'افتح في Gemini'),
            }),
          ]),
          imageHost,
        ];
        if (!readOnly) {
          const imageLabel = element('span', { textContent: t(currentImage ? 'החלפת תמונה' : 'העלאת תמונה', currentImage ? 'استبدال الصورة' : 'رفع صورة') });
          const file = element('input', {
            type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif',
            ariaLabel: t('בחירת קובץ עבור ', 'اختيار ملف لـ') + scene[language], name: id,
          });
          file.addEventListener('change', () => {
            const selected = file.files[0];
            if (!selected) return;
            file.disabled = true;
            const upload = (async () => {
              try {
                const hash = await media.upload(selected);
                replaceImage(id, hash);
                showImage(imageHost, selected);
                imageLabel.textContent = t('החלפת תמונה', 'استبدال الصورة');
              } catch {
                message.textContent = t('העלאת ההדמיה נכשלה.', 'تعذّر رفع الصورة.');
              } finally {
                file.disabled = false;
                file.value = '';
              }
            })();
            uploads.add(upload);
            void upload.finally(() => uploads.delete(upload));
          });
          contents.push(element('label', { className: 'bio-render-upload' }, [imageLabel, file]));
        }
        panels.append(section(scene[language], contents));
      }
    }
    activeVersion.addEventListener('change', renderVersions);
    const update = () => changed();
    const initialValues = values();
    const missing = content.fields.filter(field => field.id !== 'angles' && (!(initialValues[field.id]?.trim()) || field.id === 'productFunction' && promptIssues(initialValues).longFunction
    ));
    const completion = element('div', { className: 'bio-workspace' });
    for (const field of missing) {
      const target = field.id === 'productFunction' && !Object.hasOwn(overrides, field.id)
        ? { ...overrides, [field.id]: upstream[field.id] } : overrides;
      const updateField = () => {
        if (target !== overrides) overrides[field.id] = target[field.id];
        changed();
      };
      completion.append(promptCompletion(field, target, updateField, language, t));
    }
    const revisions = { research: sources.research.revision, product: sources.product.revision };
    const latest = versions.at(-1);
    if (latest && (latest.revisions?.research !== revisions.research || latest.revisions?.product !== revisions.product)) {
      body.append(element('p', {
        className: 'bio-review',
        textContent: t('החקר או האפיון השתנו. בדקו את ההדמיות ואת הפרומפטים השמורים.',
          'تغيّر البحث أو مواصفات المنتج. راجعوا الصور والموجّهات المحفوظة.'),
      }));
    }
    function generate(refined) {
      const snapshot = refined ? versions[Number(activeVersion.value)]?.values : values();
      if (!snapshot) return;
      const required = content.fields.filter(field => field.id !== 'angles' && !snapshot[field.id]?.trim());
      if (required.length || promptIssues(snapshot).longFunction) {
        message.textContent = [
          ...required.map(field => field.number + '. ' + labelFor(field.label, language)),
          ...(promptIssues(snapshot).longFunction ? [t('מה המוצר עושה – עד 15 מילים ו־150 תווים.',
            'وظيفة المنتج — حتى 15 كلمة و150 حرفًا.')] : []),
        ].join(' · ');
        return;
      }
      const version = {
        createdAt: new Date().toISOString(), values: structuredClone(snapshot), language,
        camera: refined ? versions[Number(activeVersion.value)].camera : { ...defaults, ...camera },
        revisions: refined ? versions[Number(activeVersion.value)].revisions : revisions,
      };
      if (refined) version.feedback = structuredClone(feedback);
      versions.push(version);
      changed();
      dates();
      activeVersion.value = String(versions.length - 1);
      renderVersions();
      message.textContent = t('נוצרו שלושה פרומפטים.', 'أُنشئت ثلاثة موجّهات.');
    }

    body.append(element('h1', { textContent: labelFor(content.title, language) }));
    if (!readOnly && missing.length) body.append(section(t('השלמות למידע מהחקר והאפיון', 'استكمال المعلومات من البحث والمواصفات'), [completion]));
    const review = element('details', {}, [
      element('summary', { textContent: t('כל פרטי הפרומפט', 'جميع تفاصيل الموجّه') }),
    ]);
    review.addEventListener('toggle', () => {
      if (!review.open) return;
      review.querySelector('dl')?.remove();
      review.querySelector('[data-prompt-edits]')?.remove();
      const current = values();
      review.append(summary(content.fields.map(field => [labels(field.id), field.id === 'angles'
        ? ANGLES.map(id => angleOptions.find(option => option.he === (camera[id] ?? defaults[id]))?.[language]).join(' · ')
        : current[field.id]]), '—'));
      const editable = content.fields.filter(field => field.id !== 'angles' && !missing.includes(field) &&
        (Object.hasOwn(overrides, field.id) || field.id === 'usage' && Object.hasOwn(overrides, 'usageOther')));
      if (!readOnly && editable.length) {
        const edits = element('div', { className: 'bio-workspace' }, [
          element('h3', { textContent: t('עריכת השלמות שמורות', 'تعديل الاستكمالات المحفوظة') }),
          ...editable.map(field => promptCompletion(field, overrides, update, language, t)),
        ]);
        edits.dataset.promptEdits = '';
        review.append(edits);
      }
    });
    body.append(cameraChoices, review, message, activeVersion);
    if (!readOnly) {
      body.append(action(t('צור פרומפט', 'إنشاء موجّه'), () => generate(false)));
      const refinement = element('details', {
        className: FRAME,
        open: versions.length > 0 && new URLSearchParams(location.search).get('refine') === '1',
      }, [
        element('summary', { textContent: t('שיפור ועידון התמונה', 'تحسين الصورة وتنقيحها') }),
        ...content.feedback.map((option, index) => check(labelFor(option, language), feedback.options.includes(index), selected => {
          feedback.options = selected ? [...feedback.options, index] : feedback.options.filter(value => value !== index);
          changed();
        })),
        textField(t('מה לא אהבת בתמונה?', 'ما الذي لم يعجبك في الصورة؟'), feedback, 'dislikeText', update),
        textField(t('מה אתה רוצה לשנות?', 'ما الذي ترغب في تغييره؟'), feedback, 'changeText', update),
        textField(t('יש לך רעיונות נוספים?', 'هل لديك أفكار إضافية؟'), feedback, 'ideasText', update),
        action(t('צור פרומפט משופר (V2)', 'إنشاء موجّه محسّن (V2)'), () => generate(true)),
      ]);
      body.append(refinement, action(t('סיום שלב ההדמיות', 'إنهاء مرحلة الصور'), async () => {
        await waitForUploads();
        if (ANGLES.every(id => images[id]) && versions.length) await finish();
        else message.textContent = t('צרו פרומפט והעלו את שלוש ההדמיות.', 'أنشئوا موجّهًا وارفعوا الصور الثلاث.');
      }));
    }
    body.append(panels, previousRenders);
    renderImagesHistory();
    dates();
    activeVersion.value = String(versions.length - 1);
    renderVersions();
  };
  draw.isComplete = state => Boolean(state.approvedPrompt?.versions?.length && ANGLES.every(id => state.images?.[id]));
  draw.describe = draft => [
    ...content.fields.filter(field => draft.approvedPrompt?.completions?.[field.id]).map(field => [
      labelFor(field.label, language), draft.approvedPrompt.completions[field.id],
    ]),
    [language === 'ar' ? 'الإصدارات' : 'גרסאות', String(draft.approvedPrompt?.versions?.length ?? 0)],
    [language === 'ar' ? 'الصور' : 'הדמיות', ANGLES.filter(id => draft.images?.[id]).map(id => SCENES[id][language]).join(', ')],
  ];
  const mounted = await mountProject(root, ctx, 'prompt', ['research', 'product'], draw);
  const warnWhileUploading = event => {
    if (!uploads.size) return;
    event.preventDefault();
    event.returnValue = '';
  };
  window.addEventListener('beforeunload', warnWhileUploading);
  return {
    ...mounted,
    dispose() {
      window.removeEventListener('beforeunload', warnWhileUploading);
      mounted.dispose();
    },
    async flush() {
      await waitForUploads();
      return mounted.flush();
    },
  };
}
