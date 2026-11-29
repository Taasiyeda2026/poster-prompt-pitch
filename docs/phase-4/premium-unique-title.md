# כותרת ייחודית של פרימיום · תיעוד מקורות

## מקורות שנבדקו

| מקור | קומיט / נתיב | מה נמצא |
|---|---|---|
| Premium main · עורך ישן | `premium web/posterpremium.html` | אזור `logo-header` עם מסגרת SVG, עיטור טכנולוגי, לוגו בית ספר, לוגו תעשיידע, הגדרות `logoHeader` בטיוטה. בדיקת קבלה `tests/poster-header.browser.py`. |
| PR #78 / #79 | מיזוג ל־main (`9accd31` / לוגו כותרת) | כותרת לוגו דינמית במסלול העורך הקיים; שמירת גאומטריית מסגרת, shrink ללוגו בית ספר, PDF. ברירות מחדל `#f3f6fa` / `#b0c4d8`. |
| PR #77 | `premium web/poster/` · `c7d6504` | העתק SpaceTech עם מיתוג Premium; שאלות ומגבלות הועברו לפרופיל המרכזי. |
| פיילוט מרכזי | `app/programs/premium.json` + `app/editor.html` | `#logo-header` משותף במנוע; ברירות מחדל של Premium הוגדרו ב־`theme` לפי #78. |

## שיוך גפ״ן (מאושר)

| גפ״ן | עונה | סטטוס |
|---:|---|---|
| 960 | `regular` | מאושר |
| 52279 | `school_2027` | מאושר |

## סטטוס יישום

- מסגרת הלוגו (#78) פעילה במנוע המרכזי עם צבעי Premium.
- תוכן #77 בפרופיל `premium.json` + מודולים.
- מסמך לאישור: [`docs/launch/premium-adaptation-for-approval.md`](../launch/premium-adaptation-for-approval.md).
- אין הפעלת ענן עד אישור מרוכז.
