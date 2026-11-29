# דוח מוכנות סופי להפעלה בייצור

תאריך: 2026-11-29  
סטטוס כולל: **מוכן לאישור מרוכז / לא מוכן לביצוע cutover ללא האישור**

אין לבצע מיזוג ל־main הפעיל, מיגרציות בייצור או פריסת Edge לפני אישור מרוכז.

---

## 1. תוכניות (8)

| תוכנית | גפ״ן | מוכנות מנוע | מוכנות תוכן | הערת הפעלה |
|---|---|---|---|---|
| טכנולוגיות החלל | 57651 | כן | כן | מועמד ראשון לפיילוט ענן |
| פרימיום | 960, 52279 | כן | כן* | *אישור #77/#78 + שיוך עונות |
| פורצות דרך | 67861 | hub + legacy | כן ממקור | product-flow במנוע בהמשך |
| רוקחים עולם | 46091 | hub + legacy | כן ממקור | free-form במנוע בהמשך |
| ביומימיקרי יסודי | 6089 | scaffold | חסר מקור | לא להפעיל |
| ביומימיקרי חטיבה | 53828 | scaffold | חסר מקור | לא להפעיל |
| בינה מלאכותית | 9545 | scaffold | חסר מקור | לא להפעיל |
| יישומי AI | 53819 | scaffold | חסר מקור | לא להפעיל |

## 2. מודולים (5)

| מודול | מוכן | הפעלה |
|---|---|---|
| פוסטר | כן | לפי תוכנית |
| חקר | כן | SpaceTech / Premium |
| פרומפט | כן | לפי תוכנית |
| פרזנטציה | כן | לפי תוכנית |
| פיץ׳ | כן | Premium / Portzot / Rokhim (SpaceTech כבוי) |

## 3. אינטגרציה

| רכיב | סטטוס |
|---|---|
| Dashboard bridge | בקוד + Vite + unit tests |
| Supabase central schema | מיגרציות מוצעות בלבד |
| Preflight חי | בוצע (קריאה) — אין `central_poster_private` בייצור |
| אתרי קורסים | גשרים + קישורים; legacy נשמר |
| SW | מנוע v7 · Premium v51 · Portzot v141 |

## 4. בדיקות שבוצעו בסבב זה

- `security_permissions.py` — PASS  
- `smoke_http.py` — PASS  
- `modules_acceptance.py` — PASS  
- `central-poster-bridge.test.mjs` — PASS (3)  
- `pdf_design_regression.py` — PASS (SpaceTech HE/AR + Premium screenshots + PDF)  
  תוצרים: `docs/integration/evidence/phase-4/pdf-design/`

## 5. סדר מיזוג ופריסה (אחרי אישור בלבד)

ראו `docs/launch/cutover-runbook.md`:

1. מיזוג `poster-prompt-pitch`  
2. מיזוג `dashboard_system` bridge + env סטייג׳ינג  
3. מיזוג גשרי קורסים (בלי הסרת legacy)  
4. מיגרציות על סטייג׳ינג → אימות → ייצור  
5. Edge `central-poster-media`  
6. `program_rollout` הדרגתי  
7. Rollback: כיבוי cloud + allowlist; בלי DROP

## 6. חסמים לאישור מרוכז

1. SSO דשבורד מלא בסטייג׳ינג  
2. הכרעת 960/52279 + עונות (960 ללא school_2027 כיום)  
3. אישור תוכן Premium ואישור מקורות לארבע התוכניות החסרות  
4. תרגול rollback בסטייג׳ינג  

## 7. ענפים וקומיטים (הועלו ל־GitHub)

| מאגר | ענף | קומיט ראש |
|---|---|---|
| poster-prompt-pitch | `prototype/central-poster` | `c12fb91` |
| dashboard_system | `prototype/central-poster-bridge` | `120c8baf2` |
| spin-off | `prototype/central-poster-course-bridge` | `4209652` |
| Premium | `prototype/central-poster-course-bridge` | `763c008` |
| portzot-derech | `prototype/central-poster-course-bridge` | `a135d53` |

פתיחת Pull Requests (CLI `gh` לא מחובר במכונה זו — להשתמש בקישורים):

- https://github.com/Taasiyeda2026/poster-prompt-pitch/compare/main...prototype/central-poster?expand=1  
- https://github.com/Taasiyeda2026/dashboard_system/compare/main...prototype/central-poster-bridge?expand=1  
- https://github.com/Taasiyeda2026/spin-off/pull/new/prototype/central-poster-course-bridge  
- https://github.com/Taasiyeda2026/Premium/pull/new/prototype/central-poster-course-bridge  
- https://github.com/Taasiyeda2026/portzot-derech/pull/new/prototype/central-poster-course-bridge  

כותרות מומלצות ל־PR מופיעות ב־`docs/phase-4/FINAL-REPORT.md` וב־gap-analysis.
