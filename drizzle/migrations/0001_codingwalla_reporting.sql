
create or replace function public.my_institution()
returns uuid language sql stable security definer set search_path = public as $$
  select institution_id from public.profiles where id = auth.uid() and is_active
$$;

create view public.v_students with (security_invoker = true) as
select s.*, p.full_name, p.email, p.is_active,
  d.name as department_name, c.name as course_name, sem.number as semester_number, sec.name as section_name
from public.students s
join public.profiles p on p.id = s.user_id
left join public.departments d on d.id = s.department_id
left join public.courses c on c.id = s.course_id
left join public.semesters sem on sem.id = s.semester_id
left join public.sections sec on sec.id = s.section_id;

create view public.v_teachers with (security_invoker = true) as
select t.*, p.full_name, p.email, p.is_active, d.name as department_name
from public.teachers t
join public.profiles p on p.id = t.user_id
left join public.departments d on d.id = t.department_id;

create view public.v_attendance_sessions with (security_invoker = true) as
select a.id, a.institution_id, a.date, a.section_id, a.subject_id, a.teacher_id,
  sub.name as subject_name, sec.name as section_name, sem.number as semester_number,
  c.id as course_id, c.name as course_name, c.department_id, p.full_name as teacher_name,
  count(r.id) filter (where r.status <> 'leave')::int as total_marked,
  count(r.id) filter (where r.status = 'present')::int as present_count,
  count(r.id) filter (where r.status = 'absent')::int as absent_count
from public.attendance a
join public.subjects sub on sub.id = a.subject_id
join public.sections sec on sec.id = a.section_id
join public.semesters sem on sem.id = sec.semester_id
join public.courses c on c.id = sem.course_id
left join public.teachers t on t.id = a.teacher_id
left join public.profiles p on p.id = t.user_id
left join public.attendance_records r on r.attendance_id = a.id
group by a.id, sub.name, sec.name, sem.number, c.id, c.name, c.department_id, p.full_name;

create view public.v_student_attendance_overall with (security_invoker = true) as
select s.id as student_id, s.institution_id, s.section_id, s.department_id, s.enrollment_no, p.full_name,
  d.name as department_name, sec.name as section_name,
  count(r.id) filter (where r.status <> 'leave')::int as total_classes,
  count(r.id) filter (where r.status = 'present')::int as present_classes,
  case when count(r.id) filter (where r.status <> 'leave') = 0 then null
       else round(100.0 * count(r.id) filter (where r.status = 'present') / count(r.id) filter (where r.status <> 'leave')) end as percent
from public.students s
join public.profiles p on p.id = s.user_id
left join public.departments d on d.id = s.department_id
left join public.sections sec on sec.id = s.section_id
left join public.attendance_records r on r.student_id = s.id
where s.status = 'active'
group by s.id, p.full_name, d.name, sec.name;

create view public.v_assignment_overview with (security_invoker = true) as
select a.*, sub.name as subject_name, sec.name as section_name, sem.number as semester_number, c.name as course_name,
  p.full_name as teacher_name,
  (select count(*)::int from public.assignment_submissions s where s.assignment_id = a.id) as submissions,
  (select count(*)::int from public.assignment_submissions s where s.assignment_id = a.id and s.marks is not null) as graded,
  (select count(*)::int from public.students st where st.section_id = a.section_id and st.status = 'active') as class_size
from public.assignments a
join public.subjects sub on sub.id = a.subject_id
join public.sections sec on sec.id = a.section_id
join public.semesters sem on sem.id = sec.semester_id
join public.courses c on c.id = sem.course_id
join public.teachers t on t.id = a.teacher_id
join public.profiles p on p.id = t.user_id;

create view public.v_fee_dues with (security_invoker = true) as
select f.institution_id, f.student_id, f.fee_structure_id, f.name, f.amount, f.due_date, f.paid,
  greatest(f.amount - f.paid, 0) as balance, p.full_name, s.enrollment_no, s.department_id, s.course_id
from public.v_student_fees f
join public.students s on s.id = f.student_id
join public.profiles p on p.id = s.user_id;

create view public.v_fee_totals with (security_invoker = true) as
select institution_id, sum(amount)::numeric as total_due, sum(least(paid, amount))::numeric as total_paid,
  sum(balance)::numeric as pending, count(*) filter (where balance > 0)::int as pending_count
from public.v_fee_dues group by institution_id;

grant select on public.v_students, public.v_teachers, public.v_attendance_sessions, public.v_student_attendance_overall,
  public.v_assignment_overview, public.v_fee_dues, public.v_fee_totals to authenticated, service_role;

create or replace function public.report_attendance(_from date, _to date, _department uuid, _course uuid)
returns table (month date, present bigint, total bigint) language sql stable set search_path = public as $$
  select date_trunc('month', v.date)::date, sum(v.present_count), sum(v.total_marked)
  from public.v_attendance_sessions v
  where v.date between _from and _to
    and (_department is null or v.department_id = _department)
    and (_course is null or v.course_id = _course)
  group by 1 order by 1
$$;

create or replace function public.report_fees(_from date, _to date, _department uuid, _course uuid)
returns table (month date, collected numeric) language sql stable set search_path = public as $$
  select date_trunc('month', p.paid_at)::date, sum(p.amount)
  from public.fee_payments p join public.students s on s.id = p.student_id
  where p.status = 'paid' and p.paid_at::date between _from and _to
    and (_department is null or s.department_id = _department)
    and (_course is null or s.course_id = _course)
  group by 1 order by 1
$$;

create or replace function public.report_enrollment(_department uuid, _course uuid)
returns table (name text, students bigint) language sql stable set search_path = public as $$
  select d.name, count(s.id)
  from public.departments d
  left join public.students s on s.department_id = d.id and s.status = 'active' and (_course is null or s.course_id = _course)
  where (_department is null or d.id = _department)
  group by d.name order by d.name
$$;

create or replace function public.report_performance(_department uuid, _course uuid)
returns table (subject_name text, average_percent numeric, results bigint) language sql stable set search_path = public as $$
  select sub.name, round(avg(r.marks * 100.0 / nullif(e.max_marks, 0)), 1), count(r.id)
  from public.examination_results r
  join public.examinations e on e.id = r.examination_id
  join public.subjects sub on sub.id = e.subject_id
  join public.semesters sem on sem.id = sub.semester_id
  join public.courses c on c.id = sem.course_id
  where (_department is null or c.department_id = _department) and (_course is null or c.id = _course)
  group by sub.name order by sub.name
$$;

create or replace function public.report_semesters(_department uuid, _course uuid)
returns table (semester integer, average_percent numeric, pass_percent numeric) language sql stable set search_path = public as $$
  select sem.number, round(avg(r.marks * 100.0 / nullif(e.max_marks, 0)), 1),
    round(100.0 * count(*) filter (where r.marks * 100.0 / nullif(e.max_marks, 0) >= 40) / nullif(count(*), 0), 1)
  from public.examination_results r
  join public.examinations e on e.id = r.examination_id
  join public.subjects sub on sub.id = e.subject_id
  join public.semesters sem on sem.id = sub.semester_id
  join public.courses c on c.id = sem.course_id
  where (_department is null or c.department_id = _department) and (_course is null or c.id = _course)
  group by sem.number order by sem.number
$$;

create or replace function public.report_assignments(_department uuid, _course uuid)
returns table (subject_name text, expected bigint, submitted bigint) language sql stable set search_path = public as $$
  select v.subject_name, sum(v.class_size), sum(v.submissions)
  from public.v_assignment_overview v
  join public.sections sec on sec.id = v.section_id
  join public.semesters sem on sem.id = sec.semester_id
  join public.courses c on c.id = sem.course_id
  where v.status = 'published'
    and (_department is null or c.department_id = _department) and (_course is null or c.id = _course)
  group by v.subject_name order by v.subject_name
$$;

create or replace function public.report_top_students(_department uuid, _course uuid)
returns table (full_name text, enrollment_no text, average_percent numeric) language sql stable set search_path = public as $$
  select p.full_name, s.enrollment_no, round(avg(r.marks * 100.0 / nullif(e.max_marks, 0)), 1)
  from public.examination_results r
  join public.examinations e on e.id = r.examination_id
  join public.students s on s.id = r.student_id
  join public.profiles p on p.id = s.user_id
  where (_department is null or s.department_id = _department) and (_course is null or s.course_id = _course)
  group by p.full_name, s.enrollment_no order by 3 desc nulls last limit 10
$$;

create or replace function public.report_department_attendance()
returns table (name text, percent numeric) language sql stable set search_path = public as $$
  select d.name, round(100.0 * sum(v.present_count) / nullif(sum(v.total_marked), 0), 1)
  from public.departments d
  left join public.v_attendance_sessions v on v.department_id = d.id
  group by d.name order by d.name
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
