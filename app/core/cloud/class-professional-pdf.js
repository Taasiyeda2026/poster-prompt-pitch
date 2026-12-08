import {
  captureProfessionalPosterBytes,
  downloadProfessionalPdf,
  mergeProfessionalPdfPages,
  safeProfessionalFileName,
} from './poster-print.js';

export function submittedClassPosters(posters = []) {
  return posters.filter(poster => !poster.deleted && !poster.archived && Boolean(poster.submittedAt));
}

export function classProfessionalPdfLabel(count, label) {
  return label(`הפקת PDF כיתתי (${count} פוסטרים)`, `إنتاج PDF للصف (${count} ملصقات)`);
}

export function classProfessionalPdfHint(label) {
  return label('50×70 ס״מ | הפוסטרים שהוגשו בלבד | קובץ אחד', '50×70 سم | الملصقات المسلَّمة فقط | ملف واحد');
}

export function classProfessionalPdfFileName({ program, school, classGroup, count }) {
  return [
    safeProfessionalFileName(program) || 'program',
    safeProfessionalFileName(school) || 'school',
    safeProfessionalFileName(classGroup) || 'class',
    String(count),
    '50x70',
  ].join(' - ') + '.pdf';
}

export function classProfessionalPdfErrorMessage(error, label) {
  const title = safeProfessionalFileName(error?.posterTitle) || label('פוסטר', 'ملصق');
  const messages = {
    busy: [
      'הפקה כיתתית כבר רצה. המתינו לסיומה לפני הפעלה נוספת.',
      'إنتاج الصف قيد التنفيذ بالفعل. انتظروا انتهاءه قبل المحاولة مجددًا.',
    ],
    overflow: [
      `לא ניתן להפיק את הפוסטר "${title}" — חלק מהתשובות חורגות מהמסגרת.`,
      `تعذّر إنتاج الملصق "${title}" — بعض الإجابات تتجاوز الإطار.`,
    ],
    not_submitted: [
      `הפוסטר "${title}" אינו במצב הוגש ולכן לא נכלל בהפקה.`,
      `الملصق "${title}" ليس في حالة تسليم ولذلك لم يُدرج في الإنتاج.`,
    ],
    wrong_activity: [
      `הפוסטר "${title}" אינו שייך לכיתה שנבחרה.`,
      `الملصق "${title}" لا ينتمي إلى الصف المحدد.`,
    ],
    load_failed: [
      `טעינת הפוסטר "${title}" להפקה נכשלה.`,
      `فشل تحميل الملصق "${title}" للإنتاج.`,
    ],
    render_failed: [
      `הפקת הפוסטר "${title}" נכשלה. בדקו את התוכן ונסו שוב.`,
      `فشل إنتاج الملصق "${title}". راجعوا المحتوى ثم حاولوا مجددًا.`,
    ],
    empty: [
      'אין פוסטרים שהוגשו בכיתה זו להפקה.',
      'لا توجد ملصقات مسلَّمة في هذا الصف للإنتاج.',
    ],
  };
  const code = error?.message && Object.hasOwn(messages, error.message) ? error.message : 'render_failed';
  return label(...messages[code]);
}

export function confirmClassProfessionalPrint({
  school,
  classGroup,
  programName,
  count,
  label,
  root = document.body,
}) {
  return new Promise(resolve => {
    const previous = root.querySelector('dialog.mgmt-class-print-dialog');
    previous?.remove();

    const dialog = document.createElement('dialog');
    dialog.className = 'mgmt-class-print-dialog';
    dialog.setAttribute('aria-labelledby', 'mgmt-class-print-title');

    const form = document.createElement('form');
    form.method = 'dialog';
    form.className = 'mgmt-class-print-dialog-body';

    const title = document.createElement('h2');
    title.id = 'mgmt-class-print-title';
    title.textContent = label('הפקת PDF כיתתי', 'إنتاج PDF للصف');
    form.append(title);

    for (const [caption, value] of [
      [label('בית הספר', 'المدرسة'), school || label('ללא שם', 'بلا اسم')],
      [label('הכיתה', 'الصف'), classGroup || label('ללא שם', 'بلا اسم')],
      [label('התוכנית', 'البرنامج'), programName || label('ללא שם', 'بلا اسم')],
    ]) {
      const row = document.createElement('p');
      row.className = 'mgmt-class-print-meta';
      const strong = document.createElement('strong');
      strong.textContent = caption + ': ';
      row.append(strong, document.createTextNode(value));
      form.append(row);
    }

    const summary = document.createElement('p');
    summary.className = 'mgmt-class-print-summary';
    summary.textContent = label(
      `יופקו ${count} הפוסטרים שהוגשו בכיתה זו, בקובץ PDF אחד בגודל 50×70 ס״מ לכל עמוד.`,
      `سيتم إنتاج ${count} ملصقات مسلَّمة في هذا الصف ضمن ملف PDF واحد بحجم 50×70 سم لكل صفحة.`
    );
    form.append(summary);

    const note = document.createElement('p');
    note.className = 'mgmt-class-print-note';
    note.textContent = label(
      'יש לוודא שכל הפוסטרים נבדקו ומוכנים להדפסה.',
      'يرجى التأكد من مراجعة كل الملصقات وجاهزيتها للطباعة.'
    );
    form.append(note);

    const actions = document.createElement('div');
    actions.className = 'mgmt-class-print-actions';
    const cancel = document.createElement('button');
    cancel.type = 'submit';
    cancel.value = 'cancel';
    cancel.className = 'mgmt-btn mgmt-btn-ghost';
    cancel.textContent = label('ביטול', 'إلغاء');
    const confirm = document.createElement('button');
    confirm.type = 'submit';
    confirm.value = 'confirm';
    confirm.className = 'mgmt-btn mgmt-btn-primary';
    confirm.textContent = label('הפקת PDF', 'إنتاج PDF');
    actions.append(cancel, confirm);
    form.append(actions);
    dialog.append(form);

    const finish = accepted => {
      dialog.removeEventListener('close', onClose);
      dialog.remove();
      resolve(accepted);
    };
    const onClose = () => finish(dialog.returnValue === 'confirm');
    dialog.addEventListener('close', onClose);
    root.append(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else finish(window.confirm(summary.textContent));
  });
}

export function showClassProfessionalProgress(label, root = document.body) {
  let panel = root.querySelector('.mgmt-class-print-progress');
  if (!panel) {
    panel = document.createElement('div');
    panel.className = 'mgmt-class-print-progress';
    panel.setAttribute('role', 'status');
    panel.setAttribute('aria-live', 'polite');
    root.append(panel);
  }
  return {
    update(current, total) {
      panel.hidden = false;
      panel.textContent = label(
        `מפיק פוסטרים – ${current} מתוך ${total}`,
        `جارٍ إنتاج الملصقات – ${current} من ${total}`
      );
    },
    clear() {
      panel.remove();
    },
  };
}

export async function runClassProfessionalPrint({
  posterIds,
  activityId,
  program,
  school,
  classGroup,
  label,
  loadPoster,
  openPoster,
  producePdf,
  onProgress,
}) {
  if (window.__classProfessionalPrintLock) {
    throw Object.assign(new Error('busy'), { posterTitle: '' });
  }
  if (!posterIds?.length) throw Object.assign(new Error('empty'), { posterTitle: '' });

  window.__classProfessionalPrintLock = true;
  window.professionalPdfStatus = 'preparing';
  delete window.professionalPdfBytes;
  delete window.professionalPdfFileName;

  try {
    const pages = [];
    for (let index = 0; index < posterIds.length; index++) {
      const posterId = posterIds[index];
      let poster;
      try {
        poster = await loadPoster(posterId);
      } catch (error) {
        throw Object.assign(new Error('load_failed'), { posterTitle: posterId, cause: error });
      }

      const title = poster.title || poster.code || posterId;
      if (poster.activityId !== activityId) {
        throw Object.assign(new Error('wrong_activity'), { posterTitle: title });
      }
      if (poster.deleted || poster.archived || !poster.submittedAt) {
        throw Object.assign(new Error('not_submitted'), { posterTitle: title });
      }

      onProgress?.(index + 1, posterIds.length, poster);
      await openPoster(poster);

      let captured = false;
      try {
        await producePdf(async () => {
          const bytes = await captureProfessionalPosterBytes({
            program,
            school: poster.schoolDefault || school,
            label,
            download: false,
          });
          pages.push(bytes);
          captured = true;
        });
      } catch (error) {
        if (error?.message === 'overflow' || window.professionalPdfStatus === 'overflow') {
          throw Object.assign(new Error('overflow'), { posterTitle: title, cause: error });
        }
        throw Object.assign(new Error('render_failed'), { posterTitle: title, cause: error });
      }
      if (!captured) {
        throw Object.assign(new Error('render_failed'), { posterTitle: title });
      }
    }

    const fileName = classProfessionalPdfFileName({
      program,
      school,
      classGroup,
      count: pages.length,
    });
    const merged = await mergeProfessionalPdfPages(pages, fileName.replace(/\.pdf$/i, ''));
    window.professionalPdfBytes = merged;
    window.professionalPdfFileName = fileName;
    window.professionalPdfStatus = 'ready';
    downloadProfessionalPdf(merged, fileName);
    return { bytes: merged, fileName, pages: pages.length };
  } catch (error) {
    window.professionalPdfStatus = 'failed';
    throw error;
  } finally {
    window.__classProfessionalPrintLock = false;
  }
}
