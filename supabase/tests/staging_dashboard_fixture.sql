create table public.users(user_id text primary key, emp_id text, auth_user_id uuid references auth.users(id),
  role text, is_active boolean, full_name text, name text, username text, permissions jsonb default '{}'::jsonb);
create table public.schools(id bigint primary key, school_name text);
create table public.activities(row_id text primary key, emp_id bigint, emp_id_2 text,
  school text, grade text, class_group text, gefen_number text, activity_manager text,
  activity_season text not null, school_id bigint references public.schools(id));
create table public.contacts_instructors(emp_id bigint, direct_manager text, active text);
alter table public.users enable row level security;
alter table public.activities enable row level security;
alter table public.schools enable row level security;
alter table public.contacts_instructors enable row level security;
insert into public.schools values (1, 'Synthetic School');
insert into public.contacts_instructors values (101, 'activities_manager', 'yes');
insert into public.activities values
 ('space',101,null,'Synthetic School','4','A','57651','activities_manager','school_2027',1),
 ('premium-960',101,null,'Synthetic School','4','B','960','activities_manager','school_2027',1),
 ('premium-52279',101,null,'Synthetic School','4','C','52279',null,'school_2027',1),
 ('premium-previous',101,null,'Synthetic School','4','D','960',null,'school_2026',1);
create function public.get_current_app_user() returns setof public.users
language sql stable security definer set search_path = pg_catalog as $$
  select * from public.users where auth_user_id = auth.uid()
$$;
revoke all on function public.get_current_app_user() from public;
grant execute on function public.get_current_app_user() to authenticated;

alter table public.activities add column authority text default 'רשות בדיקה';
alter table public.activities add column instructor_name text default 'מדריך בדיקה';
alter table public.activities add column instructor_name_2 text;
