import { element, labelFor } from '../contract.js';
import { action, check, mountProject, section, summary, textField } from './workspace.js';
import { projectMedia } from './media.js';
import { buildCombinedPrompt, POSTER_IMAGE_FORMATS, promptInputs, promptIssues, SCENES, LEGACY_SCENES, resolvePromptValues, currentPromptVersion } from './prompt-source.js';

const ANGLES = Object.keys(SCENES);
const FRAME = 'module-section';

function promptCompletion(field, values, update, language, t, parts = []) {
  const label = field.id === 'part' ? t('איזה חלק במוצר מבצע את הפעולה העיקרית?', 'أي جزء من المنتج ينفّذ الوظيفة الرئيسية؟') : labelFor(field.label, language);
  if (!field.choices) {
    return textField(label, values, field.id, update, {
      max: field.id === 'productFunction' ? 150 : 650,
      placeholder: language === 'he' ? field.example : '',
    });
  }

  const row = element('fieldset', { className: FRAME }, [element('legend', { textContent: label })]);
  const originalOptions = field.choices.filter(choice => choice.he !== 'אחר');
  const options = field.id === 'part' && parts.length ? parts.map(name => ({he:name,ar:name})) : originalOptions;
  const other = field.choices.some(choice => choice.he === 'אחר');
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
    element('option', { value: '', textContent: t('בחרו אפשרות', 'اختاروا خيارًا') }),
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
  row.classList.add('bio-prompt-completion');
  if (field.id === 'part' && parts.length) row.append(element('p',{className:'bio-prompt-help',textContent:t('בחרו מתוך חלקי המוצר שהגדרתם באפיון.','اختاروا من أجزاء المنتج التي حددتموها في المواصفات.')}));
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
  const draw = (body, { state, sources, t, readOnly, changed, finish, flush }) => {
    const labels = id => labelFor(content.fields.find(field => field.id === id)?.label ?? {}, language) || id;
    body.classList.add('bio-imaging-workspace');
    const upstream = promptInputs(sources.research.state ?? {}, sources.product.state ?? {}, language);
    const parts = [...new Set((sources.product.state?.parts ?? []).map(part=>part.name?.trim()).filter(Boolean))];
    const approved = state.approvedPrompt ??= {};
    const overrides = approved.completions ??= {};
    const versions = approved.versions ??= [];
    const camera = approved.camera ??= {};
    const angleOptions = content.fields.find(field => field.id === 'angles').choices;
    const defaults = { overview: angleOptions[3].he, organism: angleOptions[1].he, inspiration: angleOptions[4].he };
    const cameraChoices = element('details', { className: FRAME + ' bio-camera-card' }, [
      element('summary', { textContent: t('זוויות צילום', 'زوايا التصوير') }),
      element('p',{className:'bio-prompt-help',textContent:t('בחרו זווית לכל אחת משלוש ההדמיות. המוצר יישאר זהה בשתי תמונות המוצר.','اختاروا زاوية لكل صورة من الصور الثلاث. سيظل المنتج نفسه في صورتي المنتج.')}),
      ...Object.entries(SCENES).map(([id, scene]) => {
        const select = element('select', { disabled: readOnly }, angleOptions.map(option =>
          element('option', { value: option.he, textContent: option[language] })));
        select.value = camera[id] ?? defaults[id];
        select.addEventListener('change', () => { camera[id] = select.value; onEdit(); });
        return element('label', { className: 'module-field' }, [scene[language], select]);
      }),
    ]);
    const images = state.images ??= {};
    const feedback = approved.feedback ??= { options: [] };
    const values = () => resolvePromptValues(upstream, overrides, parts);
    const revisions = { research: sources.research.revision, product: sources.product.revision };
    const isCurrent = version => currentPromptVersion(version, values(), {...defaults,...camera}, revisions);
    let refreshReady = () => {};
    const onEdit = () => {changed();refreshReady();};
    const message = element('p', { role: 'status', ariaLive: 'polite' });
    const copyMessage = element('p',{role:'status',ariaLive:'polite',className:'bio-copy-message'});
    const copy = action(t('העתקת הפרומפט המוכן','نسخ الموجّه الجاهز'), async () => {
      const current = versions[Number(activeVersion.value)]; if(!isCurrent(current))return;
      const text = buildCombinedPrompt(content,current,current.language??language);
      try { await navigator.clipboard.writeText(text); }
      catch { const field = element('textarea',{value:text,readOnly:true});field.style.cssText='position:fixed;inset-inline-start:-9999px;top:0;opacity:0';document.body.append(field);field.select();let ok=false;try{ok=document.execCommand('copy');}finally{field.remove();}if(!ok){copyMessage.textContent=t('ההעתקה נכשלה. נסו שוב.','تعذّر النسخ. حاولوا مجددًا.');return;} }
      copyMessage.textContent=t('✓ הפרומפט הועתק! פתחו את ג׳מיני והדביקו אותו.','✓ نُسخ الموجّه! افتحوا Gemini وألصقوه.');
    },{className:'shell-btn bio-copy-ready'});
    const gemini=element('a',{className:'shell-btn bio-gemini-link',href:'https://gemini.google.com/',target:'_blank',rel:'noopener noreferrer',textContent:t('פתיחת ג׳מיני','فتح Gemini')});
    const readyActions=element('div',{className:'bio-prompt-ready',hidden:true},[copy,gemini,copyMessage]);
    const panels = element('div', { className: 'bio-workspace' });
    const previousRenders = element('details', { className: FRAME });
    const imageHistory = state.imageHistory ??= [];
    if (images.usage && !imageHistory.some(entry=>entry.slot==='usage' && entry.hash===images.usage)) imageHistory.push({slot:'usage',hash:images.usage});
    function renderImagesHistory() {
      previousRenders.hidden = !imageHistory.length;
      previousRenders.replaceChildren(element('summary', {
        textContent: t('הדמיות קודמות', 'الصور السابقة'),
      }));
      if (!previousRenders.open) return;
      for (const entry of imageHistory) {
        if (SCENES[entry.slot] && images[entry.slot] === entry.hash) continue;
        const scene = SCENES[entry.slot] ?? LEGACY_SCENES[entry.slot];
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
          ...(!readOnly && SCENES[entry.slot] ? [action(t('בחירה בהדמיה זו', 'اختيار هذه الصورة'), () => {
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
      refreshReady();
      if (!current) return;
      for (const [id, scene] of Object.entries(SCENES)) {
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
        const format=POSTER_IMAGE_FORMATS[id];
        imageHost.className='bio-poster-image-frame';
        imageHost.style.aspectRatio=format.width+' / '+format.height;
        if(!currentImage) imageHost.textContent=t('טרם הועלתה תמונה','لم تُرفع صورة بعد');
        const contents=[element('p',{className:'bio-prompt-help',textContent:t('יחס תמונה לפוסטר: ','نسبة الصورة للملصق: ')+(id==='overview'?'1:1':format.width+':'+format.height)}),imageHost];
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
        const sceneCard=section(scene[language], [element('p',{className:'bio-prompt-help',textContent:t('לאחר יצירת שלוש התמונות בג׳מיני, העלו כאן את התמונה המתאימה.','بعد إنشاء الصور الثلاث في Gemini، ارفعوا الصورة المناسبة هنا.')}),...contents]);
        sceneCard.classList.add('bio-scene-card');panels.append(sceneCard);
      }
    }
    refreshReady = () => {
      const current = versions[Number(activeVersion.value)];
      readyActions.hidden = !isCurrent(current);
      copyMessage.textContent = readyActions.hidden ? '' : t('הפרומפט מוכן להעתקה','الموجّه جاهز للنسخ');
    };
    activeVersion.addEventListener('change', renderVersions);
    const update = onEdit;
    const initialValues = values();
    const missing = content.fields.filter(field => field.id !== 'angles' && (!(initialValues[field.id]?.trim()) || field.id === 'productFunction' && promptIssues(initialValues).longFunction
    ));
    const completion = element('div', { className: 'bio-workspace' });
    for (const field of missing) {
      const target = field.id === 'productFunction' && !Object.hasOwn(overrides, field.id)
        ? { ...overrides, [field.id]: upstream[field.id] } : overrides;
      const updateField = () => {
        if (target !== overrides) overrides[field.id] = target[field.id];
        onEdit();
      };
      completion.append(promptCompletion(field, target, updateField, language, t, parts));
    }
    const latest = versions.at(-1);
    if (latest && (latest.revisions?.research !== revisions.research || latest.revisions?.product !== revisions.product)) {
      body.append(element('p', {
        className: 'bio-review',
        textContent: t('החקר או האפיון השתנו. בדקו את ההדמיות ואת הפרומפטים השמורים.',
          'تغيّر البحث أو مواصفات المنتج. راجعوا الصور والموجّهات المحفوظة.'),
      }));
    }
    function generate(refined) {
      if (refined && !isCurrent(versions[Number(activeVersion.value)])) {message.textContent=t('צרו תחילה פרומפט מהאפיון העדכני.','أنشئوا أولًا موجّهًا من المواصفات الحالية.');return;}
      const snapshot = values();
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
        outputMode:'poster-three-v2', createdAt: new Date().toISOString(), values: structuredClone(snapshot), language,
        camera: refined ? versions[Number(activeVersion.value)].camera : { ...defaults, ...camera },
        revisions: refined ? versions[Number(activeVersion.value)].revisions : revisions,
      };
      if (refined) version.feedback = structuredClone(feedback);
      versions.push(version);
      changed();
      dates();
      activeVersion.value = String(versions.length - 1);
      renderVersions();
      message.textContent = t('הפרומפט לשלוש ההדמיות מוכן להעתקה.', 'الموجّه للصور الثلاث جاهز للنسخ.');
    }

    body.append(element('div',{className:'bio-imaging-intro'},[element('h1',{textContent:t('מרעיון להדמיה','من الفكرة إلى الصورة')}),element('p',{textContent:t('הופכים את ההמצאה שלנו לתמונה באמצעות בינה מלאכותית.','نحوّل اختراعنا إلى صورة باستخدام الذكاء الاصطناعي.')}),element('div',{className:'bio-imaging-steps'},[t('1 · משלימים מידע','١ · نستكمل المعلومات'),t('2 · יוצרים פרומפט','٢ · ننشئ الموجّه'),t('3 · יוצרים ומעלים תמונות','٣ · ننشئ الصور ونرفعها')].map(value=>element('span',{textContent:value})))]));
    if (!readOnly && missing.length) body.append(section(t('השלמות למידע מהחקר והאפיון', 'استكمال المعلومات من البحث والمواصفات'), [element('p',{className:'bio-prompt-help',textContent:t('המידע שכבר מילאתם נקלט מהחקר ומאפיון המוצר. השלימו רק את הפרטים הבאים.','تم استيراد المعلومات من البحث ومواصفات المنتج. أكملوا التفاصيل التالية فقط.')}),completion]));
    else if (!readOnly) body.append(element('p',{className:'bio-review',textContent:t('כל הפרטים הדרושים נקלטו. אפשר ליצור פרומפט.','تم استيراد جميع التفاصيل المطلوبة. يمكن إنشاء الموجّه.')}));
    const review = element('details', {className:FRAME}, [
      element('summary', { textContent: t('מידע שנקלט מהחקר והאפיון', 'المعلومات المستوردة من البحث والمواصفات') }),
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
          ...editable.map(field => promptCompletion(field, overrides, update, language, t, parts)),
        ]);
        edits.dataset.promptEdits = '';
        review.append(edits);
      }
    });
    body.append(cameraChoices, review, message);
    const generation = section(t('יצירת פרומפט להדמיות','إنشاء موجّه للصور'),[element('p',{className:'bio-prompt-help',textContent:t('ניצור פרומפט אחד לשלוש תמונות נפרדות: אורגניזם, מוצר ריבועי ומוצר או שילוב עם האורגניזם במלבן.','سننشئ موجّهًا واحدًا لثلاث صور منفصلة: الكائن الحي، المنتج المربع، والمنتج أو دمجه مع الكائن الحي في مستطيل.')} )]);
    body.append(generation);
    generation.append(readyActions);
    const history = element('div',{className:FRAME+' bio-prompt-history'},[element('label',{className:'module-field'},[t('גרסאות פרומפט שמורות','إصدارات الموجّه المحفوظة'),activeVersion]),element('p',{className:'bio-prompt-help',textContent:t('בחירת גרסה מציגה פרומפט שנשמר בעבר. ליצירת גרסה מהאפיון העדכני לחצו על צור פרומפט.','يعرض اختيار الإصدار موجّهًا محفوظًا سابقًا. لإنشاء إصدار من المواصفات الحالية اضغطوا إنشاء موجّه.')} )]);
    history.hidden = !versions.length;
    if (!readOnly) {
      generation.insertBefore(action(t('צור פרומפט', 'إنشاء موجّه'), () => {generate(false);history.hidden=!versions.length;}),readyActions);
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
      const finishStatus = element('p',{role:'status',ariaLive:'polite',className:'bio-finish-status'});
      const finishLabel = t('סיום שלב ההדמיות', 'إنهاء مرحلة الصور');
      const finishButton = action(finishLabel, async () => {
        finishButton.dataset.phase = 'saving';
        finishButton.setAttribute('aria-busy','true');
        finishButton.textContent = t('שומר ומסיים…','جارٍ الحفظ والإنهاء…');
        finishStatus.textContent=t('בודקים ושומרים את ההדמיות…','جارٍ التحقق من الصور وحفظها…');
        try {
          await waitForUploads();
          const absent = ANGLES.filter(id=>!images[id]);
          if (absent.length) {
            finishStatus.textContent=t('חסרות תמונות: ','الصور الناقصة: ')+absent.map(id=>SCENES[id][language]).join(' · ');
            return;
          }
          if (!isCurrent(versions[Number(activeVersion.value)])) {
            finishStatus.textContent=t('הפרומפט אינו עדכני. צרו פרומפט מהאפיון הנוכחי לפני סיום. התמונות שלכם נשמרות.','الموجّه غير محدّث. أنشئوا موجّهًا من المواصفات الحالية قبل الإنهاء. ستبقى صوركم محفوظة.');
            return;
          }
          const saved = await finish();
          if (!saved) {
            finishStatus.textContent=t('לא ניתן להשלים את השמירה. נסו שוב ובדקו את הודעת השמירה בראש העמוד.','تعذّر إكمال الحفظ. حاولوا مجددًا وتحققوا من رسالة الحفظ أعلى الصفحة.');
            return;
          }
          finishStatus.textContent=t('✓ שלב ההדמיות הושלם ונשמר בענן. אפשר לעבור לפוסטר החקר.','✓ اكتملت مرحلة الصور وحُفظت في السحابة. يمكن الانتقال إلى ملصق البحث.');
          finishButton.dataset.phase = 'completed';
          finishButton.textContent = t('✓ שלב ההדמיות הושלם','✓ اكتملت مرحلة الصور');
          const next = action(t('מעבר לפוסטר חקר','الانتقال إلى ملصق البحث'), async () => {
            next.dataset.phase = 'saving';
            next.setAttribute('aria-busy','true');
            next.textContent = t('פותח את פוסטר החקר…','جارٍ فتح ملصق البحث…');
            try {
              await waitForUploads();
              if (!ANGLES.every(id=>images[id]) || !isCurrent(versions[Number(activeVersion.value)])) throw new Error('stale');
              if (!(await flush())) throw new Error('save');
              ctx.navigate('poster');
            } catch {
              next.dataset.phase = '';
              next.removeAttribute('aria-busy');
              next.textContent=t('מעבר לפוסטר חקר','الانتقال إلى ملصق البحث');
              finishStatus.textContent=t('המעבר לא הושלם. נסו שוב לאחר השמירה.','لم يكتمل الانتقال. حاولوا مجددًا بعد الحفظ.');
            }
          }, {className:'shell-btn bio-finish-next'});
          if (!finishStatus.nextElementSibling?.matches('.bio-finish-next')) finishStatus.after(next);
        } catch {
          finishStatus.textContent=t('לא ניתן להשלים את השלב. נסו שוב.','تعذّر إكمال المرحلة. حاولوا مجددًا.');
        } finally {
          finishButton.removeAttribute('aria-busy');
          if (finishButton.dataset.phase !== 'completed') {
            finishButton.dataset.phase = '';
            finishButton.textContent = finishLabel;
          }
        }
      }, {className:'shell-btn bio-finish-button'});
      body.append(history, panels, previousRenders, refinement, finishButton, finishStatus);
    }
    if (readOnly) body.append(history, panels, previousRenders);
    renderImagesHistory();
    dates();
    activeVersion.value = String(versions.length - 1);
    renderVersions();
  };
  draw.isComplete = (state,sources) => {
    const approved=state.approvedPrompt??{};
    const parts=(sources.product.state?.parts??[]).map(part=>part.name?.trim()).filter(Boolean);
    const values=resolvePromptValues(promptInputs(sources.research.state??{},sources.product.state??{},language),approved.completions,parts);
    const options=content.fields.find(field=>field.id==='angles').choices;
    const camera={overview:options[3].he,organism:options[1].he,inspiration:options[4].he,...approved.camera};
    return ANGLES.every(id=>state.images?.[id]) && currentPromptVersion(approved.versions?.at(-1),values,camera,{research:sources.research.revision,product:sources.product.revision});
  };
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
