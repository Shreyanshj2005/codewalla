import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Check, Download, Upload } from "lucide-react";
import { toast } from "sonner";

import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from "@/components/common";
import { CrudPage, TabsPage, type CrudConfig } from "@/components/crud/CrudPage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { db, downloadCsv, downloadStored, fmtDate, fmtDateTime, friendlyError, money, today, type Row } from "@/lib/db";
import { gradeFor } from "@/lib/grading";
import { useMe } from "@/lib/session";
import { REL, sectionLabel, subjectLabel, uploadFile, submissionFolder } from "./configs";
import { useMyClasses } from "./shared";

const NONE = "00000000-0000-0000-0000-000000000000";
type Column = { label: string; value: (r: Row) => string | number | null | undefined };

function DataTable({ title, rows, columns, loading, error }: {
  title: string; rows: Row[]; columns: Column[]; loading?: boolean; error?: unknown;
}) {
  async function exportPdf() {
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const doc = new jsPDF();
      doc.text(title, 14, 16);
      autoTable(doc, { startY: 22, head: [columns.map(c => c.label)], body: rows.map(r => columns.map(c => String(c.value(r) ?? ""))) });
      doc.save(title.toLowerCase().replace(/\s+/g, "-") + ".pdf");
    } catch {
      toast.error("The PDF could not be created.");
    }
  }
  return <Panel title={title} action={<div className="flex gap-2"><Button size="sm" variant="outline" disabled={!rows.length} onClick={() =>
    downloadCsv(title.toLowerCase().replace(/\s+/g, "-"), columns.map(c => c.label), rows.map(r => columns.map(c => c.value(r))))}><Download /> CSV</Button>
    <Button size="sm" variant="outline" disabled={!rows.length} onClick={() => void exportPdf()}><Download /> PDF</Button></div>}>
    {loading ? <ListSkeleton /> : error ? <ErrorState message={friendlyError(error)} /> : !rows.length ?
      <EmptyState title="No records yet" text="Records will appear here when available." /> :
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b text-muted-foreground"><tr>{columns.map(c => <th key={c.label} className="px-3 py-2 font-medium">{c.label}</th>)}</tr></thead><tbody>
        {rows.map((r, i) => <tr key={r.id ?? i} className="border-b last:border-0">{columns.map(c => <td key={c.label} className="px-3 py-3">{c.value(r) ?? "—"}</td>)}</tr>)}
      </tbody></table></div>}
  </Panel>;
}

export function MyClassesPage() {
  const classes = useMyClasses();
  return <><PageHeader title="My Classes" description="Your teaching assignments and class groups." />
    <DataTable title="Assigned classes" rows={classes.data ?? []} loading={classes.isLoading} error={classes.error}
      columns={[{ label: "Subject", value: r => r.subject?.name }, { label: "Class", value: r => r.section }, { label: "Credits", value: r => r.subject?.credits }]} /></>;
}

export function MySubjectsPage() {
  const me = useMe();
  const classes = useMyClasses();
  const subjects = useQuery({ queryKey: ["my-subjects", me.student?.semester_id], enabled: me.role === "student",
    queryFn: async () => {
      const { data, error } = await db.from("subjects").select("*").eq("semester_id", me.student?.semester_id ?? NONE).order("name");
      if (error) throw error;
      return data ?? [];
    } });
  const rows = me.role === "student" ? subjects.data ?? [] : [...new Map((classes.data ?? []).map(c => [c.subject_id, c.subject])).values()];
  return <><PageHeader title="My Subjects" description="Subjects in your current academic program." />
    <DataTable title="Subjects" rows={rows} loading={me.role === "student" ? subjects.isLoading : classes.isLoading}
      error={me.role === "student" ? subjects.error : classes.error}
      columns={[{ label: "Subject", value: r => r.name }, { label: "Code", value: r => r.code }, { label: "Credits", value: r => r.credits }]} /></>;
}

export function AttendancePage() {
  const me = useMe();
  const classes = useMyClasses();
  const client = useQueryClient();
  const [classId, setClassId] = useState("");
  const [date, setDate] = useState(today());
  const [marks, setMarks] = useState<Record<string, string>>({});
  const selected = classes.data?.find(c => c.id === classId);
  const roster = useQuery({ queryKey: ["attendance-roster", selected?.section_id, selected?.subject_id, date], enabled: !!selected && me.role === "teacher",
    queryFn: async () => {
      const [students, session] = await Promise.all([
        db.from("v_students").select("id, full_name, enrollment_no").eq("section_id", selected!.section_id).eq("status", "active").order("full_name"),
        db.from("attendance").select("id").eq("section_id", selected!.section_id).eq("subject_id", selected!.subject_id).eq("date", date).maybeSingle(),
      ]);
      if (students.error) throw students.error;
      if (session.error) throw session.error;
      const records = session.data ? await db.from("attendance_records").select("student_id,status").eq("attendance_id", session.data.id) : { data: [], error: null };
      if (records.error) throw records.error;
      return { students: students.data ?? [], sessionId: session.data?.id, statuses: Object.fromEntries((records.data ?? []).map(r => [r.student_id, r.status])) as Record<string, string> };
    } });
  const save = useMutation({ mutationFn: async () => {
    if (!selected || !roster.data || !date) throw new Error("Select a class and date first.");
    let id = roster.data.sessionId;
    if (!id) {
      const { data, error } = await db.from("attendance").insert({ section_id: selected.section_id, subject_id: selected.subject_id, teacher_id: me.teacher?.id, date }).select("id").single();
      if (error) throw error;
      id = data.id;
    }
    const records = roster.data.students.map(s => ({ attendance_id: id, student_id: s.id, status: marks[s.id] ?? roster.data!.statuses[s.id] ?? "present", updated_by: me.userId }));
    if (records.length) {
      const { error } = await db.from("attendance_records").upsert(records, { onConflict: "attendance_id,student_id" });
      if (error) throw error;
    }
  }, onSuccess: () => { setMarks({}); void client.invalidateQueries({ queryKey: ["attendance-roster"] }); void client.invalidateQueries({ queryKey: ["dashboard"] }); toast.success("Attendance saved"); },
    onError: e => toast.error(friendlyError(e)) });
  const history = useQuery({ queryKey: ["attendance-history", me.role, me.student?.id], enabled: me.role !== "teacher",
    queryFn: async () => {
      let q = db.from("attendance_records").select("id,status,students(profiles(full_name),enrollment_no),attendance(date,subjects(name))").order("created_at", { ascending: false }).limit(500);
      if (me.role === "student") q = q.eq("student_id", me.student?.id ?? NONE);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    } });
  if (me.role !== "teacher") return <><PageHeader title="Attendance" description="Review recorded attendance by class and date." />
    <DataTable title="Attendance history" rows={history.data ?? []} loading={history.isLoading} error={history.error}
      columns={[...(me.role === "admin" ? [{ label: "Student", value: (r: Row) => r.students?.profiles?.full_name }] : []),
        { label: "Date", value: r => fmtDate(r.attendance?.date) }, { label: "Subject", value: r => r.attendance?.subjects?.name }, { label: "Status", value: r => r.status }]} /></>;
  return <><PageHeader title="Attendance Management" description="Select an assigned class and date to record attendance." />
    <Panel title="Class register"><div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="class">Class and subject</Label><select id="class" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={classId} onChange={e => { setClassId(e.target.value); setMarks({}); }}>
        <option value="">Select a class</option>{(classes.data ?? []).map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="date">Date</Label><Input id="date" type="date" value={date} onChange={e => { setDate(e.target.value); setMarks({}); }} /></div>
    </div>
    {classes.error && <ErrorState message={friendlyError(classes.error)} />}
    {selected && (roster.isLoading ? <ListSkeleton /> : roster.error ? <ErrorState message={friendlyError(roster.error)} /> : !roster.data?.students.length ? <EmptyState title="No students in this class" /> :
      <div className="mt-5 space-y-3">{roster.data.students.map(s => <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div><p className="font-medium">{s.full_name}</p><p className="text-xs text-muted-foreground">{s.enrollment_no}</p></div>
        <select aria-label={`Attendance for ${s.full_name}`} className="rounded-md border bg-background px-3 py-2 text-sm" value={marks[s.id] ?? roster.data!.statuses[s.id] ?? "present"} onChange={e => setMarks(m => ({ ...m, [s.id]: e.target.value }))}>
          <option value="present">Present</option><option value="absent">Absent</option><option value="leave">On leave</option></select>
      </div>)}<Button disabled={save.isPending || !date} onClick={() => save.mutate()}><Check /> Save attendance</Button></div>)}
    </Panel></>;
}

export function AssignmentsPage() {
  const me = useMe();
  const classes = useMyClasses();
  const client = useQueryClient();
  const [active, setActive] = useState<Row | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const student = me.role === "student";
  const assignments = useQuery({ queryKey: ["student-assignments", me.student?.id], enabled: student, queryFn: async () => {
    const [a, s] = await Promise.all([
      db.from("assignments").select("*,subjects(name)").eq("section_id", me.student?.section_id ?? NONE).eq("status", "published").order("due_at"),
      db.from("assignment_submissions").select("*").eq("student_id", me.student?.id ?? NONE),
    ]);
    if (a.error) throw a.error;
    if (s.error) throw s.error;
    return (a.data ?? []).map(r => ({ ...r, submission: (s.data ?? []).find(x => x.assignment_id === r.id) }));
  } });
  const submit = useMutation({ mutationFn: async () => {
    if (!active || !me.student || !file) throw new Error("Choose a file to submit.");
    const stored = await uploadFile("submissions", submissionFolder(me, active.id), file);
    const { error } = await db.from("assignment_submissions").upsert({ assignment_id: active.id, student_id: me.student.id, ...stored, notes }, { onConflict: "assignment_id,student_id" });
    if (error) throw error;
  }, onSuccess: () => { setActive(null); setFile(null); setNotes(""); void client.invalidateQueries({ queryKey: ["student-assignments"] }); void client.invalidateQueries({ queryKey: ["dashboard"] }); toast.success("Assignment submitted"); },
    onError: e => toast.error(friendlyError(e)) });
  const teacher = me.role === "teacher";
  const config: CrudConfig = {
    id: "assignments-" + me.role, table: "assignments", select: "*,subjects(name,code),sections(name,semesters(number,courses(name)))", noun: "Assignment",
    title: "Assignments", description: "Manage assignments and deadlines.", searchColumns: ["title", "description"], orderBy: { column: "due_at" },
    filter: q => teacher ? q.eq("teacher_id", me.teacher?.id ?? NONE) : q,
    columns: [{ label: "Title", value: r => r.title, sort: "title" }, { label: "Subject", value: r => subjectLabel(r.subjects) },
      { label: "Class", value: r => sectionLabel(r.sections) }, { label: "Due", value: r => fmtDateTime(r.due_at), sort: "due_at" }, { label: "Status", value: r => r.status }],
    fields: [{ name: "title", label: "Title", required: true }, { name: "description", label: "Instructions", type: "textarea", full: true },
      { name: "subject_id", label: "Subject", type: "relation", required: true, relation: teacher ? { ...REL.subject, filter: q => q.in("id", (classes.data ?? []).map(c => c.subject_id).concat(NONE)) } : REL.subject },
      { name: "section_id", label: "Class", type: "relation", required: true, relation: teacher ? { ...REL.section, filter: q => q.in("id", (classes.data ?? []).map(c => c.section_id).concat(NONE)) } : REL.section },
      ...(!teacher ? [{ name: "teacher_id", label: "Teacher", type: "relation" as const, required: true, relation: REL.teacher }] : []),
      { name: "due_at", label: "Deadline", type: "datetime", required: true }, { name: "max_marks", label: "Maximum marks", type: "number", min: 1, default: 100, required: true },
      { name: "status", label: "Status", type: "select", default: "published", options: [{ value: "draft", label: "Draft" }, { value: "published", label: "Published" }] }],
    canCreate: true, canEdit: true, canDelete: true,
    beforeSave: p => teacher ? { ...p, teacher_id: me.teacher?.id } : p,
  };
  if (!student) return <TabsPage title="Assignment Management" tabs={[
    { key: "assignments", label: "Assignments", render: () => <CrudPage config={config} /> },
    { key: "submissions", label: "Submissions", render: () => <SubmissionsPage /> },
  ]} />;
  return <><PageHeader title="Assignments" description="Review instructions, deadlines and your submission feedback." />
    <Panel title="Your assignments">{assignments.isLoading ? <ListSkeleton /> : assignments.error ? <ErrorState message={friendlyError(assignments.error)} /> : !assignments.data?.length ? <EmptyState title="No assignments yet" /> :
      <div className="space-y-4">{assignments.data.map(a => <div key={a.id} className="rounded-lg border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{a.title}</h3><StatusBadge status={a.submission ? "submitted" : "pending"} /></div>
        <p className="mt-1 text-sm text-muted-foreground">{a.subjects?.name} · Due {fmtDateTime(a.due_at)}</p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{a.description}</p>
        {a.submission?.marks != null && <p className="mt-2 text-sm">Marks {a.submission.marks}/{a.max_marks} · {a.submission.feedback}</p>}
        <Button className="mt-3" size="sm" variant="outline" onClick={() => { setActive(a); setFile(null); setNotes(""); }}>{a.submission ? "Update submission" : "Submit assignment"}</Button>
      </div>)}</div>}
    </Panel>
    {active && <Panel title={`Submit ${active.title}`} className="mt-4"><div className="space-y-3">
      <Label htmlFor="upload">Assignment file, up to 20 MB</Label><Input id="upload" type="file" onChange={e => setFile(e.target.files?.[0] ?? null)} />
      <Label htmlFor="notes">Notes</Label><Textarea id="notes" value={notes} onChange={e => setNotes(e.target.value)} />
      <div className="flex gap-2"><Button disabled={!file || submit.isPending} onClick={() => submit.mutate()}><Upload /> Submit</Button><Button variant="outline" onClick={() => setActive(null)}>Cancel</Button></div>
    </div></Panel>}
  </>;
}

function SubmissionsPage() {
  const me = useMe();
  const config: CrudConfig = {
    id: "submissions-" + me.role, table: "assignment_submissions", select: "*,assignments(title,max_marks,teacher_id),students(profiles(full_name),enrollment_no)",
    noun: "Submission", searchColumns: ["notes", "feedback"], orderBy: { column: "submitted_at" },
    filter: q => q,
    columns: [{ label: "Assignment", value: r => r.assignments?.title }, { label: "Student", value: r => r.students?.profiles?.full_name },
      { label: "Submitted", value: r => fmtDateTime(r.submitted_at) }, { label: "Marks", value: r => r.marks }, { label: "Feedback", value: r => r.feedback }],
    fields: [{ name: "marks", label: "Marks", type: "number", min: 0 }, { name: "feedback", label: "Feedback", type: "textarea" }],
    canEdit: r => me.role === "admin" || r.assignments?.teacher_id === me.teacher?.id,
    beforeSave: (p, { editing }) => {
      if (p.marks != null && p.marks > (editing?.assignments?.max_marks ?? 100)) throw new Error("Marks exceed the maximum.");
      return { ...p, graded_at: new Date().toISOString(), graded_by: me.userId };
    },
    rowActions: [{ label: "Download file", icon: Download, show: r => !!r.file_path, run: r => downloadStored("submissions", r.file_path, r.file_name) }],
  };
  return <CrudPage config={config} />;
}

export function MarksPage() {
  const me = useMe();
  const student = me.role === "student";
  const config: CrudConfig = {
    id: "results-" + me.role, table: "examination_results", select: "*,examinations(name,max_marks,subject_id,section_id),students(profiles(full_name),enrollment_no)",
    title: student ? "Results & Grades" : "Marks & Grading", description: student ? "Your published examination results." : "Enter and review examination marks.",
    noun: "Result", orderBy: { column: "created_at" },
    filter: q => student ? q.eq("student_id", me.student?.id ?? NONE) : q,
    columns: [{ label: "Examination", value: r => r.examinations?.name }, ...(!student ? [{ label: "Student", value: (r: Row) => r.students?.profiles?.full_name }] : []),
      { label: "Marks", value: r => `${r.marks}/${r.examinations?.max_marks ?? "—"}` }, { label: "Grade", value: r => r.grade }, { label: "Remarks", value: r => r.remarks }],
    fields: [{ name: "examination_id", label: "Examination", type: "relation", required: true, only: "create", relation: { table: "examinations", select: "id,name,max_marks", label: r => r.name } },
      { name: "student_id", label: "Student", type: "relation", required: true, only: "create", relation: REL.student },
      { name: "marks", label: "Marks", type: "number", min: 0, required: true }, { name: "remarks", label: "Remarks", type: "textarea" }],
    canCreate: !student, canEdit: !student, canDelete: me.role === "admin",
    beforeSave: async (p, { editing }) => {
      const exam = editing?.examinations ?? (await db.from("examinations").select("max_marks,section_id").eq("id", p.examination_id).single()).data;
      if (!exam || p.marks > exam.max_marks) throw new Error("Marks must be within the examination maximum.");
      return { ...p, grade: gradeFor(Number(p.marks), exam.max_marks), entered_by: me.userId };
    },
  };
  return <CrudPage config={config} />;
}

export function FeesPage() {
  const me = useMe();
  const student = me.role === "student";
  const structures: CrudConfig = {
    id: "fee-structures", table: "fee_structures", select: "*,courses(name),semesters(number)", noun: "Fee structure",
    columns: [{ label: "Name", value: r => r.name }, { label: "Course", value: r => r.courses?.name }, { label: "Amount", value: r => money(r.amount) }, { label: "Due", value: r => fmtDate(r.due_date) }],
    fields: [{ name: "name", label: "Fee name", required: true }, { name: "course_id", label: "Course", type: "relation", required: true, relation: REL.course },
      { name: "semester_id", label: "Semester", type: "relation", relation: REL.semester }, { name: "amount", label: "Amount", type: "number", min: 0.01, required: true },
      { name: "due_date", label: "Due date", type: "date", required: true }], canCreate: true, canEdit: true, canDelete: true,
  };
  const payments: CrudConfig = {
    id: "fee-payments-" + me.role, table: "fee_payments", select: "*,fee_structures(name),students(profiles(full_name))", noun: "Payment",
    filter: q => student ? q.eq("student_id", me.student?.id ?? NONE) : q,
    columns: [...(!student ? [{ label: "Student", value: (r: Row) => r.students?.profiles?.full_name }] : []),
      { label: "Fee", value: r => r.fee_structures?.name }, { label: "Amount", value: r => money(r.amount) }, { label: "Status", value: r => r.status },
      { label: "Method", value: r => r.method }, { label: "Date", value: r => fmtDate(r.paid_at) }],
    fields: [{ name: "student_id", label: "Student", type: "relation", required: true, relation: REL.student },
      { name: "fee_structure_id", label: "Fee", type: "relation", required: true, relation: { table: "fee_structures", select: "id,name", label: r => r.name } },
      { name: "amount", label: "Amount", type: "number", min: 0.01, required: true },
      { name: "method", label: "Method", type: "select", default: "cash", options: ["cash","bank_transfer","cheque","upi","card"].map(v => ({ value: v, label: v.replace("_", " ") })) },
      { name: "status", label: "Status", type: "select", default: "pending", options: ["pending","paid","failed"].map(v => ({ value: v, label: v })) },
      { name: "reference", label: "Reference" }],
    canCreate: !student, canEdit: !student, canDelete: false, beforeSave: p => ({ ...p, recorded_by: me.userId }),
  };
  const dues = useQuery({ queryKey: ["student-fees", me.student?.id], enabled: student, queryFn: async () => {
    const { data, error } = await db.from("v_student_fees").select("*").eq("student_id", me.student?.id ?? NONE);
    if (error) throw error;
    return data ?? [];
  } });
  if (student) return <><PageHeader title="Fee Management" description="Review your fee dues and payment history." />
    <DataTable title="Fee summary" rows={dues.data ?? []} loading={dues.isLoading} error={dues.error}
      columns={[{ label: "Fee", value: r => r.fee_name ?? r.name }, { label: "Amount", value: r => money(r.amount) }, { label: "Paid", value: r => money(r.paid) }, { label: "Balance", value: r => money(Math.max(0, r.amount - r.paid)) }]} />
    <div className="mt-4"><CrudPage config={payments} /></div></>;
  return <TabsPage title="Fee Management" tabs={[{ key: "structures", label: "Fee structures", render: () => <CrudPage config={structures} /> },
    { key: "payments", label: "Payments", render: () => <CrudPage config={payments} /> }]} />;
}

export function PerformancePage() {
  const me = useMe();
  const query = useQuery({ queryKey: ["performance", me.userId], queryFn: async () => {
    const { data, error } = await db.from("examination_results").select("id,marks,grade,students(profiles(full_name),enrollment_no),examinations(name,max_marks)").limit(500);
    if (error) throw error;
    return data ?? [];
  } });
  return <><PageHeader title="Student Performance" description="Review examination performance for your classes." />
    <DataTable title="Examination performance" rows={query.data ?? []} loading={query.isLoading} error={query.error}
      columns={[{ label: "Student", value: r => r.students?.profiles?.full_name }, { label: "Examination", value: r => r.examinations?.name },
        { label: "Marks", value: r => `${r.marks}/${r.examinations?.max_marks}` }, { label: "Grade", value: r => r.grade }]} /></>;
}

export function ReportsPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [kind, setKind] = useState("attendance");
  const query = useQuery({ queryKey: ["reports", kind, from, to], queryFn: async () => {
    const table = kind === "attendance" ? "v_attendance_daily" : kind === "fees" ? "fee_payments" : kind === "results" ? "examination_results" : "assignment_submissions";
    const dateColumn = kind === "attendance" ? "date" : kind === "fees" ? "paid_at" : kind === "results" ? "created_at" : "submitted_at";
    let q = db.from(table).select("*").limit(1000);
    if (from) q = q.gte(dateColumn, from);
    if (to) q = q.lte(dateColumn, kind === "attendance" ? to : to + "T23:59:59");
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  } });
  const columns: Column[] = kind === "attendance" ? [{ label: "Date", value: r => fmtDate(r.date) }, { label: "Present", value: r => r.present_count }, { label: "Marked", value: r => r.total_marked }] :
    kind === "fees" ? [{ label: "Date", value: r => fmtDate(r.paid_at) }, { label: "Amount", value: r => money(r.amount) }, { label: "Status", value: r => r.status }] :
    kind === "results" ? [{ label: "Date", value: r => fmtDate(r.created_at) }, { label: "Marks", value: r => r.marks }, { label: "Grade", value: r => r.grade }] :
    [{ label: "Date", value: r => fmtDate(r.submitted_at) }, { label: "Marks", value: r => r.marks }, { label: "Feedback", value: r => r.feedback }];
  return <><PageHeader title="Reports & Analytics" description="Filter and export academic and financial records." />
    <Panel title="Report filters"><div className="grid gap-3 sm:grid-cols-3">
      <div><Label htmlFor="kind">Report</Label><select id="kind" className="h-10 w-full rounded-md border bg-background px-3" value={kind} onChange={e => setKind(e.target.value)}>
        <option value="attendance">Attendance</option><option value="fees">Fee payments</option><option value="results">Results</option><option value="assignments">Assignments</option></select></div>
      <div><Label htmlFor="from">From</Label><Input id="from" type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
      <div><Label htmlFor="to">To</Label><Input id="to" type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
    </div></Panel>
    <div className="mt-4"><DataTable title="Report records" rows={query.data ?? []} loading={query.isLoading} error={query.error} columns={columns} /></div></>;
}
