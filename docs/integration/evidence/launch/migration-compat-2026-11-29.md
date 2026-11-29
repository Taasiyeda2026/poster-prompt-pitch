# בדיקת תאימות מיגרציות מול תשתית חיה (קריאה בלבד)

תאריך: 2026-11-29  
פרויקט: `szinlhjuwyiyszdpsdop`  
שיטה: MCP `execute_sql` + סקירת DDL מוצע · **לא הוחלה מיגרציה**

## תלויות Dashboard שנדרשות למיגרציה

| אובייקט | מצב חי | תואם למיגרציה |
|---|---|---|
| `public.activities` עמודות `row_id, emp_id, emp_id_2, activity_manager, gefen_number, activity_season, school_id, status` | קיים (טיפוסים text/bigint תואמים) | כן |
| `public.users` עמודות `user_id, emp_id, auth_user_id, role, is_active, full_name, name, username, permissions` | קיים | כן |
| `public.contacts_instructors` (`emp_id`, `direct_manager`, `active`) | קיים | כן |
| `public.schools` (`id`, `school_name`) | קיים | כן |
| `get_current_app_user` | קיים | כן (זהות דשבורד) |
| `poster_private` / `spacetech_poster` / `spacetech_school_logo` | קיים | כן — לא נוגעים עד cutover |
| `central_poster_private` | **לא קיים** | צפוי — נוצר רק בהחלת `20261128190000` |
| bucket `central-posters` | **לא קיים** | צפוי |
| RPC `central_poster*` | **לא קיים** | צפוי |
| ledger `20261128190000` / `193000` / `29120000` | **לא ב־ledger** | בטוח להחלה על סטייג׳ינג אחרי אישור; אחרון בחלון: `20261128105157` |

## מיפוי עונות מול נתונים חיים

| מיפוי מוצע | ספירה חיה | התאמה |
|---|---:|---|
| spacetech × 57651 × school_2027 | 39 | כן |
| spacetech × 57651 × regular | 7 | כן |
| premium × 960 × regular | 4 | כן |
| premium × 52279 × school_2027 | 7 | כן |
| premium × 960 × school_2027 | 0 | **לא ממופה** (נכון) |

## סיכונים שזוהו וטופלו בקבצים

1. Seed ישן מיפה 960→`school_2027` — תוקן ב־`20261128190000` + `DELETE` ב־`20261129120000`.
2. Fixtures סטייג׳ינג עודכנו: `premium-960` בעונת `regular`.
3. `program_rollout.cloud_enabled` נשאר `false` לכל התוכניות — אין הפעלה אוטומטית.

## מסקנה

המיגרציות המוצעות **תואמות** ל־DDL החי של הדשבורד ואינן מתנגשות עם SpaceTech הקיים.  
**אין להחיל בייצור** לפני אישור מרוכז + הרצה על סטייג׳ינג מבודד (Docker/host ייעודי).
