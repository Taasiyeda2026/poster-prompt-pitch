import { PDFDocument } from '../../vendor/pdf-lib/pdf-lib-1.17.1.min.mjs';
import { toJpeg } from '../../vendor/html-to-image/html-to-image.mjs';

// The existing staff verification and poster load determine who can use this UI.
const managementRoles = new Set([
  'admin', 'activities_manager', 'operation_manager', 'domain_manager',
  'business_development_manager', 'instructor_manager',
]);

export function canPrintProfessional(role) {
  return managementRoles.has(role);
}

const pointsPerMillimeter = 72 / 25.4;
const pageWidthMm = 500;
const pageHeightMm = 700;
// Fill the 50×70 cm sheet from the A4 artboard without letterboxing.
const scale = pageHeightMm / 297;
const horizontalMargin = (pageWidthMm - 210 * scale) / 2;
// ~300 DPI of the CSS millimeter layout for print-shop detail.
const capturePixelRatio = 300 / 96;

const professionalStyles = `
html.poster-professional,
html.poster-professional body,
html.poster-professional #wrap {
  width: ${pageWidthMm}mm !important;
  height: ${pageHeightMm}mm !important;
  margin: 0 !important;
  padding: 0 !important;
  background: none !important;
  min-height: 0 !important;
  overflow: hidden !important;
}
html.poster-professional body {
  position: relative !important;
}
html.poster-professional #toolbar,
html.poster-professional #sp,
html.poster-professional .counter,
html.poster-professional .ichg,
html.poster-professional .logo-box:after,
html.poster-professional .back-to-top,
html.poster-professional .poster-cloud-toolbar {
  display: none !important;
}
html.poster-professional #wrap {
  position: relative !important;
  display: block !important;
}
/* Flatten translucent fills so capture keeps the artwork underneath. */
html.poster-professional #poster :is(.image-box, .box, #p-bar, #p-names, #process-surface) {
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
html.poster-professional #poster {
  position: absolute !important;
  inset: 0 auto auto ${horizontalMargin}mm !important;
  margin: 0 !important;
  width: 210mm !important;
  height: 297mm !important;
  zoom: 1 !important;
  transform: scale(${scale}) !important;
  transform-origin: top left !important;
  box-shadow: none !important;
  outline: none !important;
  overflow: hidden !important;
  max-height: none !important;
}
html.poster-professional #poster,
html.poster-professional #approved-bg-image {
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}
`;

export function printManagedPoster(mode, metadata) {
  if (mode === 'pdf') return window.producePdf();
  if (mode === 'pdf-large') {
    window.professionalPdfStatus = 'preparing';
    delete window.professionalPdfBytes;
    delete window.professionalPdfFileName;
    delete window.professionalPdfError;
    return window.producePdf(() => printProfessionalPoster(metadata)).then(result => {
      if (window.professionalPdfStatus === 'preparing') {
        window.professionalPdfStatus = 'failed';
        window.professionalPdfError = 'print_prep_failed';
      }
      return result;
    }, error => {
      if (window.professionalPdfStatus === 'preparing') {
        window.professionalPdfStatus = 'failed';
        window.professionalPdfError = error == null ? 'print_failed' : professionalPdfErrorText(error);
      }
      throw error;
    });
  }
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
    const text = [answer, ...answer.querySelectorAll('.na-line > span, .ai-tool-card > span')];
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

export function safeProfessionalFileName(text) {
  return String(text || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().slice(0, 70);
}

// html-to-image rejects with a bare Event when an <img> has no src: it fetches the
// document URL, embeds HTML as a data URL, then fails to decode it as an image.
export function professionalPdfErrorText(error) {
  if (error == null || error === '') return 'capture_failed';
  if (typeof error === 'string') return error.slice(0, 200) || 'capture_failed';
  if (typeof error?.message === 'string' && error.message) return error.message.slice(0, 200);
  if (typeof Event !== 'undefined' && error instanceof Event) {
    return `capture_failed:${error.type || 'event'}`;
  }
  try {
    const text = String(error);
    if (text && text !== '[object Object]') return text.slice(0, 200);
  } catch {}
  return 'capture_failed';
}

function keepProfessionalCaptureNode(node) {
  if (!(node instanceof Element)) return true;
  if (node.classList?.contains('poster-cloud-toolbar')) return false;
  if (node instanceof HTMLImageElement && !node.getAttribute('src')) return false;
  return true;
}

function waitForPaint() {
  return new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

export function downloadProfessionalPdf(bytes, fileName) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}

async function buildProfessionalPdf(wrap, title) {
  const width = wrap.offsetWidth;
  const height = wrap.offsetHeight;
  if (!(width > 0 && height > 0)) throw new Error('empty_poster');
  const capture = toJpeg(wrap, {
    quality: 0.93,
    pixelRatio: capturePixelRatio,
    canvasWidth: width,
    canvasHeight: height,
    backgroundColor: '#ffffff',
    cacheBust: false,
    skipAutoScale: true,
    // Drop chrome and empty <img> slots; missing src makes html-to-image fetch the page.
    filter: keepProfessionalCaptureNode,
    // Avoid hanging forever if a font/image embed never settles.
    imagePlaceholder:
      'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  });
  const dataUrl = await Promise.race([
    capture,
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error('capture_timeout')), 45000);
      capture.then(() => clearTimeout(timer), () => clearTimeout(timer));
    }),
  ]);
  const jpeg = Uint8Array.from(atob(dataUrl.split(',')[1]), char => char.charCodeAt(0));
  const documentPdf = await PDFDocument.create();
  const page = documentPdf.addPage([
    pageWidthMm * pointsPerMillimeter,
    pageHeightMm * pointsPerMillimeter,
  ]);
  const image = await documentPdf.embedJpg(jpeg);
  page.drawImage(image, {
    x: 0,
    y: 0,
    width: page.getWidth(),
    height: page.getHeight(),
  });
  if (title) documentPdf.setTitle(title);
  const mediaBox = [0, 0, pageWidthMm * pointsPerMillimeter, pageHeightMm * pointsPerMillimeter];
  page.setMediaBox(...mediaBox);
  page.setCropBox(...mediaBox);
  page.setTrimBox(...mediaBox);
  return documentPdf.save({ useObjectStreams: false });
}

export async function mergeProfessionalPdfPages(pages, title) {
  const documentPdf = await PDFDocument.create();
  for (const bytes of pages) {
    const source = await PDFDocument.load(bytes, { updateMetadata: false });
    const copied = await documentPdf.copyPages(source, source.getPageIndices());
    for (const page of copied) documentPdf.addPage(page);
  }
  if (title) documentPdf.setTitle(title);
  return documentPdf.save({ useObjectStreams: false });
}

export async function captureProfessionalPosterBytes({
  program,
  school,
  label,
  download = false,
  fileName,
}) {
  const page = document.documentElement;
  if (page.classList.contains('poster-professional')) {
    throw new Error('busy');
  }
  const titleBackup = document.title;
  const changedStyles = [];
  const styles = document.createElement('style');
  styles.textContent = professionalStyles;
  const schoolName = school || document.getElementById('poster-school')?.value;
  const groupName = document.getElementById('poster-project')?.value;
  const title = fileName?.replace(/\.pdf$/i, '') || [
    program, schoolName || label('בית ספר ללא שם', 'مدرسة بلا اسم'),
    groupName || label('קבוצה ללא שם', 'مجموعة بلا اسم'), '50x70 cm',
  ].map(safeProfessionalFileName).join(' – ');
  document.title = title;
  document.head.append(styles);
  page.classList.add('poster-professional');
  window.professionalPdfStatus = 'preparing';
  if (download) {
    delete window.professionalPdfBytes;
    delete window.professionalPdfFileName;
  }

  function reset() {
    styles.remove();
    page.classList.remove('poster-professional');
    for (const [element, size, priority] of changedStyles) {
      if (size) element.style.setProperty('font-size', size, priority);
      else element.style.removeProperty('font-size');
    }
    document.title = titleBackup;
  }

  try {
    if (!fitPrintAnswers(changedStyles)) {
      reset();
      window.professionalPdfStatus = 'overflow';
      throw new Error('overflow');
    }
    await document.fonts?.ready;
    await waitForPaint();
    const wrap = document.getElementById('wrap');
    if (!wrap) throw new Error('missing_wrap');
    const bytes = await buildProfessionalPdf(wrap, title);
    if (download) {
      const name = `${title}.pdf`;
      window.professionalPdfBytes = bytes;
      window.professionalPdfFileName = name;
      window.professionalPdfStatus = 'ready';
      downloadProfessionalPdf(bytes, name);
    }
    reset();
    return bytes;
  } catch (error) {
    if (window.professionalPdfStatus !== 'overflow') {
      window.professionalPdfStatus = 'failed';
      window.professionalPdfError = professionalPdfErrorText(error);
    }
    reset();
    throw error;
  }
}

async function printProfessionalPoster({ program, school, label }) {
  try {
    await captureProfessionalPosterBytes({ program, school, label, download: true });
  } catch (error) {
    if (error?.message === 'overflow') {
      alert(label('חלק מהתשובות אינן נכנסות בהדפסה. קצרו אותן ונסו שוב.',
        'بعض الإجابات لا تتسع للطباعة. اختصروها ثم حاولوا مجددًا.'));
      return;
    }
    alert(label('לא ניתן להפיק את קובץ ה-PDF לבית הדפוס. נסו שוב.',
      'تعذّر إنشاء ملف PDF للمطبعة. حاولوا مجددًا.'));
    throw error;
  }
}
