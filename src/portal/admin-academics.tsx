import { useQuery } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";

import { EmptyState, ErrorState, ListSkeleton, Panel } from "@/components/common";
import { CrudPage, TabsPage, type CrudConfig } from "@/components/crud/CrudPage";
import { db, DAYS, fmtTime, friendlyError, type Row } from "@/lib/db";
import { DAY_OPTIONS, REL, sectionLabel, semesterLabel, subjectLabel } from "./configs";

export function DepartmentsPage() {
  const config: CrudConfig = {
    id: "departments", title: "Departments", description: "Create and manage your institution's academic departments.", table: "departments", noun: "Department",
    orderBy: { column: "name", ascending: true }, searchColumns: ["name", "code"],
    columns: [
      { label: "Department", value: (r) => r.name, sort: "name", render: (r) => <span className="font-medium">{r.name}</span> },
      { label: "Code", value: (r) => r.code },
      { label: "Description", value: (r) => r.description, render: (r) => <p className="max-w-lg whitespace-normal text-muted-foreground">{r.description ?? "—"}</p> },
    ],
    fields: [{ name: "name", label: "Department name", required: true }, { name: "code", label: "Code", required: true, placeholder: "e.g. CSE" }, { name: "description", label: "Description", type: "textarea" }],
    canCreate: true, canEdit: true, canDelete: true,
    emptyText: "Start by adding a department, then create its courses and classes.",
  };
  return <CrudPage config={config} />;
}

export function CoursesPage() {
  const depts = useQuery({
    queryKey: ["filter-departments"],
    staleTime: 60_000,
    queryFn: async () => ((await db.from("departments").select("id, name").order("name")).data ?? []) as Row[],
  });
  const semestersList = useQuery({
    queryKey: ["filter-semesters"],
    staleTime: 60_000,
    queryFn: async () => ((await db.from("semesters").select("id, number, courses(name)").order("number")).data ?? []) as Row[],
  });
  const courses: CrudConfig = {
    id: "courses", table: "courses", select: "*, departments(name)", noun: "Course", orderBy: { column: "name", ascending: true }, searchColumns: ["name", "code"],
    filters: depts.data?.length ? [{ key: "department_id", label: "Department", options: depts.data.map((d) => ({ value: d.id as string, label: d.name as string })), apply: (q, v) => q.eq("department_id", v) }] : [],
    columns: [
      { label: "Course", value: (r) => r.name, sort: "name", render: (r) => <span className="font-medium">{r.name}</span> },
      { label: "Code", value: (r) => r.code },
      { label: "Department", value: (r) => r.departments?.name },
      { label: "Semesters", value: (r) => r.duration_semesters },
    ],
    fields: [
      { name: "name", label: "Course name", required: true }, { name: "code", label: "Code", required: true },
      { name: "department_id", label: "Department", type: "relation", required: true, relation: REL.department },
      { name: "duration_semesters", label: "Number of semesters", type: "number", required: true, default: 8, min: 1, max: 20 },
    ],
    canCreate: true, canEdit: true, canDelete: true,
  };
  const subjects: CrudConfig = {
    id: "subjects", table: "subjects", select: "*, semesters(number, courses(name))", noun: "Subject", orderBy: { column: "name", ascending: true }, searchColumns: ["name", "code"],
    filters: semestersList.data?.length ? [{ key: "semester_id", label: "Semester", options: semestersList.data.map((s) => ({ value: s.id as string, label: semesterLabel(s) })), apply: (q, v) => q.eq("semester_id", v) }] : [],
    columns: [
      { label: "Subject", value: (r) => r.name, sort: "name", render: (r) => <span className="font-medium">{r.name}</span> },
      { label: "Code", value: (r) => r.code },
      { label: "Semester", value: (r) => semesterLabel(r.semesters) },
      { label: "Credits", value: (r) => r.credits },
    ],
    fields: [
      { name: "name", label: "Subject name", required: true }, { name: "code", label: "Code", required: true },
      { name: "semester_id", label: "Semester", type: "relation", required: true, relation: REL.semester },
      { name: "credits", label: "Credits", type: "number", required: true, default: 4, min: 0, max: 30 },
    ],
    canCreate: true, canEdit: true, canDelete: true,
  };
  return <TabsPage title="Courses & Subjects" description="Courses belong to departments; subjects belong to a semester." tabs={[
    { key: "courses", label: "Courses", render: () => <CrudPage config={courses} /> },
    { key: "subjects", label: "Subjects", render: () => <CrudPage config={subjects} /> },
  ]} />;
}

export function ClassesPage() {
  const coursesList = useQuery({
    queryKey: ["filter-courses"],
    staleTime: 60_000,
    queryFn: async () => ((await db.from("courses").select("id, name, code").order("name")).data ?? []) as Row[],
  });
  const semestersList = useQuery({
    queryKey: ["filter-semesters"],
    staleTime: 60_000,
    queryFn: async () => ((await db.from("semesters").select("id, number, courses(name)").order("number")).data ?? []) as Row[],
  });
  const teachersList = useQuery({
    queryKey: ["filter-teachers"],
    staleTime: 60_000,
    queryFn: async () => ((await db.from("v_teachers").select("id, full_name, employee_no").order("full_name")).data ?? []) as Row[],
  });
  const subjectsMeta = useQuery({
    queryKey: ["subjects-semesters"],
    staleTime: 60_000,
    queryFn: async () => new Map<string, string>(((await db.from("subjects").select("id, semester_id")).data ?? []).map((s: Row) => [s.id as string, s.semester_id as string])),
  });

  const semesters: CrudConfig = {
    id: "semesters", table: "semesters", select: "*, courses(name)", noun: "Semester", orderBy: { column: "number", ascending: true },
    filters: coursesList.data?.length ? [{ key: "course_id", label: "Course", options: coursesList.data.map((c) => ({ value: c.id as string, label: `${c.name} (${c.code})` })), apply: (q, v) => q.eq("course_id", v) }] : [],
    columns: [{ label: "Course", value: (r) => r.courses?.name }, { label: "Semester", value: (r) => r.number, sort: "number" }],
    fields: [{ name: "course_id", label: "Course", type: "relation", required: true, relation: REL.course }, { name: "number", label: "Semester number", type: "number", required: true, default: 1, min: 1, max: 20 }],
    canCreate: true, canEdit: true, canDelete: true,
  };
  const sections: CrudConfig = {
    id: "sections", table: "sections", select: "*, semesters(number, courses(name))", noun: "Section", orderBy: { column: "name", ascending: true },
    filters: semestersList.data?.length ? [{ key: "semester_id", label: "Semester", options: semestersList.data.map((s) => ({ value: s.id as string, label: semesterLabel(s) })), apply: (q, v) => q.eq("semester_id", v) }] : [],
    columns: [{ label: "Section", value: (r) => r.name, sort: "name" }, { label: "Semester", value: (r) => semesterLabel(r.semesters) }],
    fields: [{ name: "semester_id", label: "Semester", type: "relation", required: true, relation: REL.semester }, { name: "name", label: "Section name", required: true, placeholder: "e.g. A" }],
    canCreate: true, canEdit: true, canDelete: true,
  };
  const assignments: CrudConfig = {
    id: "teacher-assignments", table: "teacher_assignments", select: "*, teachers(profiles(full_name)), subjects(name, code), sections(name, semesters(number, courses(name)))", noun: "Teaching assignment",
    filters: teachersList.data?.length ? [{ key: "teacher_id", label: "Teacher", options: teachersList.data.map((t) => ({ value: t.id as string, label: `${t.full_name} (${t.employee_no})` })), apply: (q, v) => q.eq("teacher_id", v) }] : [],
    columns: [
      { label: "Teacher", value: (r) => r.teachers?.profiles?.full_name },
      { label: "Subject", value: (r) => subjectLabel(r.subjects) },
      { label: "Class", value: (r) => sectionLabel(r.sections) },
    ],
    fields: [
      { name: "teacher_id", label: "Teacher", type: "relation", required: true, relation: REL.teacher },
      { name: "subject_id", label: "Subject", type: "relation", required: true, relation: REL.subject },
      {
        name: "section_id", label: "Class (same semester)", type: "relation", required: true,
        relation: {
          ...REL.section, cacheKey: "ta-section-by-subject", deps: ["subject_id"],
          clientFilter: (rows, v) => {
            const semId = v.subject_id ? subjectsMeta.data?.get(v.subject_id) : undefined;
            return semId ? rows.filter((r) => r.semester_id === semId) : rows;
          },
        },
      },
    ],
    canCreate: true, canEdit: true, canDelete: true,
    emptyText: "Assign a teacher to each subject and section before they can mark attendance or publish assignments.",
  };
  return <TabsPage title="Class & Section Management" description="Set up semesters and sections, then assign teachers to their classes." tabs={[
    { key: "semesters", label: "Semesters", render: () => <CrudPage config={semesters} /> },
    { key: "sections", label: "Sections", render: () => <CrudPage config={sections} /> },
    { key: "teaching", label: "Teaching assignments", render: () => <CrudPage config={assignments} /> },
  ]} />;
}

function AdminTimetableGrid() {
  const list = useQuery({
    queryKey: ["admin-timetable-grid"],
    queryFn: async () => {
      const { data, error } = await db
        .from("timetables")
        .select("*, subjects(name, code), sections(name, semesters(number, courses(name))), teachers(profiles(full_name))")
        .order("start_time")
        .limit(500);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const used = new Set((list.data ?? []).map((r) => r.day_of_week as number));
  const days = DAYS.map((name, i) => ({ name, no: i + 1 })).filter((d) => d.no <= 6 || used.has(d.no));
  if (list.isError) return <Panel><ErrorState message={friendlyError(list.error)} onRetry={() => void list.refetch()} /></Panel>;
  if (list.isLoading) return <Panel><ListSkeleton rows={6} /></Panel>;
  if (!list.data?.length) return <Panel><EmptyState icon={CalendarDays} title="No classes scheduled yet" text="Add lectures in the Schedule tab to see the weekly grid." /></Panel>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {days.map((d) => {
        const slots = list.data.filter((r) => r.day_of_week === d.no);
        return (
          <Panel key={d.no} title={d.name}>
            {slots.length === 0 ? (
              <p className="text-sm text-muted-foreground">No classes.</p>
            ) : (
              <ul className="space-y-2.5">
                {slots.map((s) => (
                  <li key={s.id} className="rounded-lg border-l-3 border-primary bg-muted/60 px-3 py-2">
                    <p className="text-sm font-medium">{s.subjects?.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {fmtTime(s.start_time)}–{fmtTime(s.end_time)} · {sectionLabel(s.sections)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[s.teachers?.profiles?.full_name, s.room ? `Room ${s.room}` : null].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        );
      })}
    </div>
  );
}

export function AdminTimetablePage() {
  const sectionsList = useQuery({
    queryKey: ["filter-sections"],
    staleTime: 60_000,
    queryFn: async () => ((await db.from("sections").select("id, name, semester_id, semesters(number, courses(name))").order("name")).data ?? []) as Row[],
  });
  const sectionSemesterMap = new Map<string, string>((sectionsList.data ?? []).map((s) => [s.id as string, s.semester_id as string]));

  const config: CrudConfig = {
    id: "admin-timetable", table: "timetables", select: "*, subjects(name, code), sections(name, semesters(number, courses(name))), teachers(profiles(full_name))", noun: "Lecture",
    orderBy: { column: "day_of_week", ascending: true },
    filters: [
      { key: "day_of_week", label: "Day", options: DAY_OPTIONS, apply: (q, v) => q.eq("day_of_week", Number(v)) },
      ...(sectionsList.data?.length ? [{ key: "section_id", label: "Class", options: sectionsList.data.map((s) => ({ value: s.id as string, label: sectionLabel(s) })), apply: (q: any, v: string) => q.eq("section_id", v) }] : []),
    ],
    columns: [
      { label: "Day", value: (r) => DAYS[r.day_of_week - 1], sort: "day_of_week" },
      { label: "Time", value: (r) => `${fmtTime(r.start_time)}–${fmtTime(r.end_time)}`, sort: "start_time" },
      { label: "Subject", value: (r) => r.subjects?.name },
      { label: "Class", value: (r) => sectionLabel(r.sections) },
      { label: "Teacher", value: (r) => r.teachers?.profiles?.full_name },
      { label: "Room", value: (r) => r.room },
    ],
    fields: [
      { name: "section_id", label: "Class", type: "relation", required: true, relation: REL.section },
      {
        name: "subject_id", label: "Subject (same semester)", type: "relation", required: true,
        relation: {
          ...REL.subject, cacheKey: "tt-subject-by-section", deps: ["section_id"],
          clientFilter: (rows, v) => {
            const semId = v.section_id ? sectionSemesterMap.get(v.section_id) : undefined;
            return semId ? rows.filter((r) => r.semester_id === semId) : rows;
          },
        },
      },
      { name: "teacher_id", label: "Teacher", type: "relation", relation: REL.teacher },
      { name: "day_of_week", label: "Day", type: "select", required: true, default: "1", options: DAY_OPTIONS },
      { name: "start_time", label: "Starts at", type: "time", required: true },
      { name: "end_time", label: "Ends at", type: "time", required: true },
      { name: "room", label: "Room" },
    ],
    beforeSave: (p) => {
      if (p.end_time <= p.start_time) throw new Error("The end time must be after the start time.");
      return { ...p, day_of_week: Number(p.day_of_week) };
    },
    canCreate: true, canEdit: true, canDelete: true,
  };
  return <TabsPage title="Timetable Management" description="Schedule classes throughout the week and inspect the weekly grid." tabs={[
    { key: "list", label: "Schedule", render: () => <CrudPage config={config} /> },
    { key: "grid", label: "Weekly grid", render: () => <AdminTimetableGrid /> },
  ]} />;
}
