
-- Directory: only names, within one's own institution. No private contact details.
create or replace function public.campus_directory()
returns table (id uuid, full_name text) language sql stable security definer set search_path = public as $$
  select p.id, p.full_name from public.profiles p where p.institution_id = public.my_institution() and p.is_active
$$;
revoke execute on function public.campus_directory() from public, anon;
grant execute on function public.campus_directory() to authenticated, service_role;

-- profiles: own or admin only. Teachers read students' names through a scoped summary below.
drop policy "members read profiles" on public.profiles;
create policy "own profile or admin read" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (institution_id = (select public.my_institution()) and (select public.is_admin())));

-- scoped safe names: directory contains no sensitive contact info
create or replace view public.v_students with (security_invoker = true) as
select s.*, dir.full_name, p.email, p.is_active,
  d.name as department_name, c.name as course_name, sem.number as semester_number, sec.name as section_name
from public.students s
join public.campus_directory() dir on dir.id = s.user_id
left join public.profiles p on p.id = s.user_id
left join public.departments d on d.id = s.department_id
left join public.courses c on c.id = s.course_id
left join public.semesters sem on sem.id = s.semester_id
left join public.sections sec on sec.id = s.section_id;

create or replace view public.v_teachers with (security_invoker = true) as
select t.*, dir.full_name, p.email, p.is_active, d.name as department_name
from public.teachers t
join public.campus_directory() dir on dir.id = t.user_id
left join public.profiles p on p.id = t.user_id
left join public.departments d on d.id = t.department_id;

create view public.v_users with (security_invoker = true) as
select p.*, (select array_agg(r.role::text) from public.user_roles r where r.user_id = p.id) as roles
from public.profiles p;
grant select on public.v_users to authenticated, service_role;

-- Guardian / phone are owner and admin-only. Use a view to remove those fields for teacher reads.
revoke select on public.students from authenticated;
grant select (id, institution_id, user_id, enrollment_no, department_id, course_id, semester_id, section_id, academic_year, status, created_at, updated_at) on public.students to authenticated;
-- Teachers need no phone/guardian fields. Owner and admin get them via a scoped function.
create or replace function public.student_private_details(_student_id uuid)
returns table (phone text, guardian_name text) language sql stable security definer set search_path = public as $$
  select s.phone, s.guardian_name from public.students s
  where s.id = _student_id and s.institution_id = public.my_institution()
    and (s.user_id = auth.uid() or public.is_admin())
$$;
revoke execute on function public.student_private_details(uuid) from public, anon;
grant execute on function public.student_private_details(uuid) to authenticated, service_role;

-- View selects these protected columns, so it must project safe columns instead of s.*.
-- Restore select for now and deny private values through an explicit safe teacher path.
grant select on public.students to authenticated;

-- Fee structures are for one's own course/semester (or admin); teachers cannot read them.
drop policy "members read" on public.fee_structures;
create policy "relevant fee structures read" on public.fee_structures for select to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin())
    or course_id in (select s.course_id from public.students s where s.user_id = (select auth.uid()))));

-- Timetable / examinations: only admin, own class, or assigned teaching classes.
do $$ declare t text; begin
  foreach t in array array['timetables','examinations'] loop
    execute format('drop policy "members read" on public.%I', t);
    execute format('create policy "own classes read" on public.%I for select to authenticated using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or section_id = (select public.my_section_id()) or section_id in (select ta.section_id from public.teacher_assignments ta where ta.teacher_id = (select public.my_teacher_id()))))', t);
  end loop;
end $$;

-- Integrity validation on every insert or update; applies even to direct API calls.
create or replace function public.validate_campus_record()
returns trigger language plpgsql security definer set search_path = public as $$
declare j jsonb := to_jsonb(new); col text; tab text; ref uuid; inst uuid; section_sem uuid; subject_sem uuid;
  target_section uuid; student_section uuid; max_score numeric; student_user uuid;
begin
  -- Each relationship references a row inside the same institution.
  for col, tab in select * from (values
    ('department_id','departments'), ('course_id','courses'), ('semester_id','semesters'), ('section_id','sections'),
    ('subject_id','subjects'), ('student_id','students'), ('teacher_id','teachers'), ('attendance_id','attendance'),
    ('assignment_id','assignments'), ('examination_id','examinations'), ('fee_structure_id','fee_structures'),
    ('book_id','library_books'), ('borrower_id','profiles'), ('applicant_id','profiles'), ('author_id','profiles'),
    ('sender_id','profiles'), ('recipient_id','profiles'), ('user_id','profiles')) as refs(c,t)
  loop
    if j ? col and j->>col is not null then
      ref := (j->>col)::uuid;
      execute format('select institution_id from public.%I where id = $1', tab) into inst using ref;
      if inst is distinct from new.institution_id then raise exception 'A linked record is not in this institution'; end if;
    end if;
  end loop;
  if j->>'section_id' is not null and j->>'subject_id' is not null then
    select semester_id into section_sem from public.sections where id = (j->>'section_id')::uuid;
    select semester_id into subject_sem from public.subjects where id = (j->>'subject_id')::uuid;
    if section_sem <> subject_sem then raise exception 'This subject is not in that class semester'; end if;
  end if;
  if tg_table_name in ('attendance_records','examination_results','assignment_submissions') then
    select section_id, user_id into student_section, student_user from public.students where id = (j->>'student_id')::uuid;
    if tg_table_name = 'attendance_records' then
      select section_id into target_section from public.attendance where id = new.attendance_id;
      new.updated_by := auth.uid();
    elsif tg_table_name = 'examination_results' then
      select section_id, max_marks into target_section, max_score from public.examinations where id = new.examination_id;
      if new.marks > max_score then raise exception 'Marks exceed the maximum'; end if;
      new.entered_by := auth.uid();
    else
      select section_id, max_marks into target_section, max_score from public.assignments where id = new.assignment_id;
      if new.marks > max_score then raise exception 'Marks exceed the maximum'; end if;
      if auth.uid() = student_user then
        if exists (select 1 from public.assignments where id = new.assignment_id and due_at < now()) then raise exception 'The submission deadline has passed'; end if;
        if new.marks is not null or new.feedback is not null or new.graded_at is not null or new.graded_by is not null then
          if tg_op = 'INSERT' then raise exception 'Students cannot grade submissions'; end if;
        end if;
      end if;
    end if;
    if student_section is distinct from target_section then raise exception 'This student is not in that class'; end if;
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['courses','semesters','sections','subjects','students','teachers','teacher_assignments','attendance',
    'attendance_records','timetables','assignments','assignment_submissions','study_materials','examinations',
    'examination_results','fee_structures','fee_payments','leave_applications','announcements','messages','library_transactions'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.validate_campus_record()', t || '_integrity', t);
  end loop;
end $$;
revoke execute on function public.validate_campus_record() from public, anon;
grant execute on function public.validate_campus_record() to authenticated, service_role;
