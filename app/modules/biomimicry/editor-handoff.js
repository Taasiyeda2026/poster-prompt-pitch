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

  const draw = () => {
    const language = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'he';
    const t = (he, ar) => language === 'ar' ? ar : he;
    addOrganismImage(t);
    addProductImages(t, language);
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
