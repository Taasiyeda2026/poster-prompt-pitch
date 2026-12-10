# סביבת בדיקה מרכזית וקוד מאסטר (Admin Sandbox)

## מטרה ובידוד
- סביבת הבדיקה מיועדת למשתמשי `admin` בלבד לאחר הזדהות מלאה דרך הדשבורד הקיים ואימות קוד מאסטר אישי בצד השרת.
- כל נתוני הבדיקה נשמרים בסכימה מבודדת `poster_sandbox_private` (טבלאות `master_codes`, `unlock_tokens`, `posters`, `sessions`, `attempts`) עם RLS מלא וללא שום שיוך ל־`public.activities`, `central_poster_private.posters`, `poster_private.posters` או `submissions`.
- תומכת בכל שמונת הקורסים (כולל `spacetech` Legacy, `biomimicry-elementary` ומודולי פרויקט, ו־`portzot-derech` שאינו פתוח לתלמידים) וכן בכל קורס עתידי שיתווסף ל־`app/programs/registry.json`.

## יישום ב־Supabase (`szinlhjuwyiyszdpsdop`)
1. **גיבוי**: צרו גיבוי / נקודת שחזור ב־Supabase לפני החלת המיגרציה.
2. **החלת המיגרציה**: הריצו ב־SQL Editor את הקובץ המלא:
   `supabase/migrations/20261210150000_admin_sandbox_master_code.sql`
3. **הגדרת קוד המאסטר האישי (בצד השרת בלבד)**:
   הריצו ב־SQL Editor את הפקודה הבאה (החליפו את המחרוזת בקוד אישי חזק בן 8–128 תווים; הקוד נשמר מוצפן ב־bcrypt ואינו מופיע בקוד המקור):
   ```sql
   select poster_sandbox_private.set_master_code('הזינו-כאן-קוד-מאסטר-אישי-חזק', 'admin');
   ```
   לשינוי קוד המאסטר בעתיד יש להריץ שוב את אותה פקודה; פעולה זו תבטל מיד אסימוני פתיחה קודמים.
4. **Edge Functions**: אין צורך בשינוי או בפריסה מחדש של `central-poster-media` או `poster-media`; הן מאמתות הרשאות דרך ה־RPC הקיים שכבר עטוף במיגרציה.

## אימות לפני פתיחה לשימוש
- בדקו שמשתמש `admin` רואה בניהול הפוסטרים את הכפתור **״סביבת בדיקה״**, ושמשתמש `instructor` או `activities_manager` אינו רואה אותו ונחסם בצד השרת.
- בדקו שקוד שגוי נחסם (ומוגבל לאחר 5 ניסיונות כושלים ב־15 דקות), וקוד תקין פותח את רשימת כל 8 הקורסים.
- בדקו כניסה, שמירה, העלאת תמונה, מעבר מודולים, עברית/ערבית ואיפוס קורס בודד.
