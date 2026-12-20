
create view public.v_student_performance with (security_invoker = true) as
select a.student_id, a.institution_id, a.section_id, a.department_id, a.enrollment_no, a.full_name, a.department_name, a.section_name,
  a.total_classes, a.present_classes, a.percent as attendance_percent,
  (select round(avg(r.marks * 100.0 / nullif(e.max_marks, 0)), 1)
     from public.examination_results r join public.examinations e on e.id = r.examination_id
     where r.student_id = a.student_id) as exam_percent,
  (select round(avg(s.marks * 100.0 / nullif(asg.max_marks, 0)), 1)
     from public.assignment_submissions s join public.assignments asg on asg.id = s.assignment_id
     where s.student_id = a.student_id and s.marks is not null) as assignment_percent
from public.v_student_attendance_overall a;
grant select on public.v_student_performance to authenticated, service_role;
