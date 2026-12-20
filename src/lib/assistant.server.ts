import type { SupabaseClient } from "@supabase/supabase-js";

type Snapshot = Record<string, unknown>;

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Collects what the assistant may talk about. Every read goes through the signed-in person's own
 * access-limited connection, so the snapshot can never hold anything they couldn't open themselves.
 */
export async function buildSnapshot(client: SupabaseClient, userId: string): Promise<{ role: string; snapshot: Snapshot } | null> {
  const [{ data: profile }, { data: roles }] = await Promise.all([
    client.from("profiles").select("full_name, institutions(name, academic_year, attendance_threshold)").eq("id", userId).maybeSingle(),
    client.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (!profile) return null;
  const held = (roles ?? []).map((r) => r.role as string);
  const role = ["admin", "teacher", "student"].find((r) => held.includes(r));
  if (!role) return null;
  const institution = profile.institutions as unknown as { name: string; academic_year: string; attendance_threshold: number } | null;
  const threshold = institution?.attendance_threshold ?? 75;
  const today = todayIso();
  const rows = async (q: PromiseLike<{ data: unknown }>) => (await q).data ?? [];

  const base: Snapshot = { today, name: profile.full_name, institution };
  base["latest_announcements"] = await rows(client.from("announcements").select("title, body, audience, created_at").order("created_at", { ascending: false }).limit(5));

  if (role === "student") {
    const { data: student } = await client.from("v_students").select("*").eq("user_id", userId).maybeSingle();
    if (!student) return { role, snapshot: base };
    const [attendance, subjects, assignments, submissions, exams, timetable, fees, results] = await Promise.all([
      rows(client.from("v_student_attendance").select("subject_id, total_classes, present_classes").eq("student_id", student.id)),
      rows(client.from("subjects").select("id, name, code").eq("semester_id", student.semester_id)),
      rows(client.from("v_assignment_overview").select("id, title, subject_name, due_at, max_marks").order("due_at").limit(50)),
      rows(client.from("assignment_submissions").select("assignment_id, submitted_at, marks, feedback").eq("student_id", student.id)),
      rows(client.from("examinations").select("name, exam_date, start_time, room, subjects(name)").eq("section_id", student.section_id).gte("exam_date", today).order("exam_date").limit(20)),
      rows(client.from("timetables").select("day_of_week, start_time, end_time, room, subjects(name)").eq("section_id", student.section_id).order("day_of_week").order("start_time").limit(60)),
      rows(client.from("v_student_fees").select("name, amount, paid, due_date").eq("student_id", student.id)),
      rows(client.from("examination_results").select("marks, grade, examinations(name, max_marks, subjects(name))").eq("student_id", student.id).limit(30)),
    ]);
    return {
      role,
      snapshot: {
        ...base,
        required_attendance_percent: threshold,
        me: { enrollment_no: student.enrollment_no, department: student.department_name, course: student.course_name, semester: student.semester_number, section: student.section_name },
        subjects, attendance_by_subject: attendance, assignments, my_submissions: submissions, upcoming_exams: exams,
        weekly_timetable_day_1_is_monday: timetable, fees, published_results: results,
      },
    };
  }

  if (role === "teacher") {
    const { data: teacher } = await client.from("v_teachers").select("*").eq("user_id", userId).maybeSingle();
    if (!teacher) return { role, snapshot: base };
    const [classes, timetable, performance, assignments, exams] = await Promise.all([
      rows(client.from("teacher_assignments").select("subjects(name, code), sections(name, semesters(number, courses(name)))").eq("teacher_id", teacher.id)),
      rows(client.from("timetables").select("day_of_week, start_time, end_time, room, subjects(name), sections(name)").eq("teacher_id", teacher.id).order("day_of_week").order("start_time")),
      rows(client.from("v_student_performance").select("full_name, enrollment_no, section_name, attendance_percent, exam_percent").lt("attendance_percent", threshold).limit(50)),
      rows(client.from("v_assignment_overview").select("title, subject_name, section_name, due_at, class_size, submissions, graded").eq("teacher_id", teacher.id).order("due_at", { ascending: false }).limit(30)),
      rows(client.from("examinations").select("name, exam_date, subjects(name), sections(name)").gte("exam_date", today).order("exam_date").limit(20)),
    ]);
    return {
      role,
      snapshot: {
        ...base, required_attendance_percent: threshold, today_weekday_1_is_monday: ((new Date().getDay() + 6) % 7) + 1,
        me: { employee_no: teacher.employee_no, department: teacher.department_name, designation: teacher.designation },
        my_classes: classes, weekly_timetable: timetable, students_with_low_attendance: performance,
        my_assignments_with_submission_counts: assignments, upcoming_exams: exams,
      },
    };
  }

  const count = async (table: string, apply?: (q: any) => any) => {
    const q = client.from(table).select("id", { count: "exact", head: true });
    const { count: c } = (await (apply ? apply(q) : q)) as { count: number | null };
    return c ?? 0;
  };
  const [students, teachers, departments, courses, pendingLeave, byDepartment, deptAttendance, feeTotals, exams, lowAttendance] = await Promise.all([
    count("students", (q) => q.eq("status", "active")),
    count("teachers"),
    count("departments"),
    count("courses"),
    count("leave_applications", (q) => q.eq("status", "pending")),
    rows(client.from("v_department_students").select("name, students")),
    rows(client.rpc("report_department_attendance")),
    rows(client.from("v_fee_totals").select("total_due, total_paid, pending, pending_count")),
    rows(client.from("examinations").select("name, exam_date, subjects(name), sections(name)").gte("exam_date", today).order("exam_date").limit(20)),
    rows(client.from("v_student_performance").select("full_name, enrollment_no, department_name, attendance_percent").lt("attendance_percent", threshold).order("attendance_percent").limit(30)),
  ]);
  return {
    role,
    snapshot: {
      ...base, required_attendance_percent: threshold,
      totals: { active_students: students, teachers, departments, courses, pending_leave_requests: pendingLeave },
      students_by_department: byDepartment, attendance_percent_by_department: deptAttendance, fees_in_inr: feeTotals,
      upcoming_exams: exams, students_with_low_attendance: lowAttendance,
    },
  };
}
