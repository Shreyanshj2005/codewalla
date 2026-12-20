
create type public.app_role as enum ('admin', 'teacher', 'student');

-- ============ TABLES ============
create table public.institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text,
  address text,
  contact_email text,
  academic_year text not null default '2026-27',
  attendance_threshold integer not null default 75 check (attendance_threshold between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  full_name text not null,
  email text not null,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_institution_idx on public.profiles (institution_id, full_name);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);

-- helper functions (need profiles / user_roles)
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin')
$$;
create or replace function public.my_institution()
returns uuid language sql stable security definer set search_path = public as $$
  select institution_id from public.profiles where id = auth.uid()
$$;

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  name text not null,
  code text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, code)
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  name text not null,
  code text not null,
  duration_semesters integer not null default 8 check (duration_semesters between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, code)
);
create index courses_department_idx on public.courses (department_id);

create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  number integer not null check (number between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, number)
);
create index semesters_institution_idx on public.semesters (institution_id);

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (semester_id, name)
);
create index sections_institution_idx on public.sections (institution_id);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  name text not null,
  code text not null,
  credits integer not null default 4 check (credits between 0 and 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, code)
);
create index subjects_semester_idx on public.subjects (semester_id);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  enrollment_no text not null,
  department_id uuid references public.departments(id) on delete set null,
  course_id uuid references public.courses(id) on delete set null,
  semester_id uuid references public.semesters(id) on delete set null,
  section_id uuid references public.sections(id) on delete set null,
  academic_year text not null default '2026-27',
  phone text,
  guardian_name text,
  status text not null default 'active' check (status in ('active','inactive','graduated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, enrollment_no)
);
create index students_section_idx on public.students (section_id);
create index students_course_idx on public.students (course_id);
create index students_department_idx on public.students (department_id);
create index students_semester_idx on public.students (semester_id);

create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  employee_no text not null,
  department_id uuid references public.departments(id) on delete set null,
  designation text,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, employee_no)
);
create index teachers_department_idx on public.teachers (department_id);

create table public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  semester_id uuid references public.semesters(id) on delete set null,
  section_id uuid references public.sections(id) on delete set null,
  academic_year text not null,
  status text not null default 'active' check (status in ('active','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index student_enrollments_student_idx on public.student_enrollments (student_id, created_at desc);
create index student_enrollments_institution_idx on public.student_enrollments (institution_id);

create table public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  section_id uuid not null references public.sections(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, subject_id, section_id)
);
create index teacher_assignments_section_idx on public.teacher_assignments (section_id);
create index teacher_assignments_subject_idx on public.teacher_assignments (subject_id);
create index teacher_assignments_institution_idx on public.teacher_assignments (institution_id);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  section_id uuid not null references public.sections(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  teacher_id uuid references public.teachers(id) on delete set null,
  date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (section_id, subject_id, date)
);
create index attendance_teacher_idx on public.attendance (teacher_id, date desc);
create index attendance_subject_idx on public.attendance (subject_id);
create index attendance_institution_idx on public.attendance (institution_id, date desc);

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  attendance_id uuid not null references public.attendance(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null check (status in ('present','absent','leave')),
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (attendance_id, student_id)
);
create index attendance_records_student_idx on public.attendance_records (student_id);
create index attendance_records_institution_idx on public.attendance_records (institution_id);

create table public.timetables (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  section_id uuid not null references public.sections(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  teacher_id uuid references public.teachers(id) on delete set null,
  day_of_week integer not null check (day_of_week between 1 and 7),
  start_time time not null,
  end_time time not null,
  room text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index timetables_section_idx on public.timetables (section_id, day_of_week, start_time);
create index timetables_teacher_idx on public.timetables (teacher_id, day_of_week, start_time);
create index timetables_subject_idx on public.timetables (subject_id);
create index timetables_institution_idx on public.timetables (institution_id);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  section_id uuid not null references public.sections(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  title text not null,
  description text,
  due_at timestamptz not null,
  max_marks integer not null default 100 check (max_marks > 0),
  status text not null default 'published' check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assignments_section_idx on public.assignments (section_id, due_at desc);
create index assignments_teacher_idx on public.assignments (teacher_id, due_at desc);
create index assignments_subject_idx on public.assignments (subject_id);
create index assignments_institution_idx on public.assignments (institution_id, created_at desc);

create table public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  file_path text,
  file_name text,
  notes text,
  submitted_at timestamptz not null default now(),
  marks numeric(6,2) check (marks is null or marks >= 0),
  feedback text,
  graded_at timestamptz,
  graded_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);
create index assignment_submissions_student_idx on public.assignment_submissions (student_id);
create index assignment_submissions_institution_idx on public.assignment_submissions (institution_id);

create table public.study_materials (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  section_id uuid references public.sections(id) on delete cascade,
  teacher_id uuid references public.teachers(id) on delete set null,
  title text not null,
  description text,
  file_path text not null,
  file_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index study_materials_subject_idx on public.study_materials (subject_id, created_at desc);
create index study_materials_teacher_idx on public.study_materials (teacher_id);
create index study_materials_section_idx on public.study_materials (section_id);
create index study_materials_institution_idx on public.study_materials (institution_id);

create table public.examinations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  name text not null,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  section_id uuid not null references public.sections(id) on delete cascade,
  exam_date date not null,
  start_time time,
  duration_minutes integer not null default 180 check (duration_minutes > 0),
  max_marks integer not null default 100 check (max_marks > 0),
  room text,
  results_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index examinations_section_idx on public.examinations (section_id, exam_date);
create index examinations_subject_idx on public.examinations (subject_id);
create index examinations_institution_idx on public.examinations (institution_id, exam_date);

create table public.examination_results (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  examination_id uuid not null references public.examinations(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  marks numeric(6,2) not null check (marks >= 0),
  grade text,
  remarks text,
  entered_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (examination_id, student_id)
);
create index examination_results_student_idx on public.examination_results (student_id);
create index examination_results_institution_idx on public.examination_results (institution_id);

create table public.fee_structures (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid references public.semesters(id) on delete cascade,
  name text not null,
  amount numeric(12,2) not null check (amount > 0),
  due_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fee_structures_course_idx on public.fee_structures (course_id);
create index fee_structures_semester_idx on public.fee_structures (semester_id);
create index fee_structures_institution_idx on public.fee_structures (institution_id);

create table public.fee_payments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  fee_structure_id uuid not null references public.fee_structures(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'paid' check (status in ('pending','paid','failed')),
  method text not null default 'cash' check (method in ('cash','bank_transfer','cheque','upi','card','online')),
  reference text,
  paid_at timestamptz not null default now(),
  recorded_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fee_payments_student_idx on public.fee_payments (student_id, paid_at desc);
create index fee_payments_structure_idx on public.fee_payments (fee_structure_id);
create index fee_payments_institution_idx on public.fee_payments (institution_id, paid_at desc);

create table public.leave_applications (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  applicant_role public.app_role not null,
  from_date date not null,
  to_date date not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (to_date >= from_date)
);
create index leave_applications_applicant_idx on public.leave_applications (applicant_id, created_at desc);
create index leave_applications_institution_idx on public.leave_applications (institution_id, created_at desc);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  title text not null,
  body text not null,
  audience text not null default 'all' check (audience in ('all','students','teachers')),
  author_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_institution_idx on public.announcements (institution_id, created_at desc);
create index announcements_author_idx on public.announcements (author_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  type text not null,
  link text,
  ref_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_institution_idx on public.notifications (institution_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index messages_recipient_idx on public.messages (recipient_id, created_at desc);
create index messages_sender_idx on public.messages (sender_id, created_at desc);
create index messages_institution_idx on public.messages (institution_id);

create table public.library_books (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  title text not null,
  author text not null,
  isbn text,
  category text,
  total_copies integer not null default 1 check (total_copies >= 0),
  available_copies integer not null default 1 check (available_copies >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index library_books_institution_idx on public.library_books (institution_id, title);

create table public.library_transactions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  book_id uuid not null references public.library_books(id) on delete cascade,
  borrower_id uuid not null references public.profiles(id) on delete cascade,
  issued_at date not null default current_date,
  due_at date not null,
  returned_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index library_transactions_borrower_idx on public.library_transactions (borrower_id, issued_at desc);
create index library_transactions_book_idx on public.library_transactions (book_id);
create index library_transactions_institution_idx on public.library_transactions (institution_id);

create table public.placements (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null default public.my_institution() references public.institutions(id) on delete cascade,
  company text not null,
  role text not null,
  type text not null default 'job' check (type in ('job','internship')),
  description text,
  package text,
  location text,
  deadline date not null,
  apply_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index placements_institution_idx on public.placements (institution_id, deadline);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index audit_logs_institution_idx on public.audit_logs (institution_id, created_at desc);

-- ============ MORE HELPERS ============
create or replace function public.my_student_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.students where user_id = auth.uid()
$$;
create or replace function public.my_teacher_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.teachers where user_id = auth.uid()
$$;
create or replace function public.my_section_id()
returns uuid language sql stable security definer set search_path = public as $$
  select section_id from public.students where user_id = auth.uid()
$$;
create or replace function public.my_semester_id()
returns uuid language sql stable security definer set search_path = public as $$
  select semester_id from public.students where user_id = auth.uid()
$$;
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

-- ============ GRANTS ============
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
revoke insert, update, delete on public.user_roles from authenticated;
revoke insert, update, delete on public.audit_logs from authenticated;
revoke insert, update, delete on public.student_enrollments from authenticated;
revoke insert on public.notifications from authenticated;
revoke insert, delete on public.profiles from authenticated;
revoke insert, delete on public.institutions from authenticated;

-- ============ RLS ============
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;

  -- shared reference data: everyone in the institution reads, admins write
  foreach t in array array['departments','courses','semesters','sections','subjects','teachers','teacher_assignments','timetables','examinations','fee_structures','library_books','placements'] loop
    execute format('create policy "members read" on public.%I for select to authenticated using (institution_id = (select public.my_institution()))', t);
    execute format('create policy "admins insert" on public.%I for insert to authenticated with check (institution_id = (select public.my_institution()) and (select public.is_admin()))', t);
    execute format('create policy "admins update" on public.%I for update to authenticated using (institution_id = (select public.my_institution()) and (select public.is_admin())) with check (institution_id = (select public.my_institution()) and (select public.is_admin()))', t);
    execute format('create policy "admins delete" on public.%I for delete to authenticated using (institution_id = (select public.my_institution()) and (select public.is_admin()))', t);
  end loop;
end $$;

-- institutions
create policy "members read own institution" on public.institutions for select to authenticated
  using (id = (select public.my_institution()));
create policy "admins update own institution" on public.institutions for update to authenticated
  using (id = (select public.my_institution()) and (select public.is_admin()))
  with check (id = (select public.my_institution()) and (select public.is_admin()));

-- profiles
create policy "members read profiles" on public.profiles for select to authenticated
  using (institution_id = (select public.my_institution()));
create policy "self or admin update profile" on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (institution_id = (select public.my_institution()) and (select public.is_admin())))
  with check (id = (select auth.uid()) or (institution_id = (select public.my_institution()) and (select public.is_admin())));

-- user_roles
create policy "own role or admin reads" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or ((select public.is_admin()) and user_id in (select p.id from public.profiles p where p.institution_id = (select public.my_institution()))));

-- students
create policy "students read" on public.students for select to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or user_id = (select auth.uid())
    or section_id in (select ta.section_id from public.teacher_assignments ta where ta.teacher_id = (select public.my_teacher_id()))
  ));
create policy "admins insert students" on public.students for insert to authenticated
  with check (institution_id = (select public.my_institution()) and (select public.is_admin()));
create policy "admins update students" on public.students for update to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()))
  with check (institution_id = (select public.my_institution()) and (select public.is_admin()));
create policy "admins delete students" on public.students for delete to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()));

-- student_enrollments
create policy "enrollment history read" on public.student_enrollments for select to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or student_id = (select public.my_student_id())));

-- attendance
create policy "attendance read" on public.attendance for select to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin()) or teacher_id = (select public.my_teacher_id()) or section_id = (select public.my_section_id())));
create policy "attendance insert" on public.attendance for insert to authenticated
  with check (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or (teacher_id = (select public.my_teacher_id()) and exists (
      select 1 from public.teacher_assignments ta
      where ta.teacher_id = attendance.teacher_id and ta.subject_id = attendance.subject_id and ta.section_id = attendance.section_id))));
create policy "attendance update" on public.attendance for update to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or teacher_id = (select public.my_teacher_id())))
  with check (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or (teacher_id = (select public.my_teacher_id()) and exists (
      select 1 from public.teacher_assignments ta
      where ta.teacher_id = attendance.teacher_id and ta.subject_id = attendance.subject_id and ta.section_id = attendance.section_id))));
create policy "attendance delete" on public.attendance for delete to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()));

-- attendance_records
create policy "attendance records read" on public.attendance_records for select to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or student_id = (select public.my_student_id())
    or attendance_id in (select a.id from public.attendance a where a.teacher_id = (select public.my_teacher_id()))));
create policy "attendance records insert" on public.attendance_records for insert to authenticated
  with check (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or attendance_id in (select a.id from public.attendance a where a.teacher_id = (select public.my_teacher_id()))));
create policy "attendance records update" on public.attendance_records for update to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or attendance_id in (select a.id from public.attendance a where a.teacher_id = (select public.my_teacher_id()))))
  with check (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or attendance_id in (select a.id from public.attendance a where a.teacher_id = (select public.my_teacher_id()))));
create policy "attendance records delete" on public.attendance_records for delete to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()));

-- assignments
create policy "assignments read" on public.assignments for select to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or teacher_id = (select public.my_teacher_id())
    or (status = 'published' and section_id = (select public.my_section_id()))));
create policy "assignments insert" on public.assignments for insert to authenticated
  with check (institution_id = (select public.my_institution()) and teacher_id = (select public.my_teacher_id()) and exists (
    select 1 from public.teacher_assignments ta
    where ta.teacher_id = assignments.teacher_id and ta.subject_id = assignments.subject_id and ta.section_id = assignments.section_id));
create policy "assignments update" on public.assignments for update to authenticated
  using (institution_id = (select public.my_institution()) and teacher_id = (select public.my_teacher_id()))
  with check (institution_id = (select public.my_institution()) and teacher_id = (select public.my_teacher_id()) and exists (
    select 1 from public.teacher_assignments ta
    where ta.teacher_id = assignments.teacher_id and ta.subject_id = assignments.subject_id and ta.section_id = assignments.section_id));
create policy "assignments delete" on public.assignments for delete to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or teacher_id = (select public.my_teacher_id())));

-- assignment_submissions
create policy "submissions read" on public.assignment_submissions for select to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or student_id = (select public.my_student_id())
    or assignment_id in (select a.id from public.assignments a where a.teacher_id = (select public.my_teacher_id()))));
create policy "submissions insert" on public.assignment_submissions for insert to authenticated
  with check (institution_id = (select public.my_institution())
    and student_id = (select public.my_student_id())
    and marks is null and feedback is null
    and assignment_id in (select a.id from public.assignments a where a.status = 'published' and a.section_id = (select public.my_section_id())));
create policy "submissions update" on public.assignment_submissions for update to authenticated
  using (institution_id = (select public.my_institution()) and (
    student_id = (select public.my_student_id())
    or assignment_id in (select a.id from public.assignments a where a.teacher_id = (select public.my_teacher_id()))))
  with check (institution_id = (select public.my_institution()) and (
    student_id = (select public.my_student_id())
    or assignment_id in (select a.id from public.assignments a where a.teacher_id = (select public.my_teacher_id()))));
create policy "submissions delete" on public.assignment_submissions for delete to authenticated
  using (institution_id = (select public.my_institution()) and student_id = (select public.my_student_id()) and marks is null);

-- study_materials
create policy "materials read" on public.study_materials for select to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or teacher_id = (select public.my_teacher_id())
    or ((section_id is null or section_id = (select public.my_section_id()))
        and subject_id in (select s.id from public.subjects s where s.semester_id = (select public.my_semester_id())))));
create policy "materials insert" on public.study_materials for insert to authenticated
  with check (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or (teacher_id = (select public.my_teacher_id()) and exists (
      select 1 from public.teacher_assignments ta where ta.teacher_id = study_materials.teacher_id and ta.subject_id = study_materials.subject_id))));
create policy "materials update" on public.study_materials for update to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or teacher_id = (select public.my_teacher_id())))
  with check (institution_id = (select public.my_institution()) and ((select public.is_admin()) or teacher_id = (select public.my_teacher_id())));
create policy "materials delete" on public.study_materials for delete to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or teacher_id = (select public.my_teacher_id())));

-- examination_results
create policy "results read" on public.examination_results for select to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or (student_id = (select public.my_student_id()) and examination_id in (select e.id from public.examinations e where e.results_published))
    or examination_id in (
      select e.id from public.examinations e
      join public.teacher_assignments ta on ta.subject_id = e.subject_id and ta.section_id = e.section_id
      where ta.teacher_id = (select public.my_teacher_id()))));
create policy "results insert" on public.examination_results for insert to authenticated
  with check (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or examination_id in (
      select e.id from public.examinations e
      join public.teacher_assignments ta on ta.subject_id = e.subject_id and ta.section_id = e.section_id
      where ta.teacher_id = (select public.my_teacher_id()) and not e.results_published)));
create policy "results update" on public.examination_results for update to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or examination_id in (
      select e.id from public.examinations e
      join public.teacher_assignments ta on ta.subject_id = e.subject_id and ta.section_id = e.section_id
      where ta.teacher_id = (select public.my_teacher_id()) and not e.results_published)))
  with check (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or examination_id in (
      select e.id from public.examinations e
      join public.teacher_assignments ta on ta.subject_id = e.subject_id and ta.section_id = e.section_id
      where ta.teacher_id = (select public.my_teacher_id()) and not e.results_published)));
create policy "results delete" on public.examination_results for delete to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()));

-- fee_payments
create policy "payments read" on public.fee_payments for select to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or student_id = (select public.my_student_id())));
create policy "admins insert payments" on public.fee_payments for insert to authenticated
  with check (institution_id = (select public.my_institution()) and (select public.is_admin()));
create policy "admins update payments" on public.fee_payments for update to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()))
  with check (institution_id = (select public.my_institution()) and (select public.is_admin()));
create policy "admins delete payments" on public.fee_payments for delete to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()));

-- leave_applications
create policy "leave read" on public.leave_applications for select to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or applicant_id = (select auth.uid())));
create policy "leave apply" on public.leave_applications for insert to authenticated
  with check (institution_id = (select public.my_institution()) and applicant_id = (select auth.uid()) and status = 'pending' and reviewed_by is null);
create policy "admins review leave" on public.leave_applications for update to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()))
  with check (institution_id = (select public.my_institution()) and (select public.is_admin()));
create policy "withdraw pending leave" on public.leave_applications for delete to authenticated
  using (applicant_id = (select auth.uid()) and status = 'pending');

-- announcements
create policy "announcements read" on public.announcements for select to authenticated
  using (institution_id = (select public.my_institution()) and (
    (select public.is_admin())
    or author_id = (select auth.uid())
    or audience = 'all'
    or (audience = 'students' and (select public.my_student_id()) is not null)
    or (audience = 'teachers' and (select public.my_teacher_id()) is not null)));
create policy "announcements insert" on public.announcements for insert to authenticated
  with check (institution_id = (select public.my_institution()) and author_id = (select auth.uid()) and (
    (select public.is_admin()) or ((select public.my_teacher_id()) is not null and audience = 'students')));
create policy "announcements update" on public.announcements for update to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or author_id = (select auth.uid())))
  with check (institution_id = (select public.my_institution()) and ((select public.is_admin()) or (author_id = (select auth.uid()) and audience = 'students')));
create policy "announcements delete" on public.announcements for delete to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or author_id = (select auth.uid())));

-- notifications
create policy "own notifications read" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "own notifications update" on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own notifications delete" on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

-- messages
create policy "own messages read" on public.messages for select to authenticated
  using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));
create policy "send messages" on public.messages for insert to authenticated
  with check (institution_id = (select public.my_institution()) and sender_id = (select auth.uid())
    and recipient_id in (select p.id from public.profiles p where p.institution_id = (select public.my_institution())));
create policy "mark messages read" on public.messages for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

-- library_transactions
create policy "loans read" on public.library_transactions for select to authenticated
  using (institution_id = (select public.my_institution()) and ((select public.is_admin()) or borrower_id = (select auth.uid())));
create policy "admins insert loans" on public.library_transactions for insert to authenticated
  with check (institution_id = (select public.my_institution()) and (select public.is_admin()));
create policy "admins update loans" on public.library_transactions for update to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()))
  with check (institution_id = (select public.my_institution()) and (select public.is_admin()));
create policy "admins delete loans" on public.library_transactions for delete to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()));

-- audit_logs
create policy "admins read audit" on public.audit_logs for select to authenticated
  using (institution_id = (select public.my_institution()) and (select public.is_admin()));

-- ============ TRIGGERS ============
-- new institution sign-up: the person who registers an institution becomes its admin
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_inst uuid;
  v_name text := nullif(trim(new.raw_user_meta_data->>'institution_name'), '');
begin
  if v_name is null then return new; end if;
  insert into public.institutions (name) values (left(v_name, 120)) returning id into v_inst;
  insert into public.profiles (id, institution_id, full_name, email)
  values (new.id, v_inst, left(coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)), 120), new.email);
  insert into public.user_roles (user_id, role) values (new.id, 'admin');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- users cannot move institution, reactivate themselves or change their stored email
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.institution_id := old.institution_id;
    new.email := old.email;
    if not public.is_admin() then new.is_active := old.is_active; end if;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- students cannot grade themselves or change a graded submission
create or replace function public.guard_submission_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.student_id = public.my_student_id() then
    if old.marks is not null then raise exception 'This submission has already been graded'; end if;
    new.marks := old.marks; new.feedback := old.feedback; new.graded_at := old.graded_at; new.graded_by := old.graded_by;
    new.student_id := old.student_id; new.assignment_id := old.assignment_id;
  end if;
  return new;
end $$;
create trigger submissions_guard before update on public.assignment_submissions
  for each row execute function public.guard_submission_update();

-- placement history
create or replace function public.track_student_enrollment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.course_id is not distinct from old.course_id and new.semester_id is not distinct from old.semester_id
       and new.section_id is not distinct from old.section_id and new.academic_year = old.academic_year then
      return new;
    end if;
    update public.student_enrollments set status = 'completed' where student_id = new.id and status = 'active';
  end if;
  insert into public.student_enrollments (institution_id, student_id, course_id, semester_id, section_id, academic_year)
  values (new.institution_id, new.id, new.course_id, new.semester_id, new.section_id, new.academic_year);
  return new;
end $$;
create trigger students_track_enrollment after insert or update on public.students
  for each row execute function public.track_student_enrollment();

-- library stock
create or replace function public.sync_library_stock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.returned_at is null then
      update public.library_books set available_copies = available_copies - 1 where id = new.book_id and available_copies > 0;
      if not found then raise exception 'No copies of this book are available'; end if;
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if old.returned_at is null and new.returned_at is not null then
      update public.library_books set available_copies = least(total_copies, available_copies + 1) where id = new.book_id;
    end if;
    return new;
  else
    if old.returned_at is null then
      update public.library_books set available_copies = least(total_copies, available_copies + 1) where id = old.book_id;
    end if;
    return old;
  end if;
end $$;
create trigger library_stock after insert or update or delete on public.library_transactions
  for each row execute function public.sync_library_stock();

-- audit trail
create or replace function public.write_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.audit_logs (institution_id, actor_id, action, entity, entity_id, details)
    values (old.institution_id, auth.uid(), 'deleted', tg_table_name, old.id, jsonb_build_object('before', to_jsonb(old)));
    return old;
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (institution_id, actor_id, action, entity, entity_id, details)
    values (new.institution_id, auth.uid(), 'updated', tg_table_name, new.id, jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new)));
    return new;
  else
    insert into public.audit_logs (institution_id, actor_id, action, entity, entity_id, details)
    values (new.institution_id, auth.uid(), 'created', tg_table_name, new.id, jsonb_build_object('after', to_jsonb(new)));
    return new;
  end if;
end $$;
create trigger attendance_records_audit after update on public.attendance_records
  for each row when (old.status is distinct from new.status) execute function public.write_audit();
create trigger examination_results_audit after insert or update or delete on public.examination_results
  for each row execute function public.write_audit();
create trigger fee_payments_audit after insert or update or delete on public.fee_payments
  for each row execute function public.write_audit();
create trigger students_audit after insert or update or delete on public.students
  for each row execute function public.write_audit();
create trigger leave_audit after update on public.leave_applications
  for each row when (old.status is distinct from new.status) execute function public.write_audit();

-- notifications
create or replace function public.notify_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    insert into public.notifications (institution_id, user_id, title, body, type, link, ref_id)
    select new.institution_id, s.user_id, 'New assignment: ' || new.title,
           'Due ' || to_char(new.due_at, 'DD Mon YYYY, HH24:MI'), 'assignment', 'assignments', new.id
    from public.students s where s.section_id = new.section_id and s.status = 'active';
  end if;
  return new;
end $$;
create trigger assignments_notify after insert or update on public.assignments
  for each row execute function public.notify_assignment();

create or replace function public.notify_grade()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_title text; v_user uuid;
begin
  if new.marks is not null and old.marks is distinct from new.marks then
    select a.title into v_title from public.assignments a where a.id = new.assignment_id;
    select s.user_id into v_user from public.students s where s.id = new.student_id;
    insert into public.notifications (institution_id, user_id, title, body, type, link, ref_id)
    values (new.institution_id, v_user, 'Assignment graded: ' || coalesce(v_title, ''), 'You scored ' || new.marks, 'grade', 'assignments', new.assignment_id);
  end if;
  return new;
end $$;
create trigger submissions_notify after update on public.assignment_submissions
  for each row execute function public.notify_grade();

create or replace function public.notify_announcement()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (institution_id, user_id, title, body, type, link, ref_id)
  select new.institution_id, u.user_id, 'Notice: ' || new.title, left(new.body, 160), 'announcement', 'notices', new.id
  from (
    select p.id as user_id from public.profiles p where new.audience = 'all' and p.institution_id = new.institution_id and p.is_active
    union
    select s.user_id from public.students s where new.audience = 'students' and s.institution_id = new.institution_id and s.status = 'active'
    union
    select t.user_id from public.teachers t where new.audience = 'teachers' and t.institution_id = new.institution_id and t.status = 'active'
  ) u where u.user_id <> new.author_id;
  return new;
end $$;
create trigger announcements_notify after insert on public.announcements
  for each row execute function public.notify_announcement();

create or replace function public.notify_leave()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status is distinct from new.status and new.status in ('approved', 'rejected') then
    insert into public.notifications (institution_id, user_id, title, body, type, link, ref_id)
    values (new.institution_id, new.applicant_id, 'Leave ' || new.status,
            to_char(new.from_date, 'DD Mon') || ' – ' || to_char(new.to_date, 'DD Mon YYYY'), 'leave', 'leave', new.id);
  end if;
  return new;
end $$;
create trigger leave_notify after update on public.leave_applications
  for each row execute function public.notify_leave();

create or replace function public.notify_exam()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (institution_id, user_id, title, body, type, link, ref_id)
    select new.institution_id, s.user_id, 'Exam scheduled: ' || new.name, to_char(new.exam_date, 'DD Mon YYYY'), 'exam', 'exams', new.id
    from public.students s where s.section_id = new.section_id and s.status = 'active';
  elsif new.results_published and not old.results_published then
    insert into public.notifications (institution_id, user_id, title, body, type, link, ref_id)
    select new.institution_id, s.user_id, 'Results published: ' || new.name, 'Your marks are now available', 'result', 'results', new.id
    from public.examination_results r join public.students s on s.id = r.student_id
    where r.examination_id = new.id;
  end if;
  return new;
end $$;
create trigger examinations_notify after insert or update on public.examinations
  for each row execute function public.notify_exam();

create or replace function public.notify_fee()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  if tg_table_name = 'fee_structures' then
    insert into public.notifications (institution_id, user_id, title, body, type, link, ref_id)
    select new.institution_id, s.user_id, 'Fee due: ' || new.name, 'Amount ' || new.amount || ' due ' || to_char(new.due_date, 'DD Mon YYYY'), 'fee', 'fees', new.id
    from public.students s
    where s.course_id = new.course_id and (new.semester_id is null or s.semester_id = new.semester_id) and s.status = 'active';
  elsif new.status = 'paid' then
    select s.user_id into v_user from public.students s where s.id = new.student_id;
    insert into public.notifications (institution_id, user_id, title, body, type, link, ref_id)
    values (new.institution_id, v_user, 'Payment recorded', 'Amount ' || new.amount || ' received', 'fee', 'fees', new.id);
  end if;
  return new;
end $$;
create trigger fee_structures_notify after insert on public.fee_structures
  for each row execute function public.notify_fee();
create trigger fee_payments_notify after insert on public.fee_payments
  for each row execute function public.notify_fee();

create or replace function public.notify_low_attendance()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_subject uuid; v_subject_name text; v_total int; v_present int; v_threshold int; v_user uuid; v_pct numeric;
begin
  select a.subject_id into v_subject from public.attendance a where a.id = new.attendance_id;
  select count(*), count(*) filter (where r.status = 'present') into v_total, v_present
  from public.attendance_records r join public.attendance a on a.id = r.attendance_id
  where r.student_id = new.student_id and a.subject_id = v_subject and r.status <> 'leave';
  select i.attendance_threshold into v_threshold from public.institutions i where i.id = new.institution_id;
  if v_total >= 3 then
    v_pct := round(v_present * 100.0 / v_total);
    if v_pct < v_threshold then
      select s.user_id into v_user from public.students s where s.id = new.student_id;
      if not exists (select 1 from public.notifications n where n.user_id = v_user and n.type = 'low_attendance'
                     and n.ref_id = v_subject and n.created_at > now() - interval '7 days') then
        select sub.name into v_subject_name from public.subjects sub where sub.id = v_subject;
        insert into public.notifications (institution_id, user_id, title, body, type, link, ref_id)
        values (new.institution_id, v_user, 'Low attendance in ' || coalesce(v_subject_name, 'a subject'),
                'You are at ' || v_pct || '%, below the required ' || v_threshold || '%', 'low_attendance', 'attendance', v_subject);
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger attendance_records_notify after insert or update on public.attendance_records
  for each row execute function public.notify_low_attendance();

-- ============ REPORTING VIEWS (respect the caller's access) ============
create view public.v_student_attendance with (security_invoker = true) as
select r.institution_id, r.student_id, a.subject_id,
  count(*) filter (where r.status <> 'leave')::int as total_classes,
  count(*) filter (where r.status = 'present')::int as present_classes,
  count(*) filter (where r.status = 'leave')::int as leave_classes
from public.attendance_records r join public.attendance a on a.id = r.attendance_id
group by r.institution_id, r.student_id, a.subject_id;

create view public.v_attendance_daily with (security_invoker = true) as
select a.institution_id, a.date, a.section_id, a.subject_id,
  count(r.id) filter (where r.status <> 'leave')::int as total_marked,
  count(r.id) filter (where r.status = 'present')::int as present_count
from public.attendance a left join public.attendance_records r on r.attendance_id = a.id
group by a.institution_id, a.date, a.section_id, a.subject_id;

create view public.v_department_students with (security_invoker = true) as
select d.institution_id, d.id as department_id, d.name, count(s.id)::int as students
from public.departments d left join public.students s on s.department_id = d.id and s.status = 'active'
group by d.institution_id, d.id, d.name;

create view public.v_fee_monthly with (security_invoker = true) as
select institution_id, date_trunc('month', paid_at)::date as month, sum(amount)::numeric as collected
from public.fee_payments where status = 'paid' group by institution_id, date_trunc('month', paid_at);

create view public.v_enrollment_monthly with (security_invoker = true) as
select institution_id, date_trunc('month', created_at)::date as month, count(*)::int as students
from public.students group by institution_id, date_trunc('month', created_at);

create view public.v_subject_performance with (security_invoker = true) as
select e.institution_id, e.subject_id, sub.name as subject_name,
  round(avg(r.marks * 100.0 / nullif(e.max_marks, 0)), 1) as average_percent, count(r.id)::int as results
from public.examination_results r
join public.examinations e on e.id = r.examination_id
join public.subjects sub on sub.id = e.subject_id
group by e.institution_id, e.subject_id, sub.name;

create view public.v_assignment_stats with (security_invoker = true) as
select a.institution_id, a.id as assignment_id,
  count(s.id)::int as submissions, count(s.id) filter (where s.marks is not null)::int as graded
from public.assignments a left join public.assignment_submissions s on s.assignment_id = a.id
group by a.institution_id, a.id;

create view public.v_student_fees with (security_invoker = true) as
select s.institution_id, s.id as student_id, fs.id as fee_structure_id, fs.name, fs.amount, fs.due_date,
  coalesce(sum(p.amount) filter (where p.status = 'paid'), 0)::numeric as paid
from public.students s
join public.fee_structures fs on fs.course_id = s.course_id and (fs.semester_id is null or fs.semester_id = s.semester_id)
left join public.fee_payments p on p.student_id = s.id and p.fee_structure_id = fs.id
group by s.institution_id, s.id, fs.id, fs.name, fs.amount, fs.due_date;

grant select on public.v_student_attendance, public.v_attendance_daily, public.v_department_students, public.v_fee_monthly,
  public.v_enrollment_monthly, public.v_subject_performance, public.v_assignment_stats, public.v_student_fees to authenticated, service_role;

-- function permissions: signed-in users only
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

-- ============ FILE STORAGE RULES ============
create policy "cw materials read" on storage.objects for select to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select public.my_institution())::text);
create policy "cw materials upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = (select public.my_institution())::text
    and ((select public.is_admin()) or (select public.my_teacher_id()) is not null));
create policy "cw materials delete" on storage.objects for delete to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select public.my_institution())::text
    and ((select public.is_admin()) or owner_id = (select auth.uid())::text));

create policy "cw submissions read" on storage.objects for select to authenticated
  using (bucket_id = 'submissions' and (storage.foldername(name))[1] = (select public.my_institution())::text and (
    (storage.foldername(name))[3] = (select auth.uid())::text
    or (select public.is_admin())
    or (storage.foldername(name))[2] in (select a.id::text from public.assignments a where a.teacher_id = (select public.my_teacher_id()))));
create policy "cw submissions upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'submissions' and (storage.foldername(name))[1] = (select public.my_institution())::text
    and (storage.foldername(name))[3] = (select auth.uid())::text
    and (storage.foldername(name))[2] in (select a.id::text from public.assignments a where a.status = 'published' and a.section_id = (select public.my_section_id())));
create policy "cw submissions replace" on storage.objects for update to authenticated
  using (bucket_id = 'submissions' and (storage.foldername(name))[3] = (select auth.uid())::text)
  with check (bucket_id = 'submissions' and (storage.foldername(name))[3] = (select auth.uid())::text);
