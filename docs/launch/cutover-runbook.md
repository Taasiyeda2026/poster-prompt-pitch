# הכנה להפעלה מלאה · סדר מיזוג, פריסה וחזרה

**סטטוס:** מוכן לאישור מרוכז אחד. אין לבצע מיזוג לייצור / מיגרציות / פריסת Edge / החלפת קישורי קורס לפני האישור.

## 1. סדר המיזוג המומלץ

1. `poster-prompt-pitch` · `prototype/central-poster` → בדיקת קונפליקטים מול `main` → מיזוג לאחר אישור.  
2. `dashboard_system` · `prototype/central-poster-bridge` → הגדרת `VITE_CENTRAL_POSTER_ORIGIN` + `VITE_CENTRAL_POSTER_PATHS` בסטייג׳ינג → מיזוג.  
3. אתרי קורס (`spin-off`, `Premium`, `portzot-derech`, כניסת רוקחים): מיזוג ענפי `central-bridge` **בלי** הסרת נתיבים ישנים.  
4. רק אחרי יציבות: עדכון קישורי ניווט באתרי הקורס לדגל ההפעלה.

## 2. מיגרציות (אחרי אישור בלבד)

סדר החלה על סטייג׳ינג זהה לדשבורד, ואז ייצור:

1. `20261128190000_central_posters.sql`  
2. `20261128193000_central_poster_end_session.sql`  
3. `20261129120000_central_poster_program_map_expansion.sql`  

לפני החלה: להריץ שוב את [preflight](../integration/production-readonly-preflight.sql) ולהשוות ל־[ראיות שלב 4](../integration/evidence/phase-4/production-readonly-preflight.md).

## 3. Edge Functions

- לפרוס `central-poster-media` עם `verify_jwt=false` (הרשאה ב־RPC) ו־`POSTER_ALLOWED_ORIGINS` מצמצם.  
- לא לגעת ב־`poster-media` של SpaceTech עד cutover.

## 4. הפעלה הדרגתית

1. `program_rollout.cloud_enabled=false` לכל התוכניות.  
2. להפעיל `spacetech` לקבוצות מורשות בלבד.  
3. Premium: שיוך 960/52279 מאושר; עונות `960=regular`, `52279=school_2027`. להפעיל רק אחרי אישור ויזואלי ל־#78 ואישור cutover.  
4. פורצות דרך / רוקחים אחרי אימות מודולים ייחודיים.  
5. ארבע התוכניות ללא מקור — רק אחרי אספקת תוכן מאושר.

## 5. שימור נתונים

- לא למחוק `poster_private`, פוסטרים, קודים, הגשות או buckets קיימים.  
- ייבוא עתידי רק עם `source_system + source_id` (לא בשלב הפעלה ראשון אלא אם אושר במפורש).  
- כניסות ישנות נשארות לקריאת נתוני עבר.

## 6. תוכנית חזרה לגרסה קודמת

1. לכבות `mode=cloud` / `program_rollout.cloud_enabled`.  
2. להסיר/לרוקן allowlist של `VITE_CENTRAL_POSTER_ORIGIN` ו־`PATHS`.  
3. להחזיר קישורי אתרי קורס לנתיבים הישנים (גשרים נשארים ב־repo אך לא בשימוש).  
4. להשאיר סכמת `central_poster_private` + bucket לקריאה/שחזור — **לא** DROP.  
5. SpaceTech ממשיך על `spacetech_poster` ללא שינוי.  
6. רשומות שנוצרו במערכת המרכזית נשארות לייצוא מבוקר; rollback של קישור אינו מוחק אותן.

## 7. תנאי שער לפני ייצור

- [x] Preflight חי מעודכן ותואם DDL (ראו `docs/integration/evidence/launch/migration-compat-2026-11-29.md`)
- [ ] בדיקת SSO מול מסך הדשבורד המלא + Auth אמיתי בסטייג׳ינג עם Docker/host (handshake סינתטי עבר; ראו evidence/launch)
- [x] אישור שיוך 960/52279 (שני המספרים מאושרים; עונות לפי ייצור)
- [ ] אישור ויזואלי Premium #78 (`docs/launch/premium-adaptation-for-approval.md`)
- [ ] אישור תוכן לכל תוכנית שמופעלת מעבר לחלל/פרימיום
- [x] רגרסיית PDF לחלל ולפרימיום מול baselines מאושרים (phase-4)
- [x] תרגול rollback מבני (kill-switch) — מלא עם apply/revert DB רק על host סטייג׳ינג עם Docker  
