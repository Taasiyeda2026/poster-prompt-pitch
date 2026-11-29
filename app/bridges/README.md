# גשרי כניסה מאתרי הקורסים

כל אתר קורס מקבל עמוד כניסה קל־משקל שפותח את המנוע המרכזי לפי slug תוכנית.  
המנוע עצמו **אינו משוכפל** באתר הקורס. המערכות הישנות נשארות זמינות עד אישור cutover.

## נתיבים מתוכננים במנוע

| תוכנית | כניסת פוסטר | מודולים |
|---|---|---|
| spacetech | `/app/spacetech/` | research, prompt, presentation |
| premium | `/app/premium/` | research, prompt, presentation, pitch |
| portzot-derech | `/app/portzot-derech/` | prompt, pitch |
| rokhim-olam | `/app/rokhim-olam/` | presentation, pitch |
| ארבע התוכניות ללא מקור | `/app/<slug>/` | מושבת עד תוכן מאושר |

## עותקי גשר באתרי הקורס

- `spin-off/central-bridge/index.html`
- `Premium/central-bridge/index.html`
- `portzot-derech/central-bridge/index.html`
- כניסת רוקחים עולם: `central-bridge/index.html` בשורש + קישור מ־`index.html` (ללא הסרת קישורים ישנים)

הגדרת `data-central-origin` בעמוד הגשר מצביעה לכתובת המנוע (Pages או דומיין ייעודי). ברירת מחדל לפיילוט מקומי: `http://127.0.0.1:8050`.
