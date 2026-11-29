# Preflight קריאה בלבד מול פרויקט Dashboard (ייצור)

תאריך: 2026-11-29  
פרויקט: `szinlhjuwyiyszdpsdop` (Dashboard)  
שיטה: MCP Supabase `execute_sql` / `list_tables` — ללא DDL, ללא מיגרציות, ללא שינוי נתונים.

## סכמות פוסטרים

| סכמה | מצב בייצור |
|---|---|
| `poster_private` | קיימת ופעילה (SpaceTech): posters, sessions, issued_codes, tickets, school_logos, submissions, attempts |
| `central_poster_private` | **לא קיימת** — מיגרציות `20261128190000` / `20261128193000` טרם הוחלו |

## RPC ציבוריים רלוונטיים שנמצאו

- `get_current_app_user`
- `spacetech_poster`
- `spacetech_school_logo`

**לא נמצאו:** `central_poster`, `central_poster_school_logo`, `central_poster_end_session`.

## Storage buckets

נבדק מול `spacetech-posters` / `premium-posters` / `central-posters`.  
`central-posters` אינו קיים עד להחלת המיגרציה המוצעת (לא הוחלה).

## ספירות פעילויות לפי גפ״ן ועונה

| גפ״ן | עונה | פעילויות | עם בית ספר |
|---:|---|---:|---:|
| 6089 | regular | 59 | 51 |
| 6089 | school_2027 | 82 | 82 |
| 53828 | regular | 30 | 25 |
| 53828 | school_2027 | 10 | 10 |
| 67861 | regular | 5 | 4 |
| 9545 | regular | 61 | 54 |
| 9545 | school_2027 | 31 | 30 |
| 53819 | regular | 7 | 6 |
| 53819 | school_2027 | 23 | 23 |
| 57651 | regular | 7 | 7 |
| 57651 | school_2027 | 39 | 39 |
| 960 | regular | 4 | 4 |
| 52279 | school_2027 | 7 | 7 |
| 46091 | regular | 10 | 9 |
| 46091 | school_2027 | 19 | 19 |

### פערים קריטיים לשיוך עונה בפיילוט

1. **פרימיום 960** מופיע רק ב־`regular` — **אין** רשומות `school_2027` ל־960.  
2. **52279** מופיע ב־`school_2027` (7) — תואם לפיילוט Premium בקונפיג, אך שיוך עסקי ל־960/52279 עדיין דורש אישור.  
3. **פורצות דרך 67861** מופיע רק ב־`regular` — **אין** `school_2027`.  
4. המיגרציה המרכזית מקבעת כרגע רק `(57651|960|52279)×school_2027` — יש להתאים את מפת העונות לפני הפעלה.

## Ledger מיגרציות רלוונטי (חלון 25–29 בנוב׳)

קיימות גרסאות SpaceTech/דשבורד עד `20261128105157`.  
**אין** ב־ledger את `20261128190000_central_posters` או `20261128193000_central_poster_end_session`.

## תפקידי משתמשים (ספירות מצרפיות)

| תפקיד | פעיל | לא פעיל |
|---|---:|---:|
| admin | 1 | 0 |
| activities_manager | 2 | 1 |
| instructor | 22 | 32 |
| business_development_manager | 1 | 0 |

## מסקנה תפעולית

- ניתן להמשיך פיתוח וסטייג׳ינג מבודד.  
- **אין להחיל** מיגרציות מרכזיות בייצור לפני אישור מרוכז.  
- יש לעדכן את `program_activities` (מיגרציה מוצעת בשלב 4) כך שתשקף עונות אמיתיות לכל גפ״ן.  
- SpaceTech החי נשאר על `poster_private` / `spacetech_poster` עד cutover מאושר.
