import { PEER_FEEDBACK, projectAnswers } from './project-inputs.js';
import { projectMedia } from './media.js';
import { SCENES } from './prompt-source.js';

/** Attach source excerpts to the existing poster controls after their normal render. */
export function mountPosterSources(state, profile, { readOnly = false, projectBinding, projectReview, markChanged, openPrompt } = {}) {
  const list = document.getElementById('fill-list');
  if (!list) return () => {};
  let active = true;
  let imageRequest;
  function addOrganismImage(t) {
    const research = state?.modules?.research?.state ?? state?.modules?.research;
    const input = document.getElementById('img-1-file');
    const image = document.getElementById('img-1');
    const card = list.querySelector('.poster-image-question');
    if (readOnly || !card || !input || image?.classList.contains('show') || !research?.organism?.image ||
        card.querySelector('[data-project-source]')) return;
    let url;
    try {
      url = new URL(research.organism.image);
      const base = new URL('images/', profile.projectWorkspace.researchUrl);
      if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) ||
          !/\.(png|webp|jpe?g)$/i.test(url.pathname) || url.search || url.hash || url.username || url.password) return;
    } catch { return; }
    const use = document.createElement('button');
    use.className = 'pb sec';
    use.type = 'button';
    use.dataset.projectSource = '';
    use.textContent = t('תמונת האורגניזם מהמאגר', 'صورة الكائن الحي من قاعدة البيانات');
    const status = document.createElement('p');
    status.role = 'status';
    status.dataset.projectSource = '';
    use.addEventListener('click', async () => {
      if (!active || imageRequest || input.files.length || image?.classList.contains('show')) return;
      use.disabled = true;
      imageRequest = new AbortController();
      try {
        const response = await fetch(url, {
          credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
          signal: AbortSignal.any([imageRequest.signal, AbortSignal.timeout(12000)]),
        });
        if (!response.ok) throw new Error('image');
        const blob = await response.blob();
        if (!['image/webp','image/png','image/jpeg'].includes(blob.type) || blob.size > 8 * 1024 * 1024) throw new Error('image');
        if (!active || !use.isConnected || image?.classList.contains('show') || input.files.length) return;
        const files = new DataTransfer();
        files.items.add(new File([blob], url.pathname.split('/').pop(), { type: blob.type }));
        input.files = files.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      } catch {
        if (active) status.textContent = t('תמונת המאגר לא נטענה. נסו שוב.', 'تعذّر تحميل الصورة من قاعدة البيانات. حاولوا مجددًا.');
      } finally {
        imageRequest = null;
        use.disabled = false;
      }
    });
    card.append(use, status);
  }

  function addProductImages(t, language) {
    const card = list.querySelector('.poster-image-question');
    const images = state?.modules?.prompt?.state?.images;
    if (!projectBinding || readOnly || !images || !card || card.querySelector('[data-project-renders]')) return;
    const entries = Object.entries(SCENES).filter(([id]) => images[id]);
    if (!entries.length) return;
    const picker = document.createElement('details');
    picker.dataset.projectSource = '';
    picker.dataset.projectRenders = '';
    const summary = document.createElement('summary');
    summary.textContent = t('בחירת הדמיה מתיק הקבוצה', 'اختيار صورة من ملف المجموعة');
    picker.append(summary);
    const status = document.createElement('p');
    status.role = 'status';
    const media = projectMedia(projectBinding);
    for (const [slot, label] of [['main', t('תמונה ראשית', 'الصورة الرئيسية')],
      ['1', t('תמונה ראשונה', 'الصورة الأولى')], ['2', t('תמונה שנייה', 'الصورة الثانية')]]) {
      const input = document.getElementById('img-' + slot + '-file');
      const image = document.getElementById('img-' + slot);
      const filled = () => image?.classList.contains('show') || input?.files.length;
      if (!input || filled()) continue;
      const row = document.createElement('label');
      row.className = 'module-field';
      row.append(label);
      const select = document.createElement('select');
      const intended = { main:'overview', '1':'organism', '2':'inspiration' }[slot];
      for (const [id, scene] of entries.filter(([id])=>id===intended)) select.add(new Option(scene[language], id));
      if (!select.options.length) continue;
      const use = document.createElement('button');
      use.className = 'pb sec';
      use.type = 'button';
      use.textContent = t('העברה לחריץ הריק', 'النقل إلى الخانة الفارغة');
      use.addEventListener('click', async () => {
        if (!active || filled() || imageRequest) return;
        imageRequest = new AbortController();
        const controller = imageRequest;
        use.disabled = true;
        try {
          const blob = await media.read(images[select.value], controller.signal);
          if (!active || !use.isConnected || filled()) return;
          const files = new DataTransfer();
          files.items.add(new File([blob], 'biomimicry-render', { type: blob.type }));
          input.files = files.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        } catch {
          if (active) status.textContent = t('לא ניתן לטעון את ההדמיה.', 'تعذّر تحميل الصورة.');
        } finally {
          imageRequest = null;
          use.disabled = filled();
        }
      });
      row.append(select, use);
      picker.append(row);
    }
    if (picker.querySelector('button')) {
      status.dataset.projectSource = '';
      card.append(picker, status);
    }
  }

  const review = projectReview ?? {};
  function trackEdits(event) {
    const id = event.target.id?.replace(/^panel-/, '');
    if (profile.questions.some(question => question.id === id)) (review.edited ??= {})[id] = true;
  }
  function trackImageEdits(event) {
    const slot = {'img-main-file':'main','img-1-file':'one','img-2-file':'two'}[event.target.id];
    if (slot && event.target.files?.length) (review.editedImages ??= {})[slot] = true;
  }
  function trackDirectEdits(event) {
    if (!list.contains(event.target)) trackEdits(event);
  }
  if (!readOnly) {
    list.addEventListener('input', trackEdits, true);
    document.addEventListener('input', trackDirectEdits, true);
    document.addEventListener('change', trackImageEdits, true);
  }

  function addReview(t) {
    if (list.querySelector('[data-project-review]')) return;
    const section = document.createElement('section');
    section.className = 'fill-question-group';
    section.dataset.projectSource = '';
    section.dataset.projectReview = '';
    const heading = document.createElement('h3');
    heading.className = 'fill-question-heading';
    heading.textContent = t('משוב, בדיקה ושיפור', 'الملاحظات والاختبار والتحسين');
    section.append(heading);
    function group(title) {
      const fieldset = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = title;
      fieldset.append(legend);
      section.append(fieldset);
      return fieldset;
    }
    function addChoice(host, name, id, title, type, checked, update) {
      const label = document.createElement('label');
      label.className = 'project-review-choice';
      const input = document.createElement('input');
      Object.assign(input, { type, name, value: id, checked, disabled: readOnly });
      input.addEventListener('change', () => { update(input.checked); markChanged(); });
      label.append(input, title);
      host.append(label);
    }
    const feedback = group(t('מה הציעו העמיתים לשפר?', 'ما التحسينات التي اقترحها الزملاء؟'));
    for (const [id, he, ar] of PEER_FEEDBACK) {
      addChoice(feedback, 'peer-feedback', id, t(he, ar), 'checkbox', Boolean(review.feedback?.[id]), checked => {
        (review.feedback ??= {})[id] = checked;
      });
    }
    for (const [key, title] of [
      ['need', t('המוצר נותן מענה לצורך?', 'هل يلبي المنتج الحاجة؟')],
      ['mechanism', t('המנגנון פועל כמתוכנן?', 'هل تعمل الآلية كما خُطّط لها؟')],
      ['use', t('קל להשתמש במוצר?', 'هل استخدام المنتج سهل؟')],
    ]) {
      const host = group(title);
      for (const [id, label] of [['yes', t('כן', 'نعم')], ['partial', t('חלקית', 'جزئيًا')], ['no', t('לא', 'لا')]]) {
        addChoice(host, 'test-' + key, id, label, 'radio', review.tests?.[key] === id, checked => {
          if (checked) (review.tests ??= {})[key] = id;
        });
      }
    }
    const improve = document.createElement('label');
    improve.className = 'module-field';
    improve.textContent = t('אילו שיפורים ביצענו אחרי המשוב והבדיקה?', 'ما التحسينات التي أجريناها بعد الملاحظات والاختبار؟');
    const text = document.createElement('textarea');
    Object.assign(text, { value: review.improvements ?? '', maxLength: 650, rows: 2, readOnly, dir: 'auto' });
    text.addEventListener('input', () => { review.improvements = text.value; markChanged(); });
    improve.append(text);
    section.append(improve);
    if (!readOnly && openPrompt) {
      const button = document.createElement('button');
      Object.assign(button, { type: 'button', className: 'pb sec', textContent: t('שיפור ההדמיה במחולל הפרומפט', 'تحسين الصورة في منشئ الموجّهات') });
      button.addEventListener('click', openPrompt);
      section.append(button);
    }
    list.append(section);
  }

  const draw = () => {
    const language = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'he';
    const t = (he, ar) => language === 'ar' ? ar : he;
    addOrganismImage(t);
    addProductImages(t, language);
    addReview(t);
    if (list.querySelector('[data-project-excerpts]')) return;
    const answers = projectAnswers(state, language);
    const details = document.createElement('details');
    details.dataset.projectExcerpts = '';
    details.dataset.projectSource = '';
    const heading = document.createElement('summary');
    heading.textContent = t('תשובות מהחקר ומהאפיון', 'إجابات من البحث ومواصفات المنتج');
    details.append(heading);
    for (const question of profile.questions) {
      const entries = [...new Set((answers[question.id] ?? []).filter(value => typeof value === 'string' && value.trim()))];
      if (!entries.length) continue;
      const label = document.createElement('strong');
      label.textContent = question.label[language];
      details.append(label);
      for (const value of entries) {
        const excerpt = document.createElement('p');
        excerpt.dir = 'auto';
        excerpt.textContent = value;
        details.append(excerpt);
      }
    }
    if (details.childElementCount > 1) list.append(details);
  };
  const observer = new MutationObserver(draw);
  observer.observe(list, { childList: true });
  draw();
  return () => {
    active = false;
    imageRequest?.abort();
    observer.disconnect();
    list.removeEventListener('input', trackEdits, true);
    document.removeEventListener('input', trackDirectEdits, true);
    document.removeEventListener('change', trackImageEdits, true);
    list.querySelectorAll('[data-project-source]').forEach(details => details.remove());
  };
}
