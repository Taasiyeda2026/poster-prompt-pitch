-- Seed a fresh disposable database after dashboard_fixture.sql and migrations.
insert into public.activities(row_id,emp_id,school_id,school,gefen_number,activity_season)
values ('bio-browser',101,1,'Synthetic School','6089','school_2027');
update central_poster_private.program_rollout set cloud_enabled=true,
  modules=modules || '{"poster":true,"research":true,"product":true,"prompt":true,"pitch":true}'
where program='biomimicry-elementary';
insert into central_poster_private.issued_codes values ('123456'),('789012');
insert into central_poster_private.posters(id,activity_id,program,code,creation_id,ticket_hash,state)
values
 ('10000000-0000-4000-8000-000000000101','bio-browser','biomimicry-elementary','123456',
 '60000000-0000-4000-8000-000000000001',sha256('bio-fixture-ticket'),
 '{
   "values":{"poster-project":"קבוצת בדיקה","poster-students":"אור, נור","prototype":"תשובה היסטורית"},
   "media":{},
   "participants":["אור","נור"],
   "modules":{"research":{"status":"in_progress","revision":1,"schemaVersion":1,"state":{
     "organism":{"id":"frog","name":{"ar":"الضفدع","he":"צפרדע"},"habitat":"near-home","habitatName":{"ar":"بالقرب من البيت","he":"ליד הבית"}},
     "system":"movement","systemLabel":{"ar":"الحركة","he":"תנועה"},
     "ideas":[{"id":"a6aa0a54-8fb5-4af6-b863-e38dfac34e24","area":"transportation","idea":"יציבות ברכב"}],
     "selectedIdea":"a6aa0a54-8fb5-4af6-b863-e38dfac34e24"
   }}}
 }'),
 ('10000000-0000-4000-8000-000000000102','bio-browser','biomimicry-elementary','789012',
 '60000000-0000-4000-8000-000000000002',sha256('bio-fixture-ticket-2'),
 '{"values":{"poster-project":"קבוצה אחרת"},"media":{}}');
