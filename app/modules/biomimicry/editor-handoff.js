import { projectAnswers } from './project-inputs.js';

/** Attach source excerpts to the existing poster controls after their normal render. */
export function mountPosterSources(state, profile, { readOnly = false } = {}) {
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

  const draw = () => {
    const language = document.documentElement.lang === 'ar' ? 'ar' : 'he';
    const t = (he, ar) => language === 'ar' ? ar : he;
    const answers = projectAnswers(state, language);
    addOrganismImage(t);
    for (const question of profile.questions) {
      const control = document.getElementById('panel-' + question.id);
      const card = control?.closest('.edit-card');
      if (!card || card.querySelector('[data-project-source]')) continue;
      const additions = [...new Set((answers[question.id] ?? [])
        .filter(value => typeof value === 'string' && value.trim()))];
      if (!additions.length) continue;
      const details = document.createElement('details');
      details.dataset.projectSource = '';
      const heading = document.createElement('summary');
      heading.textContent = t('תשובות מהחקר ומהאפיון', 'إجابات من البحث ومواصفات المنتج');
      details.append(heading);
      for (const answer of additions) {
        const excerpt = document.createElement('p');
        excerpt.dir = 'auto';
        excerpt.style.whiteSpace = 'pre-wrap';
        excerpt.textContent = answer;
        details.append(excerpt);
        const limit = question.maxLength;
        if (!readOnly && control.value === '' && (!limit || answer.length <= limit)) {
          const use = document.createElement('button');
          use.className = 'pb sec';
          use.type = 'button';
          use.textContent = t('העברה לשדה הריק', 'النقل إلى الحقل الفارغ');
          use.addEventListener('click', () => {
            if (control.readOnly || control.value !== '') return;
            control.value = answer;
            control.dispatchEvent(new Event('input', { bubbles: true }));
            control.focus();
            for (const button of details.querySelectorAll('button')) button.disabled = true;
          });
          details.append(use);
        }
      }
      card.append(details);
    }
  };
  const observer = new MutationObserver(draw);
  observer.observe(list, { childList: true });
  draw();
  return () => {
    active = false;
    imageRequest?.abort();
    observer.disconnect();
    list.querySelectorAll('[data-project-source]').forEach(details => details.remove());
  };
}
