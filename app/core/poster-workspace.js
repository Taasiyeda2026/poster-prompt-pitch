window.PosterWorkspace = (() => {
  let generation = 0;
  let loading;

  function current() {
    const owner = generation;
    return () => owner === generation;
  }

  function begin() {
    generation++;
    if (!loading) {
      loading = document.createElement('p');
      loading.className = 'poster-loading';
      loading.setAttribute('role', 'status');
      document.body.append(loading);
    }
    loading.textContent = document.documentElement.lang === 'ar'
      ? 'جارٍ تحميل الملصق…' : 'טוען את הפוסטר…';
    document.body.classList.add('poster-is-loading');
    loading.hidden = false;
    return current();
  }

  function finish() {
    document.body.classList.remove('poster-is-loading');
    if (loading) loading.hidden = true;
  }

  function cancel() {
    generation++;
    finish();
  }

  async function load(action) {
    const ownsLoad = begin();
    try {
      return await action(ownsLoad);
    } catch (error) {
      if (ownsLoad()) throw error;
    } finally {
      if (ownsLoad()) finish();
    }
  }

  function clearArtwork() {
    for (const id of ['approved-bg-image', 'img-main', 'img-1', 'img-2', 'school-logo-img']) {
      const image = document.getElementById(id);
      image?.removeAttribute('src');
      image?.classList.remove('show');
    }
    const logo = document.getElementById('school-logo-box');
    if (logo) logo.hidden = true;
    const notice = document.getElementById('poster-submit-status');
    if (notice) notice.textContent = '';
    for (const field of document.querySelectorAll('#wrap input:not([type=hidden]), #wrap textarea, #pcf input, #fill-list input, #fill-list textarea')) {
      if (['text', 'textarea', 'file'].includes(field.type)) field.value = '';
    }
  }

  const steps = {
    students: ['פרטי הקבוצה', 'بيانات المجموعة', 'בדקו את השמות והכיתה. אחר כך עברו למילוי.', 'تحقّقوا من الأسماء والصفّ، ثم انتقلوا إلى التعبئة.'],
    content: ['מילוי הפוסטר', 'تعبئة الملصق', 'השלימו את התשובות. אחר כך בדקו את הפוסטר בתצוגה המקדימה.', 'أكملوا الإجابات، ثم راجعوا الملصق في المعاينة.'],
    design: ['בדיקה ועיצוב', 'المراجعة والتصميم', 'בדקו את התצוגה המקדימה. כשתסיימו, בחרו ״שליחה״.', 'راجعوا المعاينة، وعند الانتهاء اختاروا «إرسال».'],
  };

  function updateStep(name) {
    const tabs = document.querySelector('#sp .sp-tabs, #sp .sptabs');
    if (!tabs || !Object.hasOwn(steps, name)) return;
    let hint = document.getElementById('poster-step-hint');
    if (!hint) {
      hint = document.createElement('p');
      hint.id = 'poster-step-hint';
      hint.setAttribute('role', 'status');
      tabs.after(hint);
      for (const key of Object.keys(steps)) {
        const button = tabs.querySelector(`[data-tab="${key}"]`);
        if (button) tabs.append(button);
      }
    }
    const ar = document.documentElement.lang === 'ar';
    const [heName, arName, heHint, arHint] = steps[name];
    const position = Object.keys(steps).indexOf(name) + 1;
    hint.textContent = ar
      ? `الخطوة ${position} من 3 · ${arName}. ${arHint}`
      : `שלב ${position} מתוך 3 · ${heName}. ${heHint}`;
    tabs.querySelectorAll('[data-tab]').forEach(button => {
      if (button.dataset.tab === name) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
  }

  function imageNotice(phase) {
    const status = document.getElementById('poster-submit-status');
    if (!status) return;
    const copy = {
      reading: ['מכין את התמונה…', 'جارٍ تجهيز الصورة…'],
      ready: ['התמונה נטענה. השינויים יישמרו אוטומטית.', 'تم تحميل الصورة. ستُحفظ التغييرات تلقائيًا.'],
      error: ['התמונה לא נטענה. נסו לבחור אותה שוב.', 'تعذّر تحميل الصورة. اختاروها مجددًا.'],
    };
    status.textContent = copy[phase][document.documentElement.lang === 'ar' ? 1 : 0];
  }

  function confirmIncomplete() {
    const fields = Array.from(document.querySelectorAll('#fill-list :is(input, textarea, select)[id^="panel-"]'))
      .filter(field => !field.disabled && !field.closest('[hidden]') && field.type !== 'file');
    if (fields.length && fields.every(field => field.value.trim())) return true;
    return window.confirm(document.documentElement.lang === 'ar'
      ? 'بعض حقول الملصق فارغة. هل تريدون إرساله الآن؟'
      : 'חלק מהשדות בפוסטר עדיין ריקים. לשלוח אותו בכל זאת?');
  }

  window.addEventListener('poster:language-changed', () => {
    updateStep(document.querySelector('.sptab.active')?.dataset.tab);
  });

  return { cancel, current, load, clearArtwork, updateStep, imageNotice, confirmIncomplete };
})();
