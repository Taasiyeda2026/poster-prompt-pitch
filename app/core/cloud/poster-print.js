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

function printProfessionalPoster({program, school, group, label}) {
  const page = document.documentElement;
  if (page.classList.contains('poster-professional')) return;
  const title = document.title;
  const styles = document.createElement('style');
  styles.textContent = professionalStyles;
  const safeName = text => String(text || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().slice(0, 70);
  const schoolName = school || document.getElementById('poster-school')?.value;
  const groupName = group || document.getElementById('poster-project')?.value;
  document.title = [
    program, schoolName || label('בית ספר ללא שם', 'مدرسة بلا اسم'),
    groupName || label('קבוצה ללא שם', 'مجموعة بلا اسم'), '50x70 cm',
  ].map(safeName).join(' – ');
  document.head.append(styles);
  page.classList.add('poster-professional');
  function reset() {
    window.removeEventListener('afterprint', reset);
    styles.remove();
    page.classList.remove('poster-professional');
    document.title = title;
  }
  window.addEventListener('afterprint', reset, {once: true});
  try {
    window.print();
  } catch (error) {
    reset();
    throw error;
  }
}
