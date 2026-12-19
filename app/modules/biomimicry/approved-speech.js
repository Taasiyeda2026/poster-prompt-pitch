import { element } from '../contract.js';
import { action, check, mountProject, section } from './workspace.js';
import {
  applyPartText,
  buildAssignmentMap,
  formatDuration,
  normalizeParticipants,
  resolveSegments,
  resolveSpeakerPlan,
  speakerParts,
  speechInputs,
  speechParts,
  speechSegments,
  totalSpeakingSeconds,
} from './speech-source.js';

// Short bilingual adaptations of the six rules in the approved elementary specification.
const PRACTICE = [
  ['voice', 'ק · קול', 'الصوت', 'דברו בקול ברור ובקצב נוח, בלי ללחוש או לקרוא מהדף.', 'تحدّثوا بوضوح وبوتيرة مريحة، دون همس أو قراءة من الورقة.'],
  ['movement', 'ת · תנועה', 'الحركة', 'עמדו ביציבות ונועו מעט ובשליטה, כשהתנועה מסייעת להסבר.', 'قفوا بثبات وتحركوا باعتدال وبشكل مدروس.'],
  ['hands', 'י · ידיים', 'اليدان', 'השתמשו בידיים להמחשת הרעיון ולהדגשת נקודות חשובות.', 'استخدموا حركات اليدين لتوضيح الفكرة وإبراز النقاط المهمة.'],
  ['eyes', 'מ · מבט', 'النظر', 'הסתכלו על הקהל ושמרו על קשר עין.', 'انظروا إلى الجمهور وحافظوا على التواصل البصري.'],
  ['confidence', 'ב · ביטחון', 'الثقة', 'תרגלו יחד, נשמו ברוגע ועמדו ביציבות.', 'تدرّبوا معًا، وتنفسوا بهدوء وقفوا بثبات.'],
  ['energy', 'ה · התלהבות', 'الحماس', 'דברו באנרגיה והראו עניין ברעיון.', 'تحدّثوا بحيوية وأظهروا اهتمامكم بالفكرة.'],
];

const TABS = [
  { id: 'edit', he: 'עריכת הנאום', ar: 'تحرير الخطاب' },
  { id: 'roles', he: 'חלוקת תפקידים', ar: 'توزيع الأدوار' },
  { id: 'practice', he: 'תרגול ההצגה', ar: 'التدرّب على العرض' },
];

export function mountApprovedSpeech(root, ctx) {
  const { content, language, projectBinding } = ctx;
  const { poster } = projectBinding;
  const cleanNames = normalizeParticipants(poster.state?.participants);

  let activeTab = 'edit';
  let pendingRedistributeConfirm = false;
  const openParts = new Map(content.parts.map(part => [part.id, true]));

  const draw = (body, { state, sources, t, readOnly, changed, finish }) => {
    const inputs = speechInputs(poster, sources.research.state ?? {}, sources.product.state ?? {}, language);
    const baseSegments = speechSegments(content, inputs, language);
    const approved = state.approvedSpeech ??= {};
    const edited = approved.edits ??= {};
    const practice = approved.practice ??= {};
    const source = {
      research: sources.research.revision,
      product: sources.product.revision,
      poster: poster.revision ?? 0,
    };
    const fresh = !approved.sourceRevisions ||
      Object.keys(source).every(key => source[key] === approved.sourceRevisions[key]);

    const workspace = element('div', { className: 'bio-pitch-workspace' });
    const status = element('p', { className: 'bio-pitch-status', role: 'status', ariaLive: 'polite' });

    const intro = element('header', { className: 'bio-pitch-intro' }, [
      element('h1', { textContent: t('מפגש 10 · פיץ׳ ופרזנטציה', 'اللقاء ١٠ · العرض التقديمي') }),
      element('p', {
        textContent: t(
          'ערכו את הנאום בארבעה מקטעים, חלקו תפקידים בין חברי הקבוצה ותרגלו הצגה משותפת.',
          'حرّروا الخطاب في أربعة مقاطع، وزّعوا الأدوار بين أعضاء المجموعة وتدرّبوا على العرض الجماعي.'
        ),
      }),
    ]);
    workspace.append(intro);

    if (!fresh) {
      workspace.append(element('p', {
        className: 'bio-review',
        textContent: t(
          'תשובות המקור השתנו. בדקו את הנאום. העריכות שלכם נשמרו.',
          'تغيّرت إجابات المصدر. راجعوا الخطاب. حُفظت تعديلاتكم.'
        ),
      }));
    }

    const tabBar = element('div', {
      className: 'bio-pitch-tabs',
      role: 'tablist',
      ariaLabel: t('שלבי הכנת הפרזנטציה', 'مراحل إعداد العرض التقديمي'),
    });
    const panelHost = element('div', { className: 'bio-pitch-panels' });

    const tabButtons = new Map();
    for (const tab of TABS) {
      const btn = element('button', {
        type: 'button',
        role: 'tab',
        id: `bio-pitch-tab-${tab.id}`,
        className: 'bio-pitch-tab',
        textContent: t(tab.he, tab.ar),
      });
      btn.setAttribute('aria-controls', `bio-pitch-panel-${tab.id}`);
      btn.addEventListener('click', () => {
        activeTab = tab.id;
        pendingRedistributeConfirm = false;
        renderActiveTab();
      });
      tabButtons.set(tab.id, btn);
      tabBar.append(btn);
    }

    function commitManualAssignment(nextBySegment) {
      approved.assignment = {
        mode: 'manual',
        bySegment: nextBySegment,
        participants: [...cleanNames],
      };
      approved.sourceRevisions ??= source;
      changed();
    }

    function applyAutoRedistribution(announce = true) {
      const resolved = resolveSegments(baseSegments, edited, language);
      const count = Math.max(1, cleanNames.length);
      const displayNames = Array.from({ length: count }, (_, i) => cleanNames[i] || t(`תלמיד ${i + 1}`, `طالب ${i + 1}`));
      const balanced = speakerParts(resolved, displayNames);
      approved.assignment = {
        mode: 'auto',
        bySegment: buildAssignmentMap(balanced),
        participants: [...cleanNames],
      };
      pendingRedistributeConfirm = false;
      approved.sourceRevisions ??= source;
      changed();
      renderActiveTab();
      if (announce) {
        status.textContent = t('הנאום חולק מחדש בצורה מאוזנת.', 'تمت إعادة توزيع الخطاب بشكل متوازن.');
      }
    }

    function renderEditPanel() {
      const parts = speechParts(content, baseSegments, edited, language);
      const resolvedAll = parts.flatMap(part => part.segments);
      const totalBadge = element('span', {
        className: 'bio-pitch-pill',
        textContent: t('זמן דיבור משוער כולל: ', 'الوقت التقديري الكلي: ') +
          formatDuration(totalSpeakingSeconds(resolvedAll), language),
      });

      const allOpen = parts.every(part => openParts.get(part.id) !== false);
      const toggleAllBtn = element('button', {
        type: 'button',
        className: 'shell-btn bio-pitch-secondary',
        textContent: allOpen
          ? t('סגירת כל המקטעים', 'طيّ جميع المقاطع')
          : t('פתיחת כל המקטעים', 'فتح جميع المقاطع'),
      });
      toggleAllBtn.addEventListener('click', () => {
        const nextOpen = !parts.every(part => openParts.get(part.id) !== false);
        parts.forEach(part => openParts.set(part.id, nextOpen));
        renderActiveTab();
      });

      const toolbar = element('div', { className: 'bio-pitch-subbar' }, [totalBadge, toggleAllBtn]);
      const partCards = parts.map(part => {
        const partDuration = element('span', {
          className: 'bio-part-meta',
          textContent: formatDuration(totalSpeakingSeconds(part.segments), language),
        });
        const summary = element('summary', { className: 'bio-speech-part-summary' }, [
          element('span', { className: 'bio-part-num', textContent: String(part.number) }),
          element('span', { className: 'bio-part-title', textContent: part.title }),
          partDuration,
        ]);
        const details = element('details', {
          className: 'module-section bio-speech-part',
          open: openParts.get(part.id) !== false,
        }, [summary]);
        details.dataset.partId = part.id;
        details.addEventListener('toggle', () => {
          openParts.set(part.id, details.open);
        });

        const lineCount = Math.max(part.segments.length, part.text.split('\n').length);
        const area = element('textarea', {
          className: 'bio-speech-editor',
          rows: Math.min(10, Math.max(3, lineCount + 1)),
          value: part.text,
          readOnly,
          dir: 'auto',
          ariaLabel: `${part.number}. ${part.title}`,
        });
        area.dataset.partId = part.id;
        area.addEventListener('input', () => {
          applyPartText(part.segments, area.value, edited, language);
          approved.sourceRevisions ??= source;
          const updatedPart = resolveSegments(
            baseSegments.filter(seg => seg.part === part.id),
            edited,
            language,
          );
          partDuration.textContent = formatDuration(totalSpeakingSeconds(updatedPart), language);
          const updatedAll = resolveSegments(baseSegments, edited, language);
          totalBadge.textContent = t('זמן דיבור משוער כולל: ', 'الوقت التقديري الكلي: ') +
            formatDuration(totalSpeakingSeconds(updatedAll), language);
          changed();
        });

        const hint = element('p', {
          className: 'bio-speech-hint',
          textContent: t(
            'כל שורה היא משפט בנאום — אפשר לערוך את הטקסט ברצף.',
            'كل سطر يمثّل جملة في الخطاب — يمكن تعديل النص بشكل متواصل.'
          ),
        });
        details.append(element('div', { className: 'bio-speech-part-body' }, [area, hint]));
        return details;
      });

      const panel = element('section', {
        id: 'bio-pitch-panel-edit',
        role: 'tabpanel',
        className: 'bio-pitch-panel',
      }, [toolbar, ...partCards]);
      panel.setAttribute('aria-labelledby', 'bio-pitch-tab-edit');
      return panel;
    }

    function renderRolesPanel() {
      const resolved = resolveSegments(baseSegments, edited, language);
      const plan = resolveSpeakerPlan(resolved, cleanNames, approved.assignment, language);

      const children = [];

      const summaryInfo = element('div', { className: 'bio-roles-meta' }, [
        element('span', {
          className: 'bio-pitch-pill',
          textContent: language === 'ar'
            ? `${plan.count} ${plan.count === 1 ? 'مقدّم' : 'مقدّمين'} · ${formatDuration(plan.totalSeconds, language)}`
            : `${plan.count} ${plan.count === 1 ? 'תלמיד' : 'תלמידים'} · ${formatDuration(plan.totalSeconds, language)}`,
        }),
        element('span', {
          className: 'bio-pitch-mode-badge' + (plan.isManual ? ' is-manual' : ''),
          textContent: plan.isManual
            ? t('חלוקה ידנית', 'توزيع يدوي')
            : t('חלוקה אוטומטית מאוזנת', 'توزيع تلقائي متوازن'),
        }),
      ]);

      const toolbar = element('div', { className: 'bio-pitch-subbar bio-roles-toolbar' }, [summaryInfo]);
      if (!readOnly && plan.count > 1) {
        const redistributeBtn = element('button', {
          type: 'button',
          className: 'shell-btn bio-pitch-secondary',
          textContent: t('חלוקה מחדש', 'إعادة التوزيع'),
        });
        redistributeBtn.addEventListener('click', () => {
          if (plan.isManual) {
            pendingRedistributeConfirm = true;
            renderActiveTab();
          } else {
            applyAutoRedistribution(true);
          }
        });
        toolbar.append(redistributeBtn);
      }
      children.push(toolbar);

      if (plan.compositionChanged && !readOnly) {
        const notice = element('div', { className: 'bio-review bio-composition-notice', role: 'alert' }, [
          element('p', {
            textContent: t(
              'הרכב הקבוצה השתנה. החלוקה הידנית שלכם נשמרה ולא נדרסה. רוצים לבצע חלוקה אוטומטית מחדש?',
              'تغيّر تكوين المجموعة. تم الحفاظ على التوزيع اليدوي دون استبداله. هل تريدون إعادة التوزيع تلقائيًا؟'
            ),
          }),
          element('div', { className: 'bio-notice-actions' }, [
            (() => {
              const btn = element('button', {
                type: 'button',
                className: 'shell-btn',
                textContent: t('חלוקה מחדש', 'إعادة التوزيع'),
              });
              btn.addEventListener('click', () => applyAutoRedistribution(true));
              return btn;
            })(),
            (() => {
              const keepBtn = element('button', {
                type: 'button',
                className: 'shell-btn bio-pitch-secondary',
                textContent: t('שמירת החלוקה הידנית', 'الإبقاء على التوزيع اليدوي'),
              });
              keepBtn.addEventListener('click', () => {
                commitManualAssignment({ ...plan.bySegment });
                renderActiveTab();
                status.textContent = t('החלוקה הידנית נשמרה עבור הרכב הקבוצה הנוכחי.', 'تم حفظ التوزيع اليدوي لتكوين المجموعة الحالي.');
              });
              return keepBtn;
            })(),
          ]),
        ]);
        children.push(notice);
      }

      if (pendingRedistributeConfirm && !readOnly) {
        const confirmBar = element('div', { className: 'bio-review bio-confirm-bar', role: 'alert' }, [
          element('p', {
            textContent: t(
              'החלוקה הידנית תוחלף בחלוקה אוטומטית מאוזנת. להמשיך?',
              'سيتم استبدال التوزيع اليدوي بتوزيع تلقائي متوازن. هل تريدون المتابعة؟'
            ),
          }),
          element('div', { className: 'bio-notice-actions' }, [
            (() => {
              const okBtn = element('button', {
                type: 'button',
                className: 'shell-btn',
                textContent: t('אישור חלוקה מחדש', 'تأكيد إعادة التوزيع'),
              });
              okBtn.addEventListener('click', () => applyAutoRedistribution(true));
              return okBtn;
            })(),
            (() => {
              const cancelBtn = element('button', {
                type: 'button',
                className: 'shell-btn bio-pitch-secondary',
                textContent: t('ביטול', 'إلغاء'),
              });
              cancelBtn.addEventListener('click', () => {
                pendingRedistributeConfirm = false;
                renderActiveTab();
              });
              return cancelBtn;
            })(),
          ]),
        ]);
        children.push(confirmBar);
      }

      const grid = element('div', { className: 'bio-speaker-grid' });
      grid.dataset.speakerCount = String(plan.count);

      for (const speaker of plan.speakers) {
        const card = element('article', { className: 'module-section bio-speaker-card' });
        card.dataset.speakerIndex = String(speaker.index);

        const header = element('header', { className: 'bio-speaker-card-head' }, [
          element('div', { className: 'bio-speaker-identity' }, [
            element('span', {
              className: 'bio-speaker-order',
              textContent: String(speaker.index + 1),
              ariaLabel: t(`מספר בסדר ההצגה: ${speaker.index + 1}`, `الترتيب في العرض: ${speaker.index + 1}`),
            }),
            element('h2', { className: 'bio-speaker-name', textContent: speaker.name }),
          ]),
          element('div', { className: 'bio-speaker-stats' }, [
            element('span', {
              className: 'bio-speaker-time',
              textContent: formatDuration(speaker.seconds, language),
            }),
            element('span', {
              className: 'bio-speaker-lines-count',
              textContent: language === 'ar'
                ? `${speaker.lines.length} جمل`
                : `${speaker.lines.length} משפטים`,
            }),
          ]),
        ]);
        card.append(header);

        if (!speaker.lines.length) {
          card.append(element('p', {
            className: 'bio-speaker-empty',
            textContent: t(
              'טרם שויכו משפטים לתלמיד זה. אפשר להעביר משפטים מתלמיד אחר או ללחוץ על "חלוקה מחדש".',
              'لم تُسنَد جمل لهذا الطالب بعد. يمكن نقل جمل من طالب آخر أو الضغط على "إعادة التوزيع".'
            ),
          }));
        } else {
          const list = element('ol', { className: 'bio-speaker-lines' });
          for (const line of speaker.lines) {
            const item = element('li', { className: 'bio-speaker-line' });
            item.dataset.segmentId = line.id;
            item.append(element('p', { className: 'bio-speaker-line-text', textContent: line.text, dir: 'auto' }));
            if (plan.count > 1 && !readOnly) {
              const select = element('select', {
                className: 'bio-sentence-assign',
                ariaLabel: t(`שיוך משפט לדובר: ${line.text}`, `إسناد الجملة إلى مقدّم: ${line.text}`),
              });
              for (const optionSpeaker of plan.speakers) {
                const option = element('option', {
                  value: String(optionSpeaker.index),
                  textContent: `${optionSpeaker.index + 1}. ${optionSpeaker.name}`,
                });
                if (optionSpeaker.index === speaker.index) option.selected = true;
                select.append(option);
              }
              select.addEventListener('change', () => {
                const targetIndex = Number(select.value);
                if (!Number.isInteger(targetIndex) || targetIndex === speaker.index) return;
                const nextBySegment = { ...plan.bySegment, [line.id]: targetIndex };
                commitManualAssignment(nextBySegment);
                renderActiveTab();
                status.textContent = t('חלוקת התפקידים עודכנה.', 'تم تحديث توزيع الأدوار.');
              });
              item.append(select);
            }
            list.append(item);
          }
          card.append(list);
        }
        grid.append(card);
      }

      children.push(grid);
      const panel = element('section', {
        id: 'bio-pitch-panel-roles',
        role: 'tabpanel',
        className: 'bio-pitch-panel',
      }, children);
      panel.setAttribute('aria-labelledby', 'bio-pitch-tab-roles');
      return panel;
    }

    function renderPracticePanel() {
      const resolved = resolveSegments(baseSegments, edited, language);
      const plan = resolveSpeakerPlan(resolved, cleanNames, approved.assignment, language);

      const summaryChips = plan.speakers.map(speaker => {
        const chip = element('span', { className: 'bio-practice-chip' }, [
          element('span', { className: 'bio-speaker-order', textContent: String(speaker.index + 1) }),
          element('strong', { textContent: speaker.name }),
          element('span', { textContent: formatDuration(speaker.seconds, language) }),
        ]);
        chip.dataset.speakerIndex = String(speaker.index);
        return chip;
      });

      const overview = element('section', { className: 'module-section bio-practice-overview' }, [
        element('div', { className: 'bio-practice-totals' }, [
          element('div', { className: 'bio-practice-total-item' }, [
            element('span', { className: 'bio-practice-total-label', textContent: t('זמן ההצגה הכולל', 'الوقت الكلي للعرض') }),
            element('strong', { className: 'bio-practice-total-value', textContent: formatDuration(plan.totalSeconds, language) }),
          ]),
          element('div', { className: 'bio-practice-total-item' }, [
            element('span', { className: 'bio-practice-total-label', textContent: t('מספר מציגים', 'عدد المقدّمين') }),
            element('strong', { className: 'bio-practice-total-value', textContent: String(plan.count) }),
          ]),
        ]),
        element('div', { className: 'bio-practice-chips' }, summaryChips),
      ]);

      const scriptSection = element('section', { className: 'bio-practice-script' }, [
        element('h2', { textContent: t('הנאום המלא לפי סדר הדוברים', 'الخطاب الكامل حسب ترتيب المقدّمين') }),
        ...plan.turns.map(turn => {
          const block = element('article', { className: 'bio-practice-turn' });
          block.dataset.speakerIndex = String(turn.speakerIndex);
          block.append(
            element('header', { className: 'bio-practice-turn-head' }, [
              element('div', { className: 'bio-speaker-identity' }, [
                element('span', { className: 'bio-speaker-order', textContent: String(turn.speakerIndex + 1) }),
                element('strong', { className: 'bio-practice-speaker-name', textContent: turn.name }),
              ]),
              element('span', { className: 'bio-speaker-time', textContent: formatDuration(turn.seconds, language) }),
            ]),
            element('div', { className: 'bio-practice-turn-body' },
              turn.lines.map(line => element('p', { textContent: line.text, dir: 'auto' }))),
          );
          return block;
        }),
      ]);

      const panel = element('section', {
        id: 'bio-pitch-panel-practice',
        role: 'tabpanel',
        className: 'bio-pitch-panel',
      }, [overview, scriptSection]);
      panel.setAttribute('aria-labelledby', 'bio-pitch-tab-practice');
      return panel;
    }

    function renderActiveTab() {
      for (const [id, btn] of tabButtons.entries()) {
        const selected = id === activeTab;
        btn.setAttribute('aria-selected', String(selected));
        btn.classList.toggle('is-active', selected);
      }
      if (activeTab === 'edit') panelHost.replaceChildren(renderEditPanel());
      else if (activeTab === 'roles') panelHost.replaceChildren(renderRolesPanel());
      else panelHost.replaceChildren(renderPracticePanel());
    }

    renderActiveTab();
    const ktimba = element('details', { className: 'module-section' }, [
      element('summary', { textContent: 'ק.ת.י.מ.ב.ה · ' + t('תרגול ההצגה', 'التدرّب على العرض') }),
      element('p', { textContent: t('הציגו פעם אחת ברצף. בקשו מהקהל משוב על כל מיומנות ובחרו מה לתרגל שוב.',
        'قدّموا العرض مرة واحدة دون توقّف. اطلبوا ملاحظات حول كل مهارة واختاروا ما ستتدرّبون عليه مجددًا.') }),
      ...PRACTICE.map(([key, title, titleAr, instruction, instructionAr]) => section(t(title, titleAr), [
        element('p', { textContent: t(instruction, instructionAr) }),
        check(t('תרגלנו', 'تدرّبنا'), practice[key], value => {
          practice[key] = value;
          changed();
        }, readOnly),
      ])),
    ]);
    const openActivity = action(t('ק.ת.י.מ.ב.ה · פתיחת הפעילות המלאה', 'ص.ح.ي.ن.ث.ح · فتح النشاط الكامل'), () => {
      const page = language === 'ar' ? 'presentation-ar.html' : 'presentation.html';
      window.open(new URL('../../biomimicry-elementary/pitch/' + page, import.meta.url), '_blank');
    });
    workspace.append(tabBar, panelHost);
    if (projectBinding.fromStaff) workspace.append(openActivity);
    workspace.append(ktimba, status);

    if (!readOnly) {
      workspace.append(element('div', { className: 'bio-pitch-footer' }, [
        action(t('שמירה וסיום', 'حفظ وإنهاء'), async () => {
          approved.sourceRevisions = source;
          approved.reviewed = true;
          if (await finish()) status.textContent = t('הנאום נשמר.', 'حُفظ الخطاب.');
        }),
      ]));
    }

    body.append(workspace);
  };

  draw.describe = draft => Object.entries(draft.approvedSpeech?.edits ?? {})
    .filter(([, variants]) => variants[language])
    .map(([id, variants]) => [id, variants[language]]);

  return mountProject(root, ctx, 'pitch', ['research', 'product'], draw);
}
