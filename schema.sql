-- IISM Academic Manager - Supabase Postgres Schema
-- Run this entire script once in the Supabase SQL Editor on an empty project.
-- Remember to replace the admin email at the bottom before or after running.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. Helper Trigger for updated_at
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 2. Tables
-- ============================================================================
create table if not exists public.admins (
  email text primary key check (length(btrim(email)) between 3 and 254),
  created_at timestamptz not null default now()
);

create table if not exists public.staff (
  teacher_code text primary key check (length(btrim(teacher_code)) between 1 and 40),
  name text not null check (length(btrim(name)) between 1 and 160),
  role text not null check (length(btrim(role)) between 1 and 60),
  updated_at timestamptz not null default now()
);

create table if not exists public.classes (
  class_id text primary key check (length(btrim(class_id)) between 1 and 20),
  class_name text not null default '' check (length(class_name) <= 100),
  grade int not null check (grade between 7 and 11),
  section text not null default '' check (length(section) <= 20),
  stream text not null default '' check (stream in ('', 'Lower', 'Science', 'Humanities')),
  homeroom_teacher_code text not null default '' check (length(homeroom_teacher_code) <= 40),
  capacity int check (capacity is null or (capacity between 1 and 500)),
  updated_at timestamptz not null default now()
);

create table if not exists public.subjects (
  subject_id text primary key check (length(btrim(subject_id)) between 1 and 20),
  name text not null check (length(btrim(name)) between 1 and 120),
  groups jsonb not null default '{}'::jsonb check (jsonb_typeof(groups) = 'object'),
  exam_papers jsonb not null default '{}'::jsonb check (jsonb_typeof(exam_papers) = 'object'),
  offered_grades int[] not null default '{}'::int[],
  offered_classes text[] not null default '{}'::text[],
  whole_grade boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.students (
  student_id text primary key check (length(btrim(student_id)) between 1 and 30),
  name text not null check (length(btrim(name)) between 1 and 180),
  gender text not null check (gender in ('M', 'F')),
  class text not null check (length(btrim(class)) between 1 and 20),
  grade int not null check (grade between 7 and 11),
  stream text not null default 'Lower' check (stream in ('', 'Lower', 'Science', 'Humanities')),
  intensive_english boolean not null default false,
  enrolled_subjects jsonb not null default '{}'::jsonb check (jsonb_typeof(enrolled_subjects) = 'object'),
  subject_override_notes text not null default '' check (length(subject_override_notes) <= 500),
  sport_house text not null default '' check (length(sport_house) <= 60),
  club text not null default '' check (length(club) <= 100),
  nationality text not null default '' check (length(nationality) <= 80),
  props jsonb not null default '{}'::jsonb check (jsonb_typeof(props) = 'object'),
  updated_at timestamptz not null default now()
);

create table if not exists public.teaching_assignments (
  assignment_id text primary key check (length(btrim(assignment_id)) between 1 and 120),
  teacher_code text not null check (length(btrim(teacher_code)) between 1 and 40),
  subject_id text not null check (length(btrim(subject_id)) between 1 and 20),
  grade int not null check (grade between 7 and 11),
  class text not null default '' check (length(class) <= 20),
  group_code text not null default '' check (length(group_code) <= 20),
  venue text not null default '' check (length(venue) <= 60),
  notes text not null default '' check (length(notes) <= 500),
  removed boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.venues (
  venue_id text primary key check (length(btrim(venue_id)) between 1 and 40),
  name text not null check (length(btrim(name)) between 1 and 120),
  seating_capacity int not null default 30 check (seating_capacity between 1 and 2000),
  updated_at timestamptz not null default now()
);

create table if not exists public.exam_timetable (
  exam_id text primary key check (length(btrim(exam_id)) between 1 and 80),
  subject_id text not null check (length(btrim(subject_id)) between 1 and 20),
  paper_name text not null default '' check (length(paper_name) <= 120),
  grade int not null check (grade between 7 and 11),
  exam_date text not null default '' check (length(exam_date) <= 20),
  start_time text not null default '' check (length(start_time) <= 10),
  end_time text not null default '' check (length(end_time) <= 10),
  venue_id text not null default '' check (length(venue_id) <= 40),
  invigilator_teacher_codes text[] not null default '{}'::text[],
  assigned_student_ids text[] not null default '{}'::text[],
  updated_at timestamptz not null default now()
);

create table if not exists public.timetable (
  slot_id text primary key check (length(btrim(slot_id)) between 1 and 60),
  teacher_code text not null check (length(btrim(teacher_code)) between 1 and 40),
  day text not null check (day in ('Mo', 'Tu', 'We', 'Th', 'Fr')),
  period int not null check (period between 0 and 9),
  entries jsonb not null default '[]'::jsonb check (jsonb_typeof(entries) = 'array'),
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (
  key text primary key check (length(btrim(key)) between 1 and 60),
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.calendar_events (
  event_id text primary key check (length(btrim(event_id)) between 1 and 80),
  title text not null check (length(btrim(title)) between 1 and 200),
  start_date text not null check (length(btrim(start_date)) between 4 and 20),
  end_date text not null default '' check (length(end_date) <= 20),
  all_day boolean not null default true,
  start_time text not null default '' check (length(start_time) <= 10),
  end_time text not null default '' check (length(end_time) <= 10),
  type text not null default 'Other event' check (length(type) <= 60),
  color text not null default '' check (length(color) <= 30),
  notes text not null default '' check (length(notes) <= 1000),
  holiday boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_log (
  id bigserial primary key,
  who text not null check (length(btrim(who)) between 1 and 80),
  role text not null default '' check (length(role) <= 60),
  kind text not null default 'other' check (length(kind) <= 40),
  text text not null check (length(btrim(text)) between 1 and 1000),
  created_at timestamptz not null default now()
);

-- Private columns live in separate admin-only tables so they can never reach the
-- public (anon) key, including through Realtime change broadcasts.
create table if not exists public.staff_private (
  teacher_code text primary key references public.staff (teacher_code) on delete cascade on update cascade,
  teacher_id text not null default '' check (length(teacher_id) <= 40)
);

create table if not exists public.student_private (
  student_id text primary key references public.students (student_id) on delete cascade on update cascade,
  birth_date text not null default '' check (length(birth_date) <= 20)
);

-- ============================================================================
-- 3. Indexes
-- ============================================================================
create index if not exists idx_students_class on public.students (class);
create index if not exists idx_students_grade on public.students (grade);
create index if not exists idx_assignments_teacher on public.teaching_assignments (teacher_code);
create index if not exists idx_assignments_subject_grade on public.teaching_assignments (subject_id, grade);
create index if not exists idx_timetable_teacher on public.timetable (teacher_code);
create index if not exists idx_exam_timetable_date on public.exam_timetable (exam_date);
create index if not exists idx_calendar_start on public.calendar_events (start_date);
create index if not exists idx_activity_log_created_at_desc on public.activity_log (created_at desc);

-- ============================================================================
-- 4. Updated_at Triggers
-- ============================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'staff', 'classes', 'subjects', 'students', 'teaching_assignments',
    'venues', 'exam_timetable', 'timetable', 'settings', 'calendar_events'
  ] loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I', t, t);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t, t
    );
  end loop;
end $$;

-- ============================================================================
-- 5. Public Views (omit BirthDate and TeacherID)
-- ============================================================================
create or replace view public.public_staff
with (security_invoker = true) as
select teacher_code, name, role, updated_at
from public.staff;

create or replace view public.public_students
with (security_invoker = true) as
select student_id, name, gender, class, grade, stream, intensive_english,
  enrolled_subjects, subject_override_notes, sport_house, club, nationality, props, updated_at
from public.students;

-- ============================================================================
-- 6. Auth & Teacher Verification Helpers
-- ============================================================================
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from auth.users u
    join public.admins a on lower(a.email) = lower(u.email)
    where u.id = auth.uid()
      and u.email is not null
      and u.email_confirmed_at is not null
  );
$$;

create or replace function public._verify_teacher(p_code text, p_pass text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if coalesce(btrim(p_code), '') = '' or coalesce(btrim(p_pass), '') = '' then
    return null;
  end if;
  select s.role into v_role
  from public.staff s
  join public.staff_private sp on sp.teacher_code = s.teacher_code
  where lower(s.teacher_code) = lower(btrim(p_code))
    and btrim(sp.teacher_id) <> ''
    and lower(btrim(sp.teacher_id)) = lower(btrim(p_pass));
  if v_role is null then
    return null;
  end if;
  if upper(v_role) not in ('TEACHER', 'TEACHER AL', 'COORDINATOR', 'HEAD OF IISM AL') then
    return null;
  end if;
  return v_role;
end;
$$;

create or replace function public.teacher_login(p_code text, p_pass text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return public._verify_teacher(p_code, p_pass) is not null;
end;
$$;

-- ============================================================================
-- 7. Teacher Security-Definer Write RPCs
-- ============================================================================
create or replace function public.teacher_upsert_assignment(
  p_code text,
  p_pass text,
  p_subject_id text,
  p_grade int,
  p_class text default '',
  p_group text default '',
  p_venue text default '',
  p_notes text default '',
  p_removed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_code text;
  v_class text := coalesce(btrim(p_class), '');
  v_group text := coalesce(btrim(p_group), '');
  v_aid text;
  v_row public.teaching_assignments;
begin
  v_role := public._verify_teacher(p_code, p_pass);
  if v_role is null then
    raise exception 'Invalid teacher code or TeacherID passcode';
  end if;

  select teacher_code into v_code
  from public.staff
  where lower(teacher_code) = lower(btrim(p_code));

  if not exists (select 1 from public.subjects where subject_id = p_subject_id) then
    raise exception 'Unknown subject %', p_subject_id;
  end if;

  v_aid := v_code || '|' || p_subject_id || '|' || p_grade::text || '|' || v_class || '|' || v_group;

  insert into public.teaching_assignments (
    assignment_id, teacher_code, subject_id, grade, class, group_code, venue, notes, removed
  ) values (
    v_aid, v_code, p_subject_id, p_grade, v_class, v_group,
    coalesce(btrim(p_venue), ''), coalesce(btrim(p_notes), ''), coalesce(p_removed, false)
  )
  on conflict (assignment_id) do update set
    venue = excluded.venue,
    notes = excluded.notes,
    removed = excluded.removed,
    updated_at = now()
  returning * into v_row;

  insert into public.activity_log (who, role, kind, text)
  values (
    v_code,
    v_role,
    'subjects',
    case when coalesce(p_removed, false)
      then format('Removed assignment %s (Grade %s %s)', p_subject_id, p_grade, coalesce(nullif(v_class, ''), nullif(v_group, ''), 'Whole grade'))
      else format('Saved assignment %s (Grade %s %s, venue %s)', p_subject_id, p_grade, coalesce(nullif(v_class, ''), nullif(v_group, ''), 'Whole grade'), coalesce(nullif(btrim(p_venue), ''), '-'))
    end
  );

  return jsonb_build_object(
    'AssignmentID', v_row.assignment_id,
    'TeacherCode', v_row.teacher_code,
    'SubjectID', v_row.subject_id,
    'Grade', v_row.grade,
    'Class', v_row.class,
    'Group', v_row.group_code,
    'Venue', v_row.venue,
    'Notes', v_row.notes,
    'removed', v_row.removed
  );
end;
$$;

create or replace function public.teacher_upsert_timetable_slot(
  p_code text,
  p_pass text,
  p_day text,
  p_period int,
  p_entries jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_code text;
  v_slot_id text;
  v_row public.timetable;
begin
  v_role := public._verify_teacher(p_code, p_pass);
  if v_role is null then
    raise exception 'Invalid teacher code or TeacherID passcode';
  end if;

  select teacher_code into v_code
  from public.staff
  where lower(teacher_code) = lower(btrim(p_code));

  if p_day not in ('Mo', 'Tu', 'We', 'Th', 'Fr') or p_period < 0 or p_period > 9 then
    raise exception 'Invalid timetable day or period';
  end if;

  v_slot_id := v_code || '|' || p_day || '|' || p_period::text;

  insert into public.timetable (slot_id, teacher_code, day, period, entries)
  values (v_slot_id, v_code, p_day, p_period, coalesce(p_entries, '[]'::jsonb))
  on conflict (slot_id) do update set
    entries = excluded.entries,
    updated_at = now()
  returning * into v_row;

  insert into public.activity_log (who, role, kind, text)
  values (v_code, v_role, 'timetable', format('Updated timetable slot %s P%s', p_day, p_period));

  return jsonb_build_object(
    'SlotID', v_row.slot_id,
    'TeacherCode', v_row.teacher_code,
    'Day', v_row.day,
    'Period', v_row.period,
    'Entries', v_row.entries
  );
end;
$$;

create or replace function public.teacher_update_student_subject(
  p_code text,
  p_pass text,
  p_student_id text,
  p_subject_name text,
  p_group_code text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_code text;
  v_stu public.students;
  v_subj_id text;
  v_allowed boolean := false;
  v_other_class_teacher boolean := false;
  v_existing_group text;
  v_new_map jsonb;
begin
  v_role := public._verify_teacher(p_code, p_pass);
  if v_role is null then
    raise exception 'Invalid teacher code or TeacherID passcode';
  end if;

  select teacher_code into v_code
  from public.staff
  where lower(teacher_code) = lower(btrim(p_code));

  select * into v_stu from public.students where student_id = p_student_id;
  if not found then
    raise exception 'Student % not found', p_student_id;
  end if;

  select subject_id into v_subj_id from public.subjects where name = p_subject_name;
  if v_subj_id is null then
    raise exception 'Unknown subject %', p_subject_name;
  end if;

  select exists (
    select 1 from public.teaching_assignments ta
    where ta.teacher_code = v_code
      and ta.subject_id = v_subj_id
      and ta.grade = v_stu.grade
      and ta.removed = false
      and (
        ta.class = v_stu.class
        or (ta.class = '' and (ta.group_code = 'ALL' or ta.group_code <> ''))
      )
  ) into v_allowed;

  if not v_allowed then
    raise exception 'You are not assigned to teach % for Grade % class %', p_subject_name, v_stu.grade, v_stu.class;
  end if;

  if v_stu.intensive_english and v_stu.grade between 7 and 9 and p_subject_name in (
    'History', 'Arabic Foreign Language', 'Islamic History',
    'English First Language', 'English Second Language'
  ) then
    raise exception 'Student is locked for % due to Intensive English', p_subject_name;
  end if;

  select exists (
    select 1 from public.teaching_assignments ta
    where ta.subject_id = v_subj_id
      and ta.grade = v_stu.grade
      and ta.class = v_stu.class
      and ta.teacher_code <> v_code
      and ta.removed = false
  ) into v_other_class_teacher;

  if v_other_class_teacher then
    raise exception 'Class % is taught by another teacher for %', v_stu.class, p_subject_name;
  end if;

  v_existing_group := v_stu.enrolled_subjects ->> p_subject_name;
  if coalesce(btrim(p_group_code), '') <> '' then
    if v_existing_group is not null and v_existing_group <> '' and v_existing_group <> btrim(p_group_code) then
      if not exists (
        select 1 from public.teaching_assignments ta
        where ta.teacher_code = v_code
          and ta.subject_id = v_subj_id
          and ta.grade = v_stu.grade
          and ta.removed = false
          and ta.group_code = v_existing_group
      ) then
        raise exception 'Student is already enrolled in group % for %', v_existing_group, p_subject_name;
      end if;
    end if;
    v_new_map := jsonb_set(coalesce(v_stu.enrolled_subjects, '{}'::jsonb), array[p_subject_name], to_jsonb(btrim(p_group_code)), true);
  else
    v_new_map := coalesce(v_stu.enrolled_subjects, '{}'::jsonb) - p_subject_name;
  end if;

  update public.students
  set enrolled_subjects = v_new_map,
      updated_at = now()
  where student_id = p_student_id;

  insert into public.activity_log (who, role, kind, text)
  values (
    v_code,
    v_role,
    'enrolments',
    case when coalesce(btrim(p_group_code), '') = ''
      then format('Unenrolled %s from %s', p_student_id, p_subject_name)
      else format('Enrolled %s in %s (%s)', p_student_id, p_subject_name, btrim(p_group_code))
    end
  );

  return v_new_map;
end;
$$;

create or replace function public.teacher_log_activity(
  p_code text,
  p_pass text,
  p_kind text,
  p_text text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_code text;
begin
  v_role := public._verify_teacher(p_code, p_pass);
  if v_role is null then
    raise exception 'Invalid teacher code or TeacherID passcode';
  end if;
  select teacher_code into v_code
  from public.staff
  where lower(teacher_code) = lower(btrim(p_code));

  insert into public.activity_log (who, role, kind, text)
  values (v_code, v_role, coalesce(nullif(btrim(p_kind), ''), 'other'), left(btrim(p_text), 1000));
end;
$$;

-- ============================================================================
-- 8. Row Level Security & Column-Level Grants
-- ============================================================================
alter table public.admins enable row level security;
alter table public.staff enable row level security;
alter table public.classes enable row level security;
alter table public.subjects enable row level security;
alter table public.students enable row level security;
alter table public.teaching_assignments enable row level security;
alter table public.venues enable row level security;
alter table public.exam_timetable enable row level security;
alter table public.timetable enable row level security;
alter table public.settings enable row level security;
alter table public.calendar_events enable row level security;
alter table public.activity_log enable row level security;
alter table public.staff_private enable row level security;
alter table public.student_private enable row level security;

-- Revoke broad access first, then grant safe public read columns
revoke all on public.admins, public.staff_private, public.student_private from anon, authenticated;
revoke all on public.activity_log from anon;
revoke all on public.public_staff, public.public_students from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on
  public.staff, public.classes, public.subjects, public.students, public.teaching_assignments,
  public.venues, public.exam_timetable, public.timetable, public.settings, public.calendar_events
  from anon;

grant select on public.staff, public.students, public.public_staff, public.public_students,
  public.classes, public.subjects, public.teaching_assignments,
  public.venues, public.exam_timetable, public.timetable, public.settings, public.calendar_events
  to anon, authenticated;

grant all on public.admins, public.staff_private, public.student_private, public.staff, public.classes,
  public.subjects, public.students, public.teaching_assignments, public.venues, public.exam_timetable,
  public.timetable, public.settings, public.calendar_events, public.activity_log to authenticated;
grant usage, select on sequence public.activity_log_id_seq to authenticated;

revoke execute on function public._verify_teacher(text, text) from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.teacher_login(text, text) to anon, authenticated;
grant execute on function public.teacher_upsert_assignment(text, text, text, int, text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.teacher_upsert_timetable_slot(text, text, text, int, jsonb) to anon, authenticated;
grant execute on function public.teacher_update_student_subject(text, text, text, text, text) to anon, authenticated;
grant execute on function public.teacher_log_activity(text, text, text, text) to anon, authenticated;

-- Admins table policies
drop policy if exists admins_admin_all on public.admins;
create policy admins_admin_all on public.admins
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Private tables: admin only
drop policy if exists staff_private_admin_all on public.staff_private;
create policy staff_private_admin_all on public.staff_private
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists student_private_admin_all on public.student_private;
create policy student_private_admin_all on public.student_private
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Public read + Admin write policies
do $$
declare
  t text;
begin
  foreach t in array array[
    'staff', 'classes', 'subjects', 'students', 'teaching_assignments',
    'venues', 'exam_timetable', 'timetable', 'settings', 'calendar_events'
  ] loop
    execute format('drop policy if exists %I_public_read on public.%I', t, t);
    execute format('create policy %I_public_read on public.%I for select to anon, authenticated using (true)', t, t);
    execute format('drop policy if exists %I_admin_write on public.%I', t, t);
    execute format('create policy %I_admin_write on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

-- Activity log policies (admin read/insert/delete only; no updates; teachers insert via security definer RPC)
drop policy if exists activity_log_admin_select on public.activity_log;
create policy activity_log_admin_select on public.activity_log
  for select to authenticated
  using (public.is_admin());

drop policy if exists activity_log_admin_insert on public.activity_log;
create policy activity_log_admin_insert on public.activity_log
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists activity_log_admin_delete on public.activity_log;
create policy activity_log_admin_delete on public.activity_log
  for delete to authenticated
  using (public.is_admin());

-- ============================================================================
-- PRIVACY NOTE
-- ============================================================================
-- Birth dates and TeacherID passcodes are stored in student_private and staff_private,
-- which only the admin can read or write. Public visitors (and Realtime broadcasts)
-- never see them. Student and staff names, classes and subjects are public so that
-- timetables and name lists can be viewed without signing in.
-- To make student records admin-only as well:
--   drop policy if exists students_public_read on public.students;
--   create policy students_admin_read on public.students for select to authenticated using (public.is_admin());

-- ============================================================================
-- 9. Realtime Publication (active daily tables only to conserve Free plan quota)
-- ============================================================================
do $$
declare
  t text;
begin
  foreach t in array array['students', 'teaching_assignments', 'timetable', 'exam_timetable'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ============================================================================
-- 10. Admin Email Seed (REPLACE WITH YOUR REAL ADMIN GMAIL)
-- ============================================================================
insert into public.admins (email)
values ('your-admin-email@gmail.com')
on conflict (email) do nothing;
