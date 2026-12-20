import type { Field, Relation } from "@/components/crud/CrudPage";
import { db, safeFileName, type Row } from "@/lib/db";
import type { ActiveMe } from "@/lib/session";

export const sectionLabel = (r: Row | null | undefined) =>
  r ? [r.semesters?.courses?.name, r.semesters?.number ? `Sem ${r.semesters.number}` : null, r.name ? `Sec ${r.name}` : null].filter(Boolean).join(" · ") : "—";
export const semesterLabel = (r: Row | null | undefined) => (r ? `${r.courses?.name ?? "Course"} · Sem ${r.number}` : "—");
export const subjectLabel = (r: Row | null | undefined) => (r ? `${r.code ? `${r.code} — ` : ""}${r.name}` : "—");

export const REL = {
  department: { table: "departments", select: "id, name", label: (r) => r.name, order: "name" },
  course: { table: "courses", select: "id, name, code", label: (r) => `${r.name} (${r.code})`, order: "name" },
  semester: { table: "semesters", select: "id, number, courses(name)", label: semesterLabel, order: "number" },
  section: { table: "sections", select: "id, name, semesters(number, courses(name))", label: sectionLabel, order: "name" },
  subject: { table: "subjects", select: "id, name, code", label: subjectLabel, order: "name" },
  teacher: { table: "v_teachers", select: "id, full_name, employee_no", label: (r) => `${r.full_name} (${r.employee_no})`, order: "full_name" },
  student: { table: "v_students", select: "id, full_name, enrollment_no", label: (r) => `${r.full_name} (${r.enrollment_no})`, order: "full_name" },
  person: { table: "profiles", select: "id, full_name, email", label: (r) => `${r.full_name} — ${r.email}`, order: "full_name" },
} satisfies Record<string, Relation>;

export const DAY_OPTIONS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((label, i) => ({ value: String(i + 1), label }));

/** Class placement fields shared by the student form: each list narrows to the choice above it. */
export const PLACEMENT_FIELDS: Field[] = [
  { name: "department_id", label: "Department", type: "relation", relation: REL.department },
  { name: "course_id", label: "Course", type: "relation", relation: { ...REL.course, deps: ["department_id"], filter: (q, v) => (v.department_id ? q.eq("department_id", v.department_id) : q) } },
  { name: "semester_id", label: "Semester", type: "relation", relation: { ...REL.semester, deps: ["course_id"], filter: (q, v) => (v.course_id ? q.eq("course_id", v.course_id) : q) } },
  { name: "section_id", label: "Section", type: "relation", relation: { ...REL.section, deps: ["semester_id"], filter: (q, v) => (v.semester_id ? q.eq("semester_id", v.semester_id) : q) } },
];

/** Stores a chosen file privately and returns where it was saved. */
export async function uploadFile(bucket: string, folder: string, file: File): Promise<{ file_path: string; file_name: string }> {
  if (file.size > 20 * 1024 * 1024) throw new Error("Files can be up to 20 MB.");
  const path = `${folder}/${safeFileName(file.name)}`;
  const { error } = await db.storage.from(bucket).upload(path, file, { upsert: true, contentType: file.type || "application/octet-stream" });
  if (error) throw new Error("The file couldn't be uploaded. Please try again.");
  return { file_path: path, file_name: file.name };
}

export const materialFolder = (me: ActiveMe) => `${me.institution.id}/${crypto.randomUUID()}`;
export const submissionFolder = (me: ActiveMe, assignmentId: string) => `${me.institution.id}/${assignmentId}/${me.userId}`;
