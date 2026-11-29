# דוח סופי מרוכז · מערכת הפוסטרים המרכזית

תאריך: 2026-11-29  
ענף מנוע: `prototype/central-poster` (בסיס מאומת `bb5bf3b`)  
ענף דשבורד: `prototype/central-poster-bridge` (בסיס מאומת `a4c0f6f0`)

שלבים 1–3 לא בוצעו מחדש. שלב 4 והשלמות בוצעו בפיתוח בפועל. **לא בוצעו מיגרציות/מיזוג/פריסה בייצור.**

---

## 1. סטטוס שמונה התוכניות

| תוכנית | גפ״ן | תצורה | פוסטר במנוע | מודולים | הערות |
|---|---|---|---|---|---|
| טכנולוגיות החלל | 57651 | `spacetech.json` | כן (פריסה מאושרת) | חקר, פרומפט, פרזנטציה | פיץ׳ מושבת כבמקור |
| פרימיום | 960, 52279 | `premium.json` | כן (פריסה מאושרת) | חקר, פרומפט, פרזנטציה, פיץ׳ | כותרת ייחודית מתועדת בנפרד; 960 ללא school_2027 בייצור |
| פורצות דרך | 67861 | `portzot-derech.json` | תוכן מקורי + hub (product-flow) | פרומפט, פיץ׳ | עורך ישן נשמר; אין school_2027 בייצור |
| רוקחים עולם | 46091 | `rokhim-olam.json` | תוכן DEFS + hub (free-form) | פרזנטציה, פיץ׳ | נתיבי שורש ישנים נשמרים |
| ביומימיקרי יסודי | 6089 | scaffold | מושבת | — | ממתין למקור תוכן |
| ביומימיקרי חטיבה | 53828 | scaffold | מושבת | — | ממתין למקור תוכן |
| בינה מלאכותית | 9545 | scaffold | מושבת | — | ממתין למקור תוכן |
| יישומי AI | 53819 | scaffold | מושבת | — | ממתין למקור תוכן |

אימות גפ״ן מול `public.activities` (קריאה בלבד) — ראו `docs/integration/evidence/phase-4/production-readonly-preflight.md`.

---

## 2. סטטוס חמשת המודולים

| מודול | מצב ברגיסטרי | חוזה | הערות |
|---|---|---|---|
| פוסטר | available | עורך קיים | גאומטריה מאושרת לחלל/פרימיום לא שונתה |
| חקר | available | validate/mount/serialize/restore/renderPrint | תוכן SpaceTech he+ar ממקור; Premium עם `approvalNeeded` |
| פרומפט | available | כן | יצירת טקסט מקומי בלבד; ללא שליחת שמות/קודים לספק חיצוני |
| פרזנטציה | available | כן | מבוסס מקורות תוכנית |
| פיץ׳ | available | כן | מופעל לפי תוכנית (Premium/Portzot/Rokhim) |

הפעלה/השבתה: דגלי `modules` בפרופיל התוכנית + `program_rollout` במיגרציה מוצעת.

---

## 3. תשתית ודשבורד

- `central_poster_private` **אינה** קיימת בייצור; SpaceTech חי על `poster_private`.  
- מיגרציות מוצעות במאגר בלבד, כולל הרחבת מפת תוכניות `20261129120000`.  
- גשר דשבורד קיים בענף `prototype/central-poster-bridge` (`central-poster-bridge.js/html`).  
- בדיקת מסך התחברות מלא של הדשבורד מול סטאק אמיתי עדיין נדרשת בסטייג׳ינג (תועד כחסם בשלב 3).

---

## 4. חיבור אתרי קורסים

גשרי כניסה (ללא שכפול מנוע):

- `spin-off/central-bridge/`
- `Premium/central-bridge/`
- `portzot-derech/central-bridge/`
- `poster-prompt-pitch/central-bridge/`

מערכות ישנות נשארות פעילות.

---

## 5. שימור עיצוב מאושר

- לא שונו גובה/רוחב/מרווחים/תמונות/גופנים/מיתוג של SpaceTech ו-Premium המאושרים.  
- כותרת Premium הייחודית: `docs/phase-4/premium-unique-title.md`.

---

## 6. תוצאות בדיקות

| בדיקה | תוצאה |
|---|---|
| Preflight SQL קריאה בלבד | בוצע — ראו evidence/phase-4 |
| smoke_http (ניתוב, 8 תוכניות, SW v7, JSON) | להריץ `python app/tests/smoke_http.py` |
| modules_acceptance (Playwright) | `python app/tests/modules_acceptance.py` |
| רגרסיית PDF/ויזואלית שלבים 1–3 | נשמרה ב־evidence/phase-1..3; לא שונתה פריסה מאושרת |

צילומי מסך ו־PDF לדוגמה מהפיילוט הקודם נמצאים תחת `docs/integration/evidence/`.

---

## 7. ליקויים שתוקנו במהלך ההשלמה

- שחזור `contract.js` לאחר דריסה חלקית.  
- התאמת חקר לפורמט `locales.*.stages`.  
- ניתוב free-form/product-flow ל־hub במקום עורך fixed-canvas.  
- עדכון SW ל־v7 עם קבצי מעטפת מודולים.  
- תיקון בדיקות מודולים להתאמה לדגלי מודולים בפועל.

---

## 8. פערים שלא הושלמו (חסמים)

1. אין מאגרי מקור מאומתים לארבע תוכניות (6089, 53828, 9545, 53819) — אין המצאת שאלות.  
2. Renderer חופשי לרוקחים וזרימת מוצר מלאה לפורצות דרך — תשתית תוכן + hub; עורך ישן נשמר.  
3. SSO מול מסך דשבורד מלא בסטייג׳ינג.  
4. שיוך עסקי סופי 960 מול 52279; 960 ללא `school_2027`.  
5. 67861 ללא `school_2027`.  
6. כותרת Premium #78 לא מוזגה למנוע המרכזי (מתועדת).  
7. מיגרציות/Edge/פריסה בייצור — ממתינות לאישור מרוכז.

---

## 9. החלטות פדגוגיות שעדיין דורשות אישור

- אישור תוכן Premium שמקורו ב־#77 (`approvalNeeded`).  
- כותרת לוגו ייחודית Premium (#78) מול כותרת משותפת.  
- תוכן/תרגום לארבע התוכניות החסרות.  
- האם Marvell הוא וריאציה של Premium או פרופיל נפרד.  
- מדיניות עונות לכל גפ״ן (regular מול school_2027).

---

## 10. מוכנות להפעלה

| רכיב | מוכן לפיתוח/סטייג׳ינג | מוכן לייצור |
|---|---|---|
| מנוע + 2 פרופילי פוסטר מאושרים | כן | לאחר אישור + SSO |
| 4 מודולים + תוכן ממקור | כן | לפי תוכנית |
| 4 סקאפולדים | תשתית בלבד | לא |
| גשרי קורס | כן (דגל) | לאחר cutover |
| מיגרציות מרכזיות | מוכנות בקוד | **לא הוחלו** |
| Rollback | מתועד | לתרגל בסטייג׳ינג |

סדר מיזוג/פריסה/חזרה: `docs/launch/cutover-runbook.md`.

---

## 11. Pull Requests / קומיטים

ענפים הועלו ל־GitHub. יצירת PR דרך `gh` נחסמה מחוסר התחברות CLI מקומית; קישורי פתיחה:

| מאגר | ענף | קומיט | פתיחת PR |
|---|---|---|---|
| poster-prompt-pitch | `prototype/central-poster` | `6f9f90a` | https://github.com/Taasiyeda2026/poster-prompt-pitch/compare/main...prototype/central-poster |
| dashboard_system | `prototype/central-poster-bridge` | `640d70a52` | https://github.com/Taasiyeda2026/dashboard_system/compare/main...prototype/central-poster-bridge |
| spin-off | `prototype/central-poster-course-bridge` | `fa86aee` | https://github.com/Taasiyeda2026/spin-off/pull/new/prototype/central-poster-course-bridge |
| Premium | `prototype/central-poster-course-bridge` | `cc20db6` | https://github.com/Taasiyeda2026/Premium/pull/new/prototype/central-poster-course-bridge |
| portzot-derech | `prototype/central-poster-course-bridge` | `01c0c02` | https://github.com/Taasiyeda2026/portzot-derech/pull/new/prototype/central-poster-course-bridge |

בסיס מאומת קודם: poster `bb5bf3b`, dashboard `a4c0f6f0`.
