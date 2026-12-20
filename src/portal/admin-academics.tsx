import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";

import { EmptyState, ListSkeleton, PageHeader, Panel } from "@/components/common";
import { CrudPage, TabsPage, type CrudConfig } from "@/components/crud/CrudPage";
import { db, DAYS, fmtTime, type Row } from "@/lib/db";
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
  const courses: CrudConfig = {
    id: "courses", table: "courses", select: "*, departments(name)", noun: "Course", orderBy: { column: "name", ascending: true }, searchColumns: ["name", "code"],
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
  const semesters: CrudConfig = {
    id: "semesters", table: "semesters", select: "*, courses(name)", noun: "Semester", orderBy: { column: "number", ascending: true },
    columns: [{ label: "Course", value: (r) => r.courses?.name }, { label: "Semester", value: (r) => r.number, sort: "number" }],
    fields: [{ name: "course_id", label: "Course", type: "relation", required: true, relation: REL.course }, { name: "number", label: "Semester number", type: "number", required: true, default: 1, min: 1, max: 20 }],
    canCreate: true, canEdit: true, canDelete: true,
  };
  const sections: CrudConfig = {
    id: "sections", table: "sections", select: "*, semesters(number, courses(name))", noun: "Section", orderBy: { column: "name", ascending: true },
    columns: [{ label: "Section", value: (r) => r.name, sort: "name" }, { label: "Semester", value: (r) => semesterLabel(r.semesters) }],
    fields: [{ name: "semester_id", label: "Semester", type: "relation", required: true, relation: REL.semester }, { name: "name", label: "Section name", required: true, placeholder: "e.g. A" }],
    canCreate: true, canEdit: true, canDelete: true,
  };
  const assignments: CrudConfig = {
    id: "teacher-assignments", table: "teacher_assignments", select: "*, teachers(profiles(full_name)), subjects(name, code), sections(name, semesters(number, courses(name)))", noun: "Teaching assignment",
    columns: [
      { label: "Teacher", value: (r) => r.teachers?.profiles?.full_name },
      { label: "Subject", value: (r) => subjectLabel(r.subjects) },
      { label: "Class", value: (r) => sectionLabel(r.sections) },
    ],
    fields: [
      { name: "teacher_id", label: "Teacher", type: "relation", required: true, relation: REL.teacher },
      { name: "subject_id", label: "Subject", type: "relation", required: true, relation: REL.subject },
      { name: "section_id", label: "Class", type: "relation", required: true, relation: REL.section },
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

export function AdminTimetablePage() {
  const config: CrudConfig = {
    id: "admin-timetable", title: "Timetable Management", description: "Schedule classes throughout the week.", table: "timetables", select: "*, subjects(name, code), sections(name, semesters(number, courses(name))), teachers(profiles(full_name))", noun: "Lecture",
    orderBy: { column: "day_of_week", ascending: true },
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
      { name: "subject_id", label: "Subject", type: "relation", required: true, relation: REL.subject },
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
  return <CrudPage config={config} />;
}
