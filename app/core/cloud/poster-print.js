// The existing staff verification and poster load determine who can use this UI.
const managementRoles = new Set([
  'admin', 'activities_manager', 'operation_manager', 'domain_manager',
  'business_development_manager', 'instructor_manager',
]);

export function canPrintProfessional(role) {
  return managementRoles.has(role);
}

export function choosePosterPdf(source, label, onChoose) {
  const dialog = document.createElement('dialog');
  dialog.className = 'poster-print-dialog';
  dialog.setAttribute('aria-label', label('הפקת PDF', 'إنشاء PDF'));
  dialog.dir = 'rtl';
  for (const [mode, title] of [
    ['pdf', label('PDF רגיל – A4', 'PDF عادي – A4')],
    ['pdf-large', label('PDF להדפסה מקצועית – 50×70 ס״מ', 'PDF للطباعة الاحترافية – 50×70 سم')],
    [null, label('ביטול', 'إلغاء')],
  ]) {
    const option = document.createElement('button');
    option.type = 'button';
    option.textContent = title;
    option.style.display = 'block';
    option.style.marginBlock = '.4em';
    option.addEventListener('click', () => {
      dialog.close();
      if (mode) onChoose(mode);
    });
    dialog.append(option);
  }
  dialog.addEventListener('close', () => {
    dialog.remove();
    source.focus();
  }, {once: true});
  document.body.append(dialog);
  dialog.showModal();
}

// Leave a half-millimeter at each end for browsers that round the PDF MediaBox.
const scale = 699 / 297;
const horizontalMargin = (500 - 210 * scale) / 2;
const professionalStyles = `
@media print {
  @page poster-professional { size: 500mm 700mm; margin: 0; }
  html.poster-professional, html.poster-professional body,
  html.poster-professional #wrap { width: 499.5mm !important; height: 699.5mm !important; }
  html.poster-professional body { page: poster-professional; margin: 0 !important; }
  html.poster-professional #wrap { position: relative !important; display: block !important; }
  /* Print the fills without backdrop blur to avoid flattening the artwork behind them. */
  html.poster-professional #poster :is(.image-box, .box, #p-bar, #p-names, #process-surface) {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  html.poster-professional #poster {
    position: absolute !important;
    inset: .5mm auto auto ${horizontalMargin}mm !important;
    margin: 0 !important;
    transform: scale(${scale}) !important;
    transform-origin: top left !important;
  }
}
`;

export function printManagedPoster(mode, metadata) {
  if (mode === 'pdf') return window.producePdf();
  if (mode === 'pdf-large') return window.producePdf(() => printProfessionalPoster(metadata));
}

function printAnswerOverflows(answer) {
  const content = answer.closest('.bi');
  return answer.clientHeight > 0 && (
    answer.scrollHeight > answer.clientHeight + 2 ||
    answer.scrollWidth > answer.clientWidth + 2 ||
    (content && answer.getBoundingClientRect().bottom > content.getBoundingClientRect().bottom + 2)
  );
}

function fitPrintAnswers(changedStyles) {
  const answers = document.querySelectorAll('#poster .box textarea:not([hidden]), #poster .numbered-answer');
  for (const answer of answers) {
    if (!printAnswerOverflows(answer)) continue;
    const text = [answer, ...answer.querySelectorAll('.na-line > span')];
    const sizes = text.map(element => parseFloat(getComputedStyle(element).fontSize));
    for (const element of text) {
      changedStyles.push([element, element.style.getPropertyValue('font-size'), element.style.getPropertyPriority('font-size')]);
    }
    for (let ratio = .95; ratio > .55 && printAnswerOverflows(answer); ratio -= .05) {
      for (const [index, element] of text.entries()) {
        element.style.setProperty('font-size', `${Math.max(8, sizes[index] * ratio)}px`, 'important');
      }
    }
    if (printAnswerOverflows(answer)) return false;
  }
  return true;
}

function offerFinalPdf(title, label) {
  const dialog = document.createElement('dialog');
  dialog.dir = 'rtl';
  const explanation = document.createElement('p');
  explanation.textContent = label(
    'בחרו את קובץ ה־PDF שנשמר מחלון ההדפסה כדי להוריד קובץ סופי במידת חיתוך 500×700 מ״מ.',
    'اختاروا ملف PDF المحفوظ من نافذة الطباعة لتنزيل الملف النهائي بمقاس قص 500×700 مم.');
  dialog.setAttribute('aria-label', label('השלמת קובץ לבית הדפוס', 'إعداد الملف النهائي للمطبعة'));
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.pdf,application/pdf';
  input.setAttribute('aria-label', label('קובץ ה־PDF שנשמר', 'ملف PDF المحفوظ'));
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const close = document.createElement('button');
  close.textContent = label('סגירה', 'إغلاق');
  close.onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), {once: true});
  input.addEventListener('change', async () => {
    const [file] = input.files;
    if (!file) return;
    input.disabled = true;
    try {
      if (file.size > 100 * 1024 * 1024) throw Error('file too large');
      const {finalizeProfessionalPdf} = await import('./professional-pdf.mjs');
      const result = await finalizeProfessionalPdf(await file.arrayBuffer(), title);
      if (!dialog.open) return;
      const href = URL.createObjectURL(new Blob([result], {type: 'application/pdf'}));
      const download = document.createElement('a');
      download.href = href;
      download.download = title + ' – print.pdf';
      download.textContent = label('הורדת הקובץ הסופי', 'تنزيل الملف النهائي');
      status.replaceChildren(download);
      status.prepend(label('מידת החיתוך והטמעת הגופנים אומתו. ', 'تم التحقق من مقاس القص وتضمين الخطوط. '));
      dialog.addEventListener('close', () => URL.revokeObjectURL(href), {once: true});
    } catch {
      status.textContent = label('הקובץ לא עבר בדיקה. שמרו שוב כ־PDF בעמוד אחד, ללא כותרות עליונות ותחתונות.',
        'لم يجتز الملف الفحص. احفظوه مجددًا بصيغة PDF في صفحة واحدة وبدون رؤوس أو تذييلات.');
    } finally {
      input.disabled = false;
      input.value = '';
    }
  });
  dialog.append(explanation, input, status, close);
  document.body.append(dialog);
  dialog.showModal();
}

function printProfessionalPoster({program, school, label}) {
  const page = document.documentElement;
  if (page.classList.contains('poster-professional')) return;
  const title = document.title;
  const changedStyles = [];
  const styles = document.createElement('style');
  styles.textContent = professionalStyles;
  const safeName = text => String(text || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().slice(0, 70);
  const schoolName = school || document.getElementById('poster-school')?.value;
  const groupName = document.getElementById('poster-project')?.value;
  document.title = [
    program, schoolName || label('בית ספר ללא שם', 'مدرسة بلا اسم'),
    groupName || label('קבוצה ללא שם', 'مجموعة بلا اسم'), '50x70 cm',
  ].map(safeName).join(' – ');
  document.head.append(styles);
  page.classList.add('poster-professional');
  function reset() {
    window.removeEventListener('afterprint', finish);
    styles.remove();
    page.classList.remove('poster-professional');
    for (const [element, size, priority] of changedStyles) {
      if (size) element.style.setProperty('font-size', size, priority);
      else element.style.removeProperty('font-size');
    }
    document.title = title;
  }
  const printTitle = document.title;
  function finish() {
    reset();
    offerFinalPdf(printTitle, label);
  }
  window.addEventListener('afterprint', finish, {once: true});
  try {
    if (!fitPrintAnswers(changedStyles)) {
      reset();
      alert(label('חלק מהתשובות אינן נכנסות בהדפסה. קצרו אותן ונסו שוב.',
        'بعض الإجابات لا تتسع للطباعة. اختصروها ثم حاولوا مجددًا.'));
      return;
    }
    window.print();
  } catch (error) {
    reset();
    throw error;
  }
}
