import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight, Award, Banknote, BookOpen, Building2, CalendarDays, CalendarClock, ClipboardCheck, ClipboardList, GraduationCap, Layers, Plus, UsersRound,
} from "lucide-react";

import { ChartCard } from "@/components/charts";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, PercentBar, StatCard, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { attendancePercent } from "@/lib/attendance";
import { db, fmtDate, fmtTime, isoWeekday, money, today, type Row } from "@/lib/db";
import { useMe } from "@/lib/session";
import { sectionLabel } from "./configs";

async function count(table: string, filter?: (q: any) => any) {
  let q = db.from(table).select("id", { count: "exact", head: true });
  if (filter) q = filter(q);
  const { count: n, error } = await q;
  if (error) throw error;
  return n ?? 0;
}

const SeeAll = ({ page, label = "View all", tab }: { page: string; label?: string; tab?: string }) => {
  const me = useMe();
  return <Button variant="link" size="sm" asChild className="h-auto p-0"><Link to="/$portal/$page" params={{ portal: me.role, page }} {...(tab ? { search: { tab } } : {})}>{label} <ArrowRight className="size-3.5" /></Link></Button>;
};

export function DashboardPage() {
  const me = useMe();
  return me.role === "admin" ? <AdminDashboard /> : me.role === "teacher" ? <TeacherDashboard /> : <StudentDashboard />;
}

function Announcements({ rows, loading }: { rows: Row[] | undefined; loading?: boolean }) {
  return <Panel title="Latest announcements" action={<SeeAll page="notices" />}>
    {loading ? <ListSkeleton rows={3} /> : !rows?.length ? <EmptyState title="No announcements" text="New notices will appear here." /> : <ul className="divide-y">{rows.slice(0, 4).map((n) => <li key={n.id} className="py-3 first:pt-0 last:pb-0"><p className="text-sm font-medium">{n.title}</p><p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{n.body}</p><p className="mt-1 text-[11px] text-muted-foreground">{fmtDate(n.created_at)}</p></li>)}</ul>}
  </Panel>;
}

function UpcomingExams({ rows, loading }: { rows: Row[] | undefined; loading?: boolean }) {
  return <Panel title="Upcoming examinations" action={<SeeAll page="exams" />}>
    {loading ? <ListSkeleton rows={3} /> : !rows?.length ? <EmptyState icon={Award} title="No exams scheduled" text="You'll see the next exams here." /> : <ul className="space-y-3">{rows.slice(0, 4).map((e) => <li key={e.id} className="flex items-center gap-3"><span className="flex size-10 shrink-0 flex-col items-center justify-center rounded-lg bg-accent text-accent-foreground"><span className="text-xs font-semibold">{new Date(`${e.exam_date}T00:00:00`).getDate()}</span><span className="text-[9px] uppercase">{new Date(`${e.exam_date}T00:00:00`).toLocaleDateString("en", { month: "short" })}</span></span><div className="min-w-0"><p className="truncate text-sm font-medium">{e.name}</p><p className="truncate text-xs text-muted-foreground">{e.subjects?.name} {e.start_time ? `· ${fmtTime(e.start_time)}` : ""}</p></div></li>)}</ul>}
  </Panel>;
}

function AdminDashboard() {
  const me = useMe();
  const stamp = today();
  const list = useQuery({
    queryKey: ["dashboard", "admin", stamp],
    queryFn: async () => {
      const [students, teachers, departments, courses, sections, assignments, attend, fee, enroll, dept, exams, notices, leave, audit] = await Promise.all([
        count("students", (q) => q.eq("status", "active")), count("teachers", (q) => q.eq("status", "active")), count("departments"), count("courses"), count("sections"),
        count("assignments", (q) => q.eq("status", "published").gte("due_at", new Date().toISOString())),
        db.from("v_attendance_daily").select("present_count, total_marked").eq("date", stamp),
        db.from("v_fee_totals").select("*").maybeSingle(),
        db.from("v_enrollment_monthly").select("month, students").order("month").limit(12),
        db.from("v_department_students").select("name, students"),
        db.from("examinations").select("id, name, exam_date, start_time, subjects(name)").gte("exam_date", stamp).order("exam_date").limit(4),
        db.from("announcements").select("id, title, body, created_at").order("created_at", { ascending: false }).limit(4),
        db.from("leave_applications").select("id, from_date, to_date, reason, profiles(full_name)").eq("status", "pending").order("created_at", { ascending: false }).limit(4),
        db.from("audit_logs").select("id, action, entity, created_at").order("created_at", { ascending: false }).limit(6),
      ]);
      const [attendanceTrend, feeTrend] = await Promise.all([
        db.rpc("report_attendance", { _from: `${new Date().getFullYear()}-01-01`, _to: `${new Date().getFullYear()}-12-31`, _department: null, _course: null }),
        db.from("v_fee_monthly").select("month, collected").order("month").limit(12),
      ]);
      const pct = attendancePercent((attend.data ?? []).reduce((s, r) => s + r.present_count, 0), (attend.data ?? []).reduce((s, r) => s + r.total_marked, 0));
      const months = (r: Row) => new Date(r.month).toLocaleDateString("en", { month: "short" });
      return {
        students, teachers, departments, courses, sections, assignments, pct, fee: fee.data,
        enrollment: (enroll.data ?? []).map((r) => ({ month: months(r), students: r.students })),
        department: dept.data ?? [], exams: exams.data ?? [], notices: notices.data ?? [], leave: leave.data ?? [], audit: audit.data ?? [],
        attendance: (attendanceTrend.data ?? []).map((r: Row) => ({ month: months(r), percent: attendancePercent(Number(r.present), Number(r.total)) })),
        fees: (feeTrend.data ?? []).map((r) => ({ month: months(r), collected: Number(r.collected) })),
      };
    },
  });
  const d = list.data;
  const loading = list.isLoading;
  return <div>
    <PageHeader title="Institution overview" description={`Here's what's happening at ${me.institution.name}.`} actions={<Button asChild size="sm"><Link to="/$portal/$page" params={{ portal: "admin", page: "students" }}><Plus /> Add student</Link></Button>} />
    {list.isError && <Panel className="mb-4"><ErrorState onRetry={() => void list.refetch()} /></Panel>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Total Students" value={d?.students ?? 0} hint="Active enrollments" icon={GraduationCap} loading={loading} />
      <StatCard label="Total Teachers" value={d?.teachers ?? 0} hint="Active faculty members" icon={UsersRound} loading={loading} />
      <StatCard label="Departments" value={d?.departments ?? 0} hint="Academic departments" icon={Building2} loading={loading} />
      <StatCard label="Courses" value={d?.courses ?? 0} hint="Across all departments" icon={BookOpen} loading={loading} />
      <StatCard label="Total Classes" value={d?.sections ?? 0} hint="Sections this year" icon={Layers} loading={loading} />
      <StatCard label="Today's Attendance" value={d?.pct == null ? "—" : `${d.pct}%`} hint="Of students marked today" icon={ClipboardCheck} tone="success" loading={loading} />
      <StatCard label="Pending Fees" value={money(d?.fee?.pending ?? 0)} hint={`${d?.fee?.pending_count ?? 0} unpaid fee entries`} icon={Banknote} tone="warning" loading={loading} />
      <StatCard label="Active Assignments" value={d?.assignments ?? 0} hint="Published, not yet due" icon={ClipboardList} loading={loading} />
    </div>
    <div className="mt-5 grid gap-4 lg:grid-cols-2">
      <ChartCard title="Student enrollment" description="New students by month" data={d?.enrollment} xKey="month" series={[{ key: "students", label: "Students" }]} kind="area" loading={loading} />
      <ChartCard title="Students by department" data={d?.department} xKey="name" series={[{ key: "students", label: "Students" }]} kind="pie" loading={loading} />
      <ChartCard title="Monthly attendance" data={d?.attendance} xKey="month" series={[{ key: "percent", label: "Attendance %" }]} kind="area" unit="%" loading={loading} />
      <ChartCard title="Fee collection" data={d?.fees} xKey="month" series={[{ key: "collected", label: "Collected (₹)" }]} loading={loading} />
    </div>
    <div className="mt-5 grid gap-4 lg:grid-cols-3">
      <Panel title="Pending approvals" action={<SeeAll page="leave" />}>
        {loading ? <ListSkeleton rows={3} /> : !d?.leave.length ? <EmptyState title="Nothing waiting" text="Leave requests waiting for approval appear here." /> : <ul className="space-y-3">{d.leave.map((r: Row) => <li key={r.id}><p className="text-sm font-medium">{r.profiles?.full_name}</p><p className="text-xs text-muted-foreground">{fmtDate(r.from_date)}–{fmtDate(r.to_date)}</p><p className="truncate text-xs text-muted-foreground">{r.reason}</p></li>)}</ul>}
      </Panel>
      <UpcomingExams rows={d?.exams} loading={loading} />
      <Announcements rows={d?.notices} loading={loading} />
    </div>
    <Panel title="Recent activity" className="mt-5" action={<SeeAll page="reports" tab="audit" label="Open audit log" />}>
      {!d?.audit.length ? <EmptyState title="No activity yet" text="Student changes, attendance edits, results, payments and leave decisions are recorded here." /> : <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{d.audit.map((a) => <li key={a.id} className="flex items-center gap-3"><span className="size-2 rounded-full bg-primary" /><div className="min-w-0"><p className="truncate text-sm capitalize">{a.entity.replace(/_/g, " ")} {a.action}</p><p className="text-[11px] text-muted-foreground">{fmtDate(a.created_at)}</p></div></li>)}</ul>}
    </Panel>
  </div>;
}

function StudentDashboard() {
  const me = useMe();
  const s = me.student;
  const none = "00000000-0000-0000-0000-000000000000";
  const list = useQuery({
    queryKey: ["dashboard", "student", me.userId, today()],
    queryFn: async () => {
      const [att, assignments, submissions, exams, results, fees, timetable, notices] = await Promise.all([
        db.from("v_student_attendance").select("present_classes, total_classes").eq("student_id", s?.id ?? none),
        db.from("v_assignment_overview").select("id, title, due_at, subject_name").eq("status", "published").order("due_at").limit(100),
        db.from("assignment_submissions").select("assignment_id, marks").eq("student_id", s?.id ?? none),
        db.from("examinations").select("id, name, exam_date, start_time, subjects(name)").eq("section_id", s?.section_id ?? none).gte("exam_date", today()).order("exam_date").limit(10),
        db.from("examination_results").select("marks, grade, examinations(name, max_marks)").eq("student_id", s?.id ?? none).order("created_at", { ascending: false }).limit(20),
        db.from("v_student_fees").select("amount, paid").eq("student_id", s?.id ?? none),
        db.from("timetables").select("id, start_time, end_time, room, subjects(name)").eq("section_id", s?.section_id ?? none).eq("day_of_week", isoWeekday()).order("start_time"),
        db.from("announcements").select("id, title, body, created_at").order("created_at", { ascending: false }).limit(4),
      ]);
      const pct = attendancePercent((att.data ?? []).reduce((x, r) => x + r.present_classes, 0), (att.data ?? []).reduce((x, r) => x + r.total_classes, 0));
      const submitted = new Set((submissions.data ?? []).map((r) => r.assignment_id));
      const pending = (assignments.data ?? []).filter((a) => !submitted.has(a.id));
      const validResults = (results.data ?? []).filter((r: Row) => Number(r.examinations?.max_marks) > 0);
      const average = validResults.length ? Math.round(validResults.reduce((x, r: Row) => x + (Number(r.marks) / Number(r.examinations.max_marks)) * 100, 0) / validResults.length) : null;
      return { pct, pending, exams: exams.data ?? [], results: results.data ?? [], balance: (fees.data ?? []).reduce((x, r) => x + Math.max(0, r.amount - r.paid), 0), average, timetable: timetable.data ?? [], notices: notices.data ?? [] };
    },
  });
  const d = list.data;
  const low = d?.pct != null && d.pct < me.institution.attendance_threshold;
  return <div>
    <PageHeader title={`Welcome back, ${me.fullName.split(" ")[0]}!`} description={[s?.enrollment_no, s?.course_name, s?.semester_number ? `Semester ${s.semester_number}` : null, me.institution.academic_year].filter(Boolean).join(" · ")} actions={<SeeAll page="profile" label="My profile" />} />
    {low && <div role="alert" className="mb-5 rounded-xl border border-destructive/20 bg-destructive/8 px-4 py-3 text-sm text-destructive">Your attendance is {d?.pct}%, below the required {me.institution.attendance_threshold}%. <SeeAll page="attendance" label="View attendance" /></div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <StatCard label="Overall Attendance" value={d?.pct == null ? "—" : `${d.pct}%`} hint={`Required: ${me.institution.attendance_threshold}%`} icon={ClipboardCheck} tone={low ? "danger" : "success"} loading={list.isLoading} />
      <StatCard label="Pending Assignments" value={d?.pending.length ?? 0} hint="Not yet submitted" icon={ClipboardList} tone="warning" loading={list.isLoading} />
      <StatCard label="Upcoming Exams" value={d?.exams.length ?? 0} hint="Scheduled examinations" icon={Award} loading={list.isLoading} />
      <StatCard label="Latest Result" value={d?.results[0]?.grade ?? "—"} hint={(d?.results[0]?.examinations as Row)?.name ?? "No results published yet"} icon={GraduationCap} loading={list.isLoading} />
      <StatCard label="Fee Balance" value={money(d?.balance ?? 0)} hint={d?.balance ? "Amount still due" : "No outstanding dues"} icon={Banknote} tone="warning" loading={list.isLoading} />
      <StatCard label="Academic Progress" value={d?.average == null ? "—" : `${d.average}%`} hint="Average of published results" icon={BookOpen} loading={list.isLoading} />
    </div>
    <div className="mt-5 grid gap-4 lg:grid-cols-2">
      <Panel title="Today's classes" action={<SeeAll page="timetable" />}>
        {list.isLoading ? <ListSkeleton /> : !d?.timetable.length ? <EmptyState icon={CalendarClock} title="No classes today" text="Check your weekly timetable for the next classes." /> : <ul className="space-y-3">{d.timetable.map((t: Row) => <li key={t.id} className="flex items-center gap-3"><span className="rounded-lg bg-accent p-2 text-accent-foreground"><BookOpen className="size-4" /></span><div><p className="text-sm font-medium">{t.subjects?.name}</p><p className="text-xs text-muted-foreground">{fmtTime(t.start_time)}–{fmtTime(t.end_time)} {t.room ? `· Room ${t.room}` : ""}</p></div></li>)}</ul>}
      </Panel>
      <Panel title="Assignments to finish" action={<SeeAll page="assignments" />}>
        {list.isLoading ? <ListSkeleton /> : !d?.pending.length ? <EmptyState title="All caught up" text="There are no assignments waiting for your submission." /> : <ul className="divide-y">{d.pending.slice(0, 4).map((a) => <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0"><div className="min-w-0"><p className="truncate text-sm font-medium">{a.title}</p><p className="text-xs text-muted-foreground">{a.subject_name} · Due {fmtDate(a.due_at)}</p></div><StatusBadge status={new Date(a.due_at) < new Date() ? "overdue" : "pending"} /></li>)}</ul>}
      </Panel>
      <UpcomingExams rows={d?.exams} loading={list.isLoading} />
      <Announcements rows={d?.notices} loading={list.isLoading} />
    </div>
  </div>;
}

function TeacherDashboard() {
  const me = useMe();
  const t = me.teacher;
  const none = "00000000-0000-0000-0000-000000000000";
  const list = useQuery({
    queryKey: ["dashboard", "teacher", me.userId, today()],
    queryFn: async () => {
      const classes = await db.from("teacher_assignments").select("section_id").eq("teacher_id", t?.id ?? none);
      const sections = [...new Set((classes.data ?? []).map((r) => r.section_id))];
      const [students, schedule, assignments, att, notices] = await Promise.all([
        count("students", (q) => q.in("section_id", sections.length ? sections : [none]).eq("status", "active")),
        db.from("timetables").select("id, start_time, end_time, room, subjects(name), sections(name, semesters(number, courses(name)))").eq("teacher_id", t?.id ?? none).eq("day_of_week", isoWeekday()).order("start_time"),
        db.from("v_assignment_overview").select("id, title, subject_name, due_at, submissions, graded, class_size").eq("teacher_id", t?.id ?? none).order("due_at").limit(20),
        db.from("v_attendance_daily").select("present_count, total_marked"),
        db.from("announcements").select("id, title, body, created_at").order("created_at", { ascending: false }).limit(4),
      ]);
      const pending = (assignments.data ?? []).reduce((x, a) => x + Math.max(0, a.submissions - a.graded), 0);
      const pct = attendancePercent((att.data ?? []).reduce((x, r) => x + r.present_count, 0), (att.data ?? []).reduce((x, r) => x + r.total_marked, 0));
      return { classes: sections.length, students, schedule: schedule.data ?? [], pending, pct, assignments: assignments.data ?? [], notices: notices.data ?? [] };
    },
  });
  const d = list.data;
  return <div>
    <PageHeader title={`Welcome back, ${me.fullName.split(" ")[0]}!`} description={`${t?.department_name ?? me.institution.name} · ${me.institution.academic_year}`} actions={<Button asChild size="sm"><Link to="/$portal/$page" params={{ portal: "teacher", page: "attendance" }}><ClipboardCheck /> Mark attendance</Link></Button>} />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <StatCard label="Assigned Classes" value={d?.classes ?? 0} icon={Layers} loading={list.isLoading} />
      <StatCard label="Total Students" value={d?.students ?? 0} hint="In your assigned classes" icon={GraduationCap} loading={list.isLoading} />
      <StatCard label="Today's Lectures" value={d?.schedule.length ?? 0} icon={CalendarClock} loading={list.isLoading} />
      <StatCard label="Pending Grading" value={d?.pending ?? 0} hint="Submissions waiting for review" icon={ClipboardList} tone="warning" loading={list.isLoading} />
      <StatCard label="Attendance Overview" value={d?.pct == null ? "—" : `${d.pct}%`} icon={ClipboardCheck} tone="success" loading={list.isLoading} />
      <StatCard label="Upcoming Classes" value={d?.schedule.filter((r) => r.start_time > new Date().toTimeString().slice(0, 5)).length ?? 0} hint="Still to teach today" icon={CalendarDays} loading={list.isLoading} />
    </div>
    <div className="mt-5 grid gap-4 lg:grid-cols-2">
      <Panel title="Today's teaching schedule" action={<SeeAll page="timetable" />}>
        {list.isLoading ? <ListSkeleton /> : !d?.schedule.length ? <EmptyState icon={CalendarClock} title="No classes today" /> : <ul className="space-y-3">{d.schedule.map((s: Row) => <li key={s.id} className="flex gap-3"><span className="rounded-lg bg-accent p-2 text-accent-foreground"><BookOpen className="size-4" /></span><div><p className="text-sm font-medium">{s.subjects?.name}</p><p className="text-xs text-muted-foreground">{sectionLabel(s.sections)}</p><p className="text-xs text-muted-foreground">{fmtTime(s.start_time)}–{fmtTime(s.end_time)} {s.room ? `· Room ${s.room}` : ""}</p></div></li>)}</ul>}
      </Panel>
      <Panel title="Assignment progress" action={<SeeAll page="assignments" />}>
        {list.isLoading ? <ListSkeleton /> : !d?.assignments.length ? <EmptyState title="No assignments yet" text="Publish an assignment for one of your classes." /> : <ul className="space-y-4">{d.assignments.slice(0, 4).map((a) => <li key={a.id}><div className="flex justify-between gap-2"><p className="truncate text-sm font-medium">{a.title}</p><span className="shrink-0 text-xs text-muted-foreground">{a.submissions}/{a.class_size} submitted</span></div><div className="mt-1.5 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-brand" style={{ width: `${a.class_size ? Math.min(100, (a.submissions / a.class_size) * 100) : 0}%` }} /></div><p className="mt-1 text-xs text-muted-foreground">{a.graded} graded · Due {fmtDate(a.due_at)}</p></li>)}</ul>}
      </Panel>
      <Announcements rows={d?.notices} loading={list.isLoading} />
      <Panel title="Quick actions">
        <div className="grid gap-3 sm:grid-cols-2">
          {[{ page: "assignments", label: "Create an assignment", icon: Plus }, { page: "materials", label: "Share study material", icon: BookOpen }, { page: "marks", label: "Enter examination marks", icon: Award }, { page: "notices", label: "Post an announcement", icon: ClipboardList }].map((a) => <Button asChild key={a.page} variant="outline" className="justify-start"><Link to="/$portal/$page" params={{ portal: "teacher", page: a.page }}><a.icon /> {a.label}</Link></Button>)}
        </div>
      </Panel>
    </div>
  </div>;
}
