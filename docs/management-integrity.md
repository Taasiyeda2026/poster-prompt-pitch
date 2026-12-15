# Poster management integrity review

Baseline for poster-prompt-pitch was 48cc8fd. Dashboard navigation at 424695af links staff to the course picker in this repository via frontend/src/poster-navigation.js. The bridge provides authentication. The dashboard does not map answers. No dashboard change is needed.

## Read-only Dashboard audit

Run supabase/tests/management_integrity_audit.sql for aggregate counts. On 2026-12-15 the active set in central_poster_private.posters gave the following results. No production migration, write, code issuance or login impersonation was performed.

|Program|Active|Project entered|Array length > 0|Actual names|Modules|Media|Changed roster text|Missing names after|Load mismatches|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Elementary biomimicry|80|33|52|37|11|24|10|0|0|
|AI|31|19|28|20|1|7|0|0|0|
|Applied AI|3|1|3|0|0|0|0|0|0|
|Premium|4|3|4|0|3|2|0|0|0|
|Total|118|56|87|57|15|33|10|0|0|

The 30 arrays with no corresponding text contained blanks. All 57 posters with actual names had a populated poster-students field. A separate containment check found zero absent trimmed array entries before the fix. The combined projection normalizes 10 roster strings and recovers zero previously blank rosters. No missing student identities were inferred. Matching identical trimmed names cannot distinguish two students with identical names.

The old manage projection returned poster_info plus title from poster-project and participants from poster-students. It never included the complete state. Both overview and per-program cards showed only summary metadata. The editor preview could also apply defaults, layout limits and local drafts. There was no equivalent saved-answer view. The new expandable panel loads the current state for one authorized poster on each opening. The aggregate SQL compares the actual load expression with persisted JSONB for all 118 rows. It does not execute authenticated live RPCs or verify a production browser session. Counts refer to the active table, independent of school year or staff filters.

## Field map and ownership

* app/core/editor.js collectDraft reads FILL_FIELDS by ID, participant rows, design and images. applyDraft restores them. app/core/cloud/transport.js encodePosterState moves image bytes to scoped storage, removes local savedAt and transient backgrounds and sends media hashes. decodePosterState resolves those hashes. SpaceTech has its own app/spacetech/poster-cloud.js. Module saves have separate revisions. The detail view reads the persisted state directly, without decoding into an editable draft.
* public.central_poster save and load operate on the scoped poster. The management list is still activity-scoped and season-filtered. The migration changes only the roster expression in central_poster_before_biomimicry and the matching legacy SpaceTech implementation behind the sandbox wrapper when present. Existing RLS, permissions, search paths, sessions and role checks remain in force. No state, activity or code is rewritten. Reapplying skips an already patched function. Use the guarded inverse script described below. No data rollback is needed.
* app/core/cloud/management-home.js runProgramAction selects central or legacy transport. management-overview.js renderGroupBody, core/cloud/access.js manage and spacetech/poster-access.js manage mount management-details.js mountPosterDetails. It verifies ID, program and activity before rendering. Text is inserted with textContent. Media is fetched on request using the current staff credential. No state is added to the management bulk response, URL or browser storage.
* poster_info supplies id, code, program, activityId, revision, updatedAt and submittedAt. Activity supplies school, authority, grade, classGroup and instructors. School and class defaults are fallbacks. There is no created_at on this table. A saved createdAt is shown if present. No date is derived from revision or updatedAt. Template brand, sectionHeadings, boxes, fillGroups and fixedSubtitle describe layout. Explicit posterName, title, subtitle, groupName, projectName, poster-project and product.name remain separate. A card title from manage is a project summary, not evidence of an independent poster name.
* state.participants, values.poster-students and numbered student fields feed the roster. The detail reader also supports legacy values.students. Each following field ID maps to state.values[id] through save, load and data-field. The UI uses the profile order, label, translations, bindTo, dynamicQuestions and legacyFieldMap. Unknown fields and nested arrays retain their keys and full values. Portzot Derech is not publicly enabled. See the scoped configuration checks below.
* state.modules[id].state or the unwrapped module entry supplies research.answers by normalized stage/question ID, product fields, prompt.values, approvedPrompt.completions, prompt images and history, pitch roles and sections, approvedSpeech.edits and presentation.notes. The content paths below provide question text and choices. Elementary research and product labels come from modules/biomimicry/research-fields.js and product-fields.js. Other branches including biomimicryReview, design, links, outputs, revisions, choices and legacy objects are rendered recursively. Unknown keys without a translated definition remain technical labels. External URLs are text. state.media slots use the scoped media endpoint. Project images use project mode.
* Applied AI inherits artificial-intelligence.json via loadProgramProfile with its own identity, branding, scope and translations. No copied template.

## Isolated validation

Node 24 with @electric-sql/pglite 0.6.3 available to the test, Python Playwright and Chromium. From repository root run the following with a disposable output path.

```sh
node app/tests/management_details.mjs /tmp/poster-fixtures.json
python -m http.server 8912 --bind 127.0.0.1
# In a second terminal
CHROMIUM=/usr/bin/chromium SPACETECH_CENTRAL_URL=http://127.0.0.1:8912/app python app/tests/management_details_browser.py /tmp/poster-fixtures.json
```

The isolated test enables the eight synthetic programs, applies the migration twice, creates eight staff groups, saves two revisions per group via student session and compares load and manage. It verifies denial for an unrelated instructor. Real encoding and hash calculation use an intercepted PUT with synthetic storage metadata. Chromium replays the database responses through the course picker, reloads between revisions and reopens with additional synthetic module data. No external storage or production credentials are used. This covers the central fixture contract, not the deployed SpaceTech backend, an interactive student form walkthrough, live media edge service, or every optional module workflow. The connected acceptance suite below complements this local replay.

## Ordered profile inventory

### spacetech (24)

Source app/programs/spacetech.json

|Field|Hebrew|Arabic or fallback|
|---|---|---|
|poster-project|1. שם הפתרון שלנו?|Hebrew|
|solution-type|2א. סוג הפתרון שלנו|2أ. نوع حلّنا|
|short-desc|2ב. תיאור הפתרון שלנו?|2ب. وصف حلّنا؟|
|poster-class|3. כיתה|Hebrew|
|poster-school|4. שם בית הספר|Hebrew|
|problem|5. איזו בעיה בחרנו לפתור?|Hebrew|
|target|6. מי נתקל בבעיה ומה הוא צריך?|Hebrew|
|research1|7. מה למדנו מטכנולוגיות החלל?|Hebrew|
|research2|8. איך טכנולוגיות החלל תרמו לפתרון?|Hebrew|
|findings1|9א. רעיון ראשון|9أ. الفكرة الأولى|
|findings2|9ב. רעיון שני|9ب. الفكرة الثانية|
|findings3|9ג. רעיון שלישי|9ج. الفكرة الثالثة|
|question|10. איזה רעיון בחרנו ולמה?|Hebrew|
|requirements1|11א. דרישה ראשונה|11أ. المتطلب الأول|
|requirements2|11ב. דרישה שנייה|11ب. المتطلب الثاني|
|requirements3|11ג. דרישה שלישית|11ج. المتطلب الثالث|
|solution|12. מה כולל הפתרון שלנו?|Hebrew|
|use1|13א. שלב ראשון|13أ. الخطوة الأولى|
|use2|13ב. שלב שני|13ب. الخطوة الثانية|
|use3|13ג. שלב שלישי|13ج. الخطوة الثالثة|
|feedback|14. מה בדקנו בתכנון הפתרון שלנו?|Hebrew|
|improvement|15. איזה משוב קיבלנו על הפתרון?|Hebrew|
|value|16. מה שיפרנו בעקבות המשוב?|Hebrew|
|slogan|17. איך נציג את הפתרון שלנו במשפט אחד?|Hebrew|

* research — app/modules/content/spacetech/research.json — 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37

* prompt — app/modules/content/spacetech/prompt.json — aud, shape, size, material, colors, components, digital, action, place, space, look, category, domain

* presentation — app/modules/content/spacetech/presentation.json

* pitch — app/modules/content/spacetech/pitch.json — hook, problem, need, idea, product, use, close, host, need, idea, demo

### premium (21)

Source app/programs/premium.json

|Field|Hebrew|Arabic or fallback|
|---|---|---|
|poster-project|שם המיזם|اسم المشروع|
|solution-type|סוג המוצר|نوع المنتج|
|short-desc|תיאור קצר של המיזם|وصف موجز للمشروع|
|poster-class|כיתה|الصف|
|poster-school|בית הספר|المدرسة|
|problem|מה הבעיה שזיהינו?|ما المشكلة التي حددناها؟|
|target|קהל יעד — על מי הבעיה משפיעה?|الفئة المستهدفة — من يتأثر بالمشكلة؟|
|question|מה שאלת החקר שלנו?|ما سؤال البحث لدينا؟|
|research1|איזה חקר ביצענו? 1|ما البحث الذي أجريناه؟ 1|
|research2|איזה חקר ביצענו? 2|ما البحث الذي أجريناه؟ 2|
|findings|מה גילינו בעקבות החקר?|ماذا اكتشفنا من خلال البحث؟|
|requirements1|מה חשוב שהפתרון יכלול? 1|ما المهم أن يتضمنه الحل؟ 1|
|requirements2|מה חשוב שהפתרון יכלול? 2|ما المهم أن يتضمنه الحل؟ 2|
|solution|מהו הפתרון שפיתחנו?|ما الحل الذي طورناه؟|
|use1|איך משתמשים? 1|كيف نستخدمه؟ 1|
|use2|איך משתמשים? 2|كيف نستخدمه؟ 2|
|use3|איך משתמשים? 3|كيف نستخدمه؟ 3|
|feedback|איזה משוב קיבלנו?|ما الملاحظات التي تلقيناها؟|
|improvement|מה שיפרנו בעקבות המשוב?|ماذا حسّنّا بناءً على الملاحظات؟|
|value|מה הערך המרכזי של הפתרון?|ما القيمة الأساسية للحل؟|
|slogan|סלוגן לפוסטר|شعار الملصق|

* research — app/modules/content/premium/research.json — 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37

* prompt — app/modules/content/premium/prompt.json — aud, shape, size, material, colors, components, digital, action, place, space, look, category, domain

* presentation — app/modules/content/premium/presentation.json

* pitch — app/modules/content/premium/pitch.json — project_name, studentCount, problem, audience, situation, difficulty, main_need, quality_1, idea, product_action, prototype_description, focus_1, improvement, step_1, step_2, step_3, unique_part, target_value, main_value, host, need, idea, demo

### biomimicry-elementary (16)

Source app/programs/biomimicry-elementary.json

|Field|Hebrew|Arabic or fallback|
|---|---|---|
|poster-project|מה שם המוצר שלנו?|ما اسم منتجنا؟|
|short-desc|על מה עוסקת העבודה שלנו?|ما موضوع عملنا؟|
|problem|מה הבעיה שזיהינו?|ما المشكلة التي حددناها؟|
|need|מה הצורך שזיהינו בעקבות הבעיה?|ما الحاجة التي حددناها نتيجة المشكلة؟|
|organism|איזה אורגניזם חקרנו?|ما الكائن الحي الذي بحثناه؟|
|system|איזו מערכת באורגניזם חקרנו?|ما الجهاز الذي بحثناه في الكائن الحي؟|
|mechanism|איך המנגנון שחקרנו פועל בטבע?|كيف تعمل الآلية التي بحثناها في الطبيعة؟|
|function|מה המנגנון מאפשר לאורגניזם לעשות?|ماذا تتيح الآلية للكائن الحي أن يفعل؟|
|question|מה שאלת החקר שלנו?|ما سؤال البحث لدينا؟|
|product|מה המוצר שפיתחנו ולמה הוא משמש?|ما المنتج الذي طورناه وما استخدامه؟|
|solution|איך שילבנו את המנגנון שחקרנו בטבע במוצר שלנו?|كيف دمجنا الآلية التي بحثناها في الطبيعة في منتجنا؟|
|feedback|איזה משוב קיבלנו על המוצר שפיתחנו?|ما الملاحظات التي تلقيناها حول المنتج الذي طورناه؟|
|improvement|מה נרצה לשפר במוצר שלנו בעקבות המשוב שקיבלנו?|ما الذي نرغب في تحسينه في منتجنا بناءً على الملاحظات التي تلقيناها؟|
|conclusion|מה למדנו מהטבע?|ماذا تعلمنا من الطبيعة؟|
|poster-class|כיתה|الصف|
|poster-school|בית הספר|المدرسة|

* prompt — app/modules/content/biomimicry-elementary/approved-prompt.json — organism, bioSystem, ability, problem, location, problemDesc, solutionType, action, productName, productFunction, mechanism, part, howItWorks, usage, user, where, when, size, shape, colorApproach, colorDetails, material, angles, bg

* pitch — app/modules/content/biomimicry-elementary/approved-speech.json — team, name, topic, problem, problemType, organism, habitat, ability, system, mechanism, function, solution, productType, imitation, outcome, insight

### biomimicry-middle (13)

Source app/programs/biomimicry-middle.json

|Field|Hebrew|Arabic or fallback|
|---|---|---|
|poster-project|שם המיזם|اسم المشروع|
|poster-class|כיתה|الصف|
|poster-school|בית הספר|المدرسة|
|problem|מה הבעיה והצורך שזיהינו?|ما المشكلة التي حددناها؟|
|organism|מהו האורגניזם שממנו קיבלנו השראה?|ما الكائن الحي الذي بحثناه؟|
|function|מה מיוחד בתפקוד האורגניזם? (Bio-WOW)|ما المميز في وظيفة الكائن الحي؟ (Bio-WOW)|
|mechanism|מהו העיקרון הביולוגי המרכזי?|ما المبدأ البيولوجي المركزي؟|
|question|מה שאלת החקר שלנו?|ما سؤال البحث لدينا؟|
|solution|מהו הפתרון הביומימטי שפיתחנו?|ما الحل الذي طورناه بإلهام من الطبيعة؟|
|prototype|מהו האב־טיפוס וכיצד הוא פועל?|ما النموذج الأولي وكيف يعمل؟|
|process|כיצד התקדמנו מחקר לתכנון ולפיתוח?|كيف تقدمنا من البحث إلى التصميم والتطوير؟|
|test|מה בדקנו, מה עבד ומה דורש שיפור?|ماذا فحصنا وما الذي يحتاج إلى تحسين؟|
|conclusion|מהן המסקנות שלנו מהתהליך?|ماذا تعلمنا من الطبيعة ومن العملية؟|

### portzot-derech (24)

Source app/programs/portzot-derech.json

|Field|Hebrew|Arabic or fallback|
|---|---|---|
|projectName|שם המיזם|Hebrew|
|description|תיאור קצר של המיזם|Hebrew|
|problem|מה הבעיה שזיהיתן?|Hebrew|
|audience|על מי הבעיה משפיעה?|Hebrew|
|researchQuestion|מה הייתה שאלת החקר הטכנולוגית?|Hebrew|
|research_1|איזה חקר ביצעתן? 1|Hebrew|
|research_2|איזה חקר ביצעתן? 2|Hebrew|
|research_3|איזה חקר ביצעתן? 3|Hebrew|
|findings|מה גיליתן בעקבות החקר?|Hebrew|
|requirements_1|מה היה חשוב שהפתרון יכלול? 1|Hebrew|
|requirements_2|מה היה חשוב שהפתרון יכלול? 2|Hebrew|
|requirements_3|מה היה חשוב שהפתרון יכלול? 3|Hebrew|
|solution|מה הפתרון שפיתחתן?|Hebrew|
|howItWorks_1|איך הפתרון עובד? 1|Hebrew|
|howItWorks_2|איך הפתרון עובד? 2|Hebrew|
|howItWorks_3|איך הפתרון עובד? 3|Hebrew|
|value|מה הערך המרכזי של הפתרון?|Hebrew|
|feedbackReceived|המשוב שקיבלנו|Hebrew|
|improvementsAfterFeedback|מה שיפרנו|Hebrew|
|student1|שם תלמידה 1|Hebrew|
|student2|שם תלמידה 2|Hebrew|
|student3|שם תלמידה 3|Hebrew|
|className|כיתה|Hebrew|
|schoolName|בית הספר|Hebrew|

* pitch — app/modules/content/portzot-derech/pitch.json

* prompt — app/modules/content/portzot-derech/prompt.json

### artificial-intelligence (27)

Source app/programs/artificial-intelligence.json

|Field|Hebrew|Arabic or fallback|
|---|---|---|
|poster-project|שם המיזם|اسم المشروع|
|solution-type|סוג הפתרון|نوع الحل|
|short-desc|תיאור קצר של המיזם|وصف موجز للمشروع|
|problem|מה הבעיה שזיהינו?|ما المشكلة التي حددناها؟|
|target|קהל יעד – על מי הבעיה משפיעה?|الفئة المستهدفة – على من تؤثر المشكلة؟|
|research-question|מהי שאלת החקר שלנו?|ما سؤال البحث لدينا؟|
|research1|איזה חקר ביצענו?|ما البحث الذي أجريناه؟|
|findings|מה גילינו בעקבות החקר?|ماذا اكتشفنا من خلال البحث؟|
|requirements1|מה חשוב שהפתרון יכלול? 1|ما المهم أن يتضمنه الحل؟ 1|
|requirements2|מה חשוב שהפתרון יכלול? 2|ما المهم أن يتضمنه الحل؟ 2|
|solution|מהו הפתרון שפיתחנו?|ما الحل الذي طورناه؟|
|ai-integration|כיצד שילבנו בינה מלאכותית במיזם?|كيف دمجنا الذكاء الاصطناعي في المشروع؟|
|ai-tool-1|שם הכלי 1|اسم الأداة 1|
|ai-tool-use-1|כיצד השתמשנו בו?|كيف استخدمناه؟|
|ai-tool-2|שם הכלי 2|اسم الأداة 2|
|ai-tool-use-2|כיצד השתמשנו בו?|كيف استخدمناه؟|
|ai-tool-3|שם הכלי 3|اسم الأداة 3|
|ai-tool-use-3|כיצד השתמשנו בו?|كيف استخدمناه؟|
|ai-tool-4|שם הכלי 4|اسم الأداة 4|
|ai-tool-use-4|כיצד השתמשנו בו?|كيف استخدمناه؟|
|use1|איך משתמשים? – שלב 1|كيف نستخدم الحل؟ – الخطوة 1|
|use2|איך משתמשים? – שלב 2|كيف نستخدم الحل؟ – الخطوة 2|
|use3|איך משתמשים? – שלב 3|كيف نستخدم الحل؟ – الخطوة 3|
|feedback|איזה משוב קיבלנו?|ما الملاحظات التي تلقيناها؟|
|improvement|מה שיפרנו בעקבות המשוב?|ماذا حسّنا بناء على الملاحظات؟|
|value|מה הערך המרכזי של הפתרון?|ما القيمة الأساسية للحل؟|
|slogan|סלוגן לפוסטר|شعار الملصق|

* prompt — app/modules/content/artificial-intelligence/prompt.json — aud, shape, size, material, colors, components, digital, action, place, look, category, domain

### applied-ai (27)

Same ordered fields and module content as artificial-intelligence. Identity file applied-ai.json.

### rokhim-olam (12)

Source app/programs/rokhim-olam.json

|Field|Hebrew|Arabic or fallback|
|---|---|---|
|poster-project|שם המיזם / הפתרון|اسم المشروع / الحلّ|
|poster-class|כיתה|الصف|
|poster-school|שם בית הספר|اسم المدرسة|
|prob|הבעיה והצורך|المشكلة والحاجة|
|org|קהל היעד / המשתמשים|الفئة المستهدفة / المستخدمون|
|bio|חקר ואיסוף מידע|البحث وجمع المعلومات|
|qst|שאלת החקר / האתגר|سؤال البحث / التحدي|
|sol|הרעיון לפתרון|فكرة الحلّ|
|proc|תהליך התכנון והפיתוח|عملية التخطيط والتطوير|
|prot|אב־טיפוס / דגם / המחשה|نموذج أولي / مجسّم / توضيح|
|tst|בדיקה והערכה|الفحص والتقييم|
|con|מסקנות ולמידה|الاستنتاجات والتعلّم|

* pitch — app/modules/content/rokhim-olam/pitch.json — project_name, studentCount, problem, audience, situation, difficulty, main_need, quality_1, idea, product_action, prototype_description, focus_1, improvement, step_1, step_2, step_3, unique_part, target_value, main_value, host, need, idea, demo

* presentation — app/modules/content/rokhim-olam/presentation.json

## Results

All eight profile runs passed, covering 164 ordered question positions per revision, including the shared AI definition twice. All 16 Chromium program/revision combinations passed, with simulated module updates on reopen. The isolated database initially rejected disabled programs, so only the disposable fixture enables their poster flags. The initial browser assertion omitted Portzot student fields and was corrected to compare the complete roster. The final replay includes legacy and dynamic question checks. The 24 focused poster tests and seven dashboard navigation tests passed. Hosted CI and live authenticated end-to-end acceptance are separate.


## Connected acceptance and release checklist for PR 111

### Scope and identity

The read-only Dashboard check matched one active activities_manager account for the reported manager and found no manage_all_posters override. It evaluated the existing can_manage_activity predicate against activity rows without setting JWT claims or assuming that identity. Of 118 active posters, 82 passed the assignment predicate. Adding activity_in_scope for the saved program and season leaves 81 candidates (48 elementary biomimicry, 26 AI, 3 Applied AI, 4 Premium). The remaining 37 are outside that combined scope. Counts are a snapshot, not an authorization grant. No production login or student write occurred.

None of those 118 states had independent posterName, groupName or title keys at the root or under values. The existing manage title is a project summary. The connected fixture saves distinct posterName, groupName and values.poster-project strings, compares the full load result and checks all three fields separately in Chromium.

### Connected tests

The isolated Supabase acceptance workflow uses the pinned spin-off checkout, real GoTrue fixture credentials, PostgREST, private Storage and two media services. The central service runs on Supabase Edge Runtime. The unchanged pinned legacy function runs on Deno 2.2.12 with network access limited to its listener and the isolated gateway. Direct execution as an Edge Runtime v1.67.4 main service timed out on legacy streaming GET after a successful upload. This is a separate runtime compatibility risk. Verify the deployed legacy endpoint with the real gateway before sign-off. supabase/tests/staging_acceptance.py checks byte equality, manager scope and denials. app/tests/staging_browser.py opens the manager cards, verifies HTTP 200 and decoded images for the central poster, elementary prompt output (project=1) and legacy SpaceTech. The legacy student editor also saves and reloads before management opens the poster. The bridge supplies a synthetic manager token. No production identity or storage is used. Check the isolated-acceptance job for the exact commit before release.

### Custom question sources

Only Portzot Derech uses these overrides. Its registry entry is disabled and there were no active central posters for it. The school source accepts tuples or objects matched by field ID. The renderer prefers a saved questions_config, then scoped poster or activity metadata and finally the template. Dashboard has no questions_config column or portzot.poster_schools table. No cross-project lookup by school name is performed. External school settings require the owning integration to supply a scoped snapshot before enabling this profile.

Dashboard has 23 active portzot.pitch_questions definitions and RLS policies for reading active questions. Saved pitch_questions take precedence. Without a snapshot the viewer requests the active catalog in order_index order with the public project key, without student data or staff credentials. If unavailable it keeps the template and unmatched answers. Historical wording cannot be reconstructed without a snapshot. Chromium covers both school formats, catalog ordering and snapshot precedence with intercepted catalog responses. The cloud network proxy rejected direct production REST verification with HTTP 403. The catalog count and policy checks used read-only SQL. A separate Chromium replay of all 23 active definitions with synthetic answers in reverse input order verified each exact label, answer and output position.

### Deployment order and reversal

1. Wait for review and explicit release approval. Record the deployed frontend revision. Compare both function definitions, owners and grants to the reviewed baseline, including poster_sandbox_private.spacetech_poster_before_sandbox. Stop on drift. Record the read-only aggregate audit before release.
2. Apply only supabase/migrations/20261215133000_management_participants.sql through the approved migration process after the sandbox migration. The atomic block alters only the roster projection and retains the text contract for older clients. The public sandbox dispatchers stay intact. Verify the aggregate audit and a scoped summary before publishing the frontend. The legacy Deno container is test infrastructure only.
3. Publish the reviewed frontend as a single release including its new imports. Keep rollout flags unchanged. Check the deployed module URLs and perform the acceptance steps below.
4. If necessary restore the recorded frontend first. Apply supabase/rollback/management_participants.sql in a transaction with stop-on-error, verify both definitions and grants, reconcile migration tracking in the deployment system and repeat the audit. Stop on any unexpected projection. The disposable suite runs the inverse twice and the migration twice, comparing both complete poster tables, function definitions, ownership, OIDs and ACLs against the starting snapshot before rolling back the test transaction.

### After deployment only

Have the authorized manager sign in normally. Compare counts against a fresh activity/program/season audit, confirm only assigned classes are visible and reopen existing details read-only. Verify distinct names where saved, Hebrew and Arabic labels, long answers, thumbnails and project outputs. Check each media service from the deployed origin, including SpaceTech. Confirm access denial using a separate authorized test account and synthetic out-of-scope records only. Do not edit existing student work. Before any future Portzot activation verify the actual catalog REST route and scoped school settings with the owner. Record aggregate results without copying student content.
