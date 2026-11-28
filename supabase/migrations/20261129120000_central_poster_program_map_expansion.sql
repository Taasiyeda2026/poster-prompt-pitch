-- Proposed only. Do not apply to production before centralized launch approval.
-- Extends central_poster_private.program_activities for all eight programs
-- using seasons observed in live Dashboard activities metadata (read-only preflight).
-- Does not invent pedagogical content. Does not migrate posters.
begin;

insert into central_poster_private.program_activities (program, gefen_number, season) values
  ('spacetech', '57651', 'regular'),
  ('premium', '960', 'regular'),
  ('portzot-derech', '67861', 'regular'),
  ('biomimicry-elementary', '6089', 'school_2027'),
  ('biomimicry-elementary', '6089', 'regular'),
  ('biomimicry-middle', '53828', 'school_2027'),
  ('biomimicry-middle', '53828', 'regular'),
  ('artificial-intelligence', '9545', 'school_2027'),
  ('artificial-intelligence', '9545', 'regular'),
  ('applied-ai', '53819', 'school_2027'),
  ('applied-ai', '53819', 'regular'),
  ('rokhim-olam', '46091', 'school_2027'),
  ('rokhim-olam', '46091', 'regular')
on conflict (gefen_number, season) do update
  set program = excluded.program;

-- Gradual enablement flags (server-side). Programs without approved content stay disabled.
create table if not exists central_poster_private.program_rollout (
  program text primary key,
  cloud_enabled boolean not null default false,
  modules jsonb not null default '{"poster":false,"research":false,"prompt":false,"presentation":false,"pitch":false}'::jsonb,
  notes text,
  updated_at timestamptz not null default now()
);
alter table central_poster_private.program_rollout enable row level security;

insert into central_poster_private.program_rollout (program, cloud_enabled, modules, notes) values
  ('spacetech', false, '{"poster":true,"research":true,"prompt":true,"presentation":true,"pitch":false}'::jsonb,
   'Pilot ready after staging + dashboard SSO approval. SpaceTech live remains on poster_private until cutover.'),
  ('premium', false, '{"poster":true,"research":true,"prompt":true,"presentation":true,"pitch":true}'::jsonb,
   'Requires 960/52279 ownership sign-off. Unique logo-header title from Premium main retained as separate decision.'),
  ('portzot-derech', false, '{"poster":true,"research":false,"prompt":true,"presentation":false,"pitch":true}'::jsonb,
   'Product-flow + school questions_config overrides. Free-form product layouts.'),
  ('rokhim-olam', false, '{"poster":true,"research":false,"prompt":false,"presentation":true,"pitch":true}'::jsonb,
   'Free-form renderer required; legacy root URLs stay until cutover.'),
  ('biomimicry-elementary', false, '{"poster":false,"research":false,"prompt":false,"presentation":false,"pitch":false}'::jsonb,
   'Awaiting source repository and pedagogical content.'),
  ('biomimicry-middle', false, '{"poster":false,"research":false,"prompt":false,"presentation":false,"pitch":false}'::jsonb,
   'Awaiting source repository and pedagogical content.'),
  ('artificial-intelligence', false, '{"poster":false,"research":false,"prompt":false,"presentation":false,"pitch":false}'::jsonb,
   'Awaiting source repository and pedagogical content.'),
  ('applied-ai', false, '{"poster":false,"research":false,"prompt":false,"presentation":false,"pitch":false}'::jsonb,
   'Awaiting source repository and pedagogical content.')
on conflict (program) do update
  set modules = excluded.modules,
      notes = excluded.notes,
      updated_at = now();

commit;
