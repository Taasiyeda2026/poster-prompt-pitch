# שלב 2 · תשתית ענן מבודדת

## בסיס עיצוב מאושר

קומיט `f484a2058bd1e0e19995bb54a02ef9b1fa2e9b21` הוא נקודת הייחוס לתיקון הריווח שאושר. המנוע, שני קובצי התצורה, השאלות, מגבלות התווים, הרקעים והפריסה נשארו באותו תוכן בקומיט של שלב 2. רגרסיית Chromium הפיקה 20 קובצי A4 ובדקה את העורך ואת גבול ה־SW. שני תוצרי ההדפסה המרכזיים זהים בבייטים לתמונות שהופקו לפני שלב 2:

| תוצר בדיקת קבלה | SHA-256 של PNG |
|---|---|
| חלל | `2932a8c14b581e9ed900edf7096c742f00d4f0b0df285224a52d9d9ade93f3cd` |
| פרימיום | `d8577039300946b6ea4bbb5c28fce94d2a0c7c5add216998c98dfa24c95196f4` |

השוואת hashes תלוית גרסת Chromium והגופנים. השוואת המבנה ותיבות הפוסטר בקוד אינה תלויה ב־Chromium. הגופנים נטענים מקומית.

## רכיבים שנוספו

- `app/core/cloud` מספק מסכי קוד מדריך ותלמיד, ניהול פעילות עם קבוצות־פוסטר, קודים, צוות, עריכה, מדיה ולוגו, autosave, הגשה, ארכיון, החלפת קוד וחזרה מגרסת מחיקה. קונפליקט גרסה משאיר את הטיוטה המקומית זמינה לעיון ומאפשר לפתוח גרסת ענן. מבוסס על זרימות SpaceTech.
- `supabase/migrations/20261128190000_central_posters.sql` מוסיפה סכמה פרטית, מיפוי תוכניות, RPCs ו־bucket. מיפוי הפיילוט הוא לעונת `school_2027`: ‏57651 לחלל, 960 ו־52279 לפרימיום. בקשת RPC נבחנת לפי הקשר פעילות ותוכנית. כרטיס יצירה ותאריך תפוגה קשורים לתוכנית, ובכל גישה נבדקת זהות הפוסטר והפעילות החיה. סמכות של `manage_all_posters` נשארת בהיקף SpaceTech; חשבון admin של הדשבורד יכול לנהל את שתי התוכניות. המיגרציה אינה משנה תפקידים או שורות משתמשים בדשבורד.
- תלמידים משתמשים בקוד בן שש ספרות וב־session תחום לפוסטר ללא חשבון. מדריך מקבל קוד בן ארבע ספרות לפי הזהות בדשבורד. קוד מדריך יכול להציע רק פעילויות שבהן הוא משויך בתוכנית שבבקשה. ניהול קבוצות בשלב זה הוא במסגרת הפוסטר, עם משתתפים ורישום פעילות. אין מקור רישום קבוצות נפרד.
- `central-poster-media` בודק הרשאה דרך RPC בכל העברה. לוגו בית ספר נשמר בתחום תוכנית ובית ספר. אימות חתימת קובץ, גודל ו־SHA מבוצע לפני כתיבה. הנתיב הפרטי ותוכן הקובץ אינם נכנסים למטמון ה־SW. גישה ישירה של תפקידי דפדפן ל־bucket חסומה. לסטייג׳ינג יש להגדיר `POSTER_ALLOWED_ORIGINS` במפורש. ה־Edge מאפשר קריאות עם session תלמיד דרך RPC ולכן הגדרת gateway היא `verify_jwt=false`.
- `v5` של ה־Service Worker שומר את תחום `/app/` ואת רשימת הקבצים הסטטיים הקיימת. זרימת הענן ותגובה עם session נשארות מחוץ לרשימה.

## חיבור הדשבורד לסביבת בדיקות

1. להוסיף בדשבורד סטייג׳ינג דף `central-poster-bridge.html` על בסיס `spin-off-bridge.html`, עם `Cache-Control: no-store` ו־`Referrer-Policy: no-referrer`. לטעון את [מתאם ה־handoff המוצע](dashboard-bridge.mjs) עם `supabase` ו־`verifiedSession` הקיימים. להעביר origin מדויק ורשימת נתיבים קבועה. בפיילוט המדגם `/app/spacetech/` ו־`/app/premium/`. לעדכן את הרשימה אם האירוח תחת base path אחר.
2. כאשר האימות מחזיר `login_required`, להשתמש במנגנון המשך ההתחברות הקיים של הדשבורד. יש לשמר רק origin, state ונתיב מתוך ה־allowlist, להגביל תוקף, ולצרוך את הבקשה לאחר הכניסה. יש לבדוק שוב משתמש ו־opener לפני handoff. המתאם המוצע מחזיר סטטוס לקורא; מימוש מסך ההמשך עדיין דורש אינטגרציה בדשבורד סטייג׳ינג.
3. לקבוע עבור מרכז הפוסטרים origin מהימן. באירוח באותו origin המתאם בודק גם את נתיב ה־opener, אבל נתיבים לבדם אינם בידוד אבטחה בין אתרים באותו origin. לקבוע מדיניות חלונות ו־COOP עם צוות הדשבורד. הלקוח מאמת origin, מקור חלון ו־nonce. ה־handoff מעביר access token בזיכרון בלבד. המרה לאסימון פוסטר ייעודי היא אפשרות לשלב אבטחה נוסף לפני אישור ייצור.
4. לספק [תצורת runtime לדוגמה](cloud-runtime.example.json) כתגובה סטטית ב־`/app/cloud-runtime.json` בסטייג׳ינג. התגובה מיועדת לכתובות סטייג׳ינג ולמפתח publishable בלבד. יש לפתוח במפורש `/app/<program>/?mode=cloud`. ברירת המחדל היא עורך האב־טיפוס המקומי. אם אין תצורת ענן, הנתיב מציג שגיאה במקום לבחור endpoint ברירת מחדל.

## הרצה וראיות

Run SQL only against a **disposable** PostgreSQL 17 container, using a fresh database. From the repository root:

```sh
docker run --rm -d --name central-poster-phase2 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
docker exec central-poster-phase2 pg_isready -U postgres
docker exec -i central-poster-phase2 psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/dashboard_fixture.sql
docker exec -i central-poster-phase2 psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261128190000_central_posters.sql
docker exec -i central-poster-phase2 psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/central_contract.sql
node --experimental-strip-types --test supabase/tests/media.test.mjs
```

Start `python3 app/serve.py --port 8055` before running the browser suites. Use a Python environment with Playwright, Pillow and PyMuPDF.

```sh
python app/tests/cloud_acceptance.py --container central-poster-phase2
python app/tests/acceptance.py --base http://127.0.0.1:8055 --output /tmp/central-poster-regression
docker stop central-poster-phase2
```

SQL נבדק עם טבלאות וגישה סינתטיות וללא מחברים חיים. בדיקת הדפדפן מפעילה popup סינתטי, משתמשת במתאם HTTP מקומי שמפעיל RPC אמיתי על PostgreSQL, ומשתמשת בדאטה סינתטי בלבד. בדיקות המדיה מפעילות את handler ה־Edge עם תחליפי HTTP ל־Storage ול־RPC. כך נבדקו הקוד והחוזים בפועל, והבדיקות אינן מהוות אינטגרציה מלאה ל־GoTrue, ‏PostgREST או Storage.

## חסמים לפני שימוש חי

- סטייג׳ינג מלא עם גרסת Supabase תואמת, שלושה סוגי תפקידים סינתטיים ו־Dashboard סטייג׳ינג לצורך בדיקת Auth, המשך כניסה מחלון, הרשאות ו־Storage מקצה לקצה. לאמת schema, ‏PostgREST grants, ‏CORS ו־Edge config מול המערכת המיועדת לפני אישור מיגרציה.
- החלטת פרטיות על משך החזקת טיוטת קונפליקט ב־IndexedDB במחשבים משותפים. כרגע מסלול השמירה מבוסס SpaceTech ושומר גיבוי טיוטה בפעילות מקומית. אין שמירה של אסימון או קוד כניסה בגיבוי.
- אישור מדיניות עונה, קודי כניסה, הרשאות רוחביות, מדדי עומס והקצאת קיבולת. מצב הפיילוט כולל שתי תוכניות בלבד. יתר תוכניות ה־registry דורשות מיפוי, תוכן ואישור.
- אישור מדיניות ייבוא והתאוששות, אחסון היסטוריית הגשות ותמונות, ותרגול rollback. מיגרציית שלב זה מציעה מבנה נפרד ללא העברה מהמערכות הקיימות.
