import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Award, Banknote, BookOpen, Check, ClipboardCheck, Download, FileText, GraduationCap, Loader2, Search, Upload, Users } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ChartCard } from "@/components/charts";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, PercentBar, StatCard, StatusBadge } from "@/components/common";
import { CrudPage, TabsPage, useUrlState, type CrudConfig } from "@/components/crud/CrudPage";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { attendancePercent, classesNeeded, isShortage } from "@/lib/attendance";
import { db, downloadCsv, downloadStored, fmtDate, fmtDateTime, fmtMonth, friendlyError, money, today, type Row } from "@/lib/db";
import { gradeFor, PASS_PERCENT } from "@/lib/grading";
import { useMe } from "@/lib/session";
import { NONE_ID, REL, sectionLabel, subjectLabel, submissionFolder, uploadFile, useDirectory, useStudentsMap } from "./configs";
import { useMyClasses } from "./shared";

type Column = { label: string; value: (r: Row) => string | number | null | undefined; render?: (r: Row) => React.ReactNode };

function DataTable({ title, description, rows, columns, loading, error, searchable = true, actions }: {
  title: string; description?: string; rows: Row[]; columns: Column[]; loading?: boolean; error?: unknown; searchable?: boolean; actions?: React.ReactNode;
}) {
  const me = useMe();
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => columns.some((c) => String(c.value(r) ?? "").toLowerCase().includes(q)));
  }, [rows, columns, search]);

  async function exportPdf() {
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const doc = new jsPDF({ orientation: columns.length > 6 ? "landscape" : "portrait" });
      doc.setFontSize(14);
      doc.text(`${me.institution.name} — ${title}`, 14, 15);
      doc.setFontSize(9);
      doc.setTextColor(100);
      doc.text(`Generated ${fmtDateTime(new Date().toISOString())} · ${filtered.length} record(s)`, 14, 21);
      autoTable(doc, {
        startY: 26,
        head: [columns.map((c) => c.label)],
        body: filtered.map((r) => columns.map((c) => String(c.value(r) ?? "—"))),
      });
      doc.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`);
    } catch {
      toast.error("The PDF could not be created.");
    }
  }

  return (
    <Panel
      title={title}
      description={description ?? (rows.length ? `${filtered.length} of ${rows.length} record(s)` : undefined)}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <Button
            size="sm"
            variant="outline"
            disabled={!filtered.length}
            onClick={() =>
              downloadCsv(
                title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                columns.map((c) => c.label),
                filtered.map((r) => columns.map((c) => c.value(r))),
              )
            }
          >
            <Download /> CSV
          </Button>
          <Button size="sm" variant="outline" disabled={!filtered.length} onClick={() => void exportPdf()}>
            <Download /> PDF
          </Button>
        </div>
      }
    >
      {searchable && rows.length > 5 && (
        <div className="relative mb-3 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input aria-label={`Filter ${title}`} className="h-9 pl-8" placeholder="Filter records…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      )}
      {loading ? (
        <ListSkeleton />
      ) : error ? (
        <ErrorState message={friendlyError(error)} />
      ) : !filtered.length ? (
        <EmptyState title={search ? "No matching records" : "No records yet"} text={search ? "Try a different filter." : "Records will appear here when available."} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-muted-foreground">
              <tr>{columns.map((c) => <th key={c.label} className="whitespace-nowrap px-3 py-2 font-medium">{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {filtered.map((r, i) => (
                <tr key={r.id ?? i} className="border-b last:border-0 hover:bg-muted/40">
                  {columns.map((c) => (
                    <td key={c.label} className="px-3 py-3">{c.render ? c.render(r) : (c.value(r) ?? "—")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

async function downloadReceiptPdf(institution: { name: string; address: string | null; contact_email: string | null }, payment: Row) {
  try {
    const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(institution.name, 14, 18);
    doc.setFontSize(9);
    doc.setTextColor(100);
    if (institution.address) doc.text(institution.address, 14, 24);
    if (institution.contact_email) doc.text(institution.contact_email, 14, 29);
    doc.setTextColor(0);
    doc.setFontSize(13);
    doc.text("Fee Payment Receipt", 14, 42);
    autoTable(doc, {
      startY: 48,
      head: [["Field", "Value"]],
      body: [
        ["Receipt ID", String(payment.id ?? "").slice(0, 8).toUpperCase()],
        ["Student", payment.student_name ?? payment.students?.profiles?.full_name ?? "—"],
        ["Fee", payment.fee_structures?.name ?? payment.fee_name ?? "—"],
        ["Amount", `INR ${Number(payment.amount ?? 0).toLocaleString("en-IN")}`],
        ["Status", String(payment.status ?? "—").toUpperCase()],
        ["Payment method", String(payment.method ?? "—").replace(/_/g, " ").toUpperCase()],
        ["Reference", payment.reference || "—"],
        ["Paid on", fmtDateTime(payment.paid_at)],
      ],
    });
    doc.save(`fee-receipt-${String(payment.id ?? "payment").slice(0, 8)}.pdf`);
  } catch {
    toast.error("The receipt PDF could not be created.");
  }
}

/* ---------------------------------- Classes & Subjects ---------------------------------- */
export function MyClassesPage() {
  const classes = useMyClasses();
  const sectionIds = [...new Set((classes.data ?? []).map((c) => c.section_id))];
  const counts = useQuery({
    queryKey: ["class-student-counts", sectionIds.join(",")],
    enabled: sectionIds.length > 0,
    queryFn: async () => {
      const { data, error } = await db.from("v_students").select("section_id").in("section_id", sectionIds).eq("status", "active");
      if (error) throw error;
      const map = new Map<string, number>();
      for (const r of (data ?? []) as Row[]) map.set(r.section_id as string, (map.get(r.section_id as string) ?? 0) + 1);
      return map;
    },
  });
  return (
    <>
      <PageHeader title="My Classes" description="Your teaching assignments, class groups and active student counts." />
      <DataTable
        title="Assigned classes"
        rows={classes.data ?? []}
        loading={classes.isLoading}
        error={classes.error}
        columns={[
          { label: "Subject", value: (r) => r.subject?.name },
          { label: "Code", value: (r) => r.subject?.code },
          { label: "Class", value: (r) => r.section },
          { label: "Credits", value: (r) => r.subject?.credits },
          { label: "Students", value: (r) => counts.data?.get(r.section_id) ?? 0 },
        ]}
      />
    </>
  );
}

export function MySubjectsPage() {
  const me = useMe();
  const classes = useMyClasses();
  const subjects = useQuery({
    queryKey: ["my-subjects", me.student?.semester_id],
    enabled: me.role === "student",
    queryFn: async () => {
      const { data, error } = await db.from("subjects").select("*").eq("semester_id", me.student?.semester_id ?? NONE_ID).order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const rows = me.role === "student" ? subjects.data ?? [] : [...new Map((classes.data ?? []).map((c) => [c.subject_id, c.subject])).values()];
  return (
    <>
      <PageHeader title="My Subjects" description="Subjects in your current academic program." />
      <DataTable
        title="Subjects"
        rows={rows}
        loading={me.role === "student" ? subjects.isLoading : classes.isLoading}
        error={me.role === "student" ? subjects.error : classes.error}
        columns={[
          { label: "Subject", value: (r) => r.name },
          { label: "Code", value: (r) => r.code },
          { label: "Credits", value: (r) => r.credits },
        ]}
      />
    </>
  );
}

/* ---------------------------------- Attendance ---------------------------------- */
function AttendanceRegister({ onSaved }: { onSaved?: () => void }) {
  const me = useMe();
  const admin = me.role === "admin";
  const classes = useMyClasses();
  const client = useQueryClient();
  const [classKey, setClassKey] = useState("");
  const [date, setDate] = useState(today());
  const [marks, setMarks] = useState<Record<string, string>>({});

  // Admin can pick any section + subject from the same semester.
  const adminOptions = useQuery({
    queryKey: ["admin-attendance-options"],
    enabled: admin,
    queryFn: async () => {
      const [sectionsRes, subjectsRes] = await Promise.all([
        db.from("sections").select("id, name, semester_id, semesters(number, courses(name))").order("name"),
        db.from("subjects").select("id, name, code, semester_id").order("name"),
      ]);
      if (sectionsRes.error) throw sectionsRes.error;
      if (subjectsRes.error) throw subjectsRes.error;
      const out: { id: string; section_id: string; subject_id: string; label: string }[] = [];
      for (const sec of (sectionsRes.data ?? []) as Row[]) {
        for (const sub of (subjectsRes.data ?? []) as Row[]) {
          if (sub.semester_id === sec.semester_id) {
            out.push({ id: `${sec.id}|${sub.id}`, section_id: sec.id, subject_id: sub.id, label: `${sub.name} · ${sectionLabel(sec)}` });
          }
        }
      }
      return out;
    },
  });

  const options = admin ? (adminOptions.data ?? []) : (classes.data ?? []);
  const selected = options.find((c) => c.id === classKey);

  const roster = useQuery({
    queryKey: ["attendance-roster", selected?.section_id, selected?.subject_id, date],
    enabled: !!selected,
    queryFn: async () => {
      const [students, session, overall] = await Promise.all([
        db.from("v_students").select("id, full_name, enrollment_no").eq("section_id", selected!.section_id).eq("status", "active").order("full_name"),
        db.from("attendance").select("id").eq("section_id", selected!.section_id).eq("subject_id", selected!.subject_id).eq("date", date).maybeSingle(),
        db.from("v_student_attendance_overall").select("student_id, percent").eq("section_id", selected!.section_id),
      ]);
      if (students.error) throw students.error;
      if (session.error) throw session.error;
      const records = session.data
        ? await db.from("attendance_records").select("student_id,status").eq("attendance_id", session.data.id)
        : { data: [], error: null };
      if (records.error) throw records.error;
      const pctMap = new Map<string, number | null>(((overall.data ?? []) as Row[]).map((r) => [r.student_id as string, r.percent == null ? null : Number(r.percent)]));
      return {
        students: (students.data ?? []) as Row[],
        sessionId: session.data?.id as string | undefined,
        statuses: Object.fromEntries((records.data ?? []).map((r: Row) => [r.student_id, r.status])) as Record<string, string>,
        pctMap,
      };
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!selected || !roster.data || !date) throw new Error("Select a class and date first.");
      let id = roster.data.sessionId;
      if (!id) {
        const { data, error } = await db
          .from("attendance")
          .insert({
            section_id: selected.section_id,
            subject_id: selected.subject_id,
            teacher_id: admin ? null : me.teacher?.id,
            date,
          })
          .select("id")
          .single();
        if (error) throw error;
        id = data.id;
      }
      const records = roster.data.students.map((s) => ({
        attendance_id: id,
        student_id: s.id,
        status: marks[s.id] ?? roster.data!.statuses[s.id] ?? "present",
        updated_by: me.userId,
      }));
      if (records.length) {
        const { error } = await db.from("attendance_records").upsert(records, { onConflict: "attendance_id,student_id" });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setMarks({});
      void client.invalidateQueries({ queryKey: ["attendance-roster"] });
      void client.invalidateQueries({ queryKey: ["attendance-sessions"] });
      void client.invalidateQueries({ queryKey: ["attendance-overall"] });
      void client.invalidateQueries({ queryKey: ["attendance-history"] });
      void client.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Attendance saved.");
      onSaved?.();
    },
    onError: (e) => toast.error(friendlyError(e)),
  });

  const setAll = (status: "present" | "absent" | "leave") => {
    if (!roster.data) return;
    setMarks(Object.fromEntries(roster.data.students.map((s) => [s.id as string, status])));
  };

  const counts = useMemo(() => {
    const out = { present: 0, absent: 0, leave: 0 };
    for (const s of roster.data?.students ?? []) {
      const st = (marks[s.id] ?? roster.data!.statuses[s.id] ?? "present") as keyof typeof out;
      if (st in out) out[st] += 1;
    }
    return out;
  }, [roster.data, marks]);

  return (
    <Panel title="Class register" description="Choose a class and date to mark or update attendance.">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="att-class">Class and subject</Label>
          <select
            id="att-class"
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={classKey}
            onChange={(e) => {
              setClassKey(e.target.value);
              setMarks({});
            }}
          >
            <option value="">Select a class</option>
            {options.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="att-date">Date</Label>
          <Input
            id="att-date"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setMarks({});
            }}
          />
        </div>
      </div>
      {(classes.error || adminOptions.error) && <ErrorState message={friendlyError(classes.error ?? adminOptions.error)} />}
      {selected && (
        roster.isLoading ? (
          <div className="mt-4"><ListSkeleton /></div>
        ) : roster.error ? (
          <ErrorState message={friendlyError(roster.error)} />
        ) : !roster.data?.students.length ? (
          <EmptyState title="No students in this class" text="Assign active students to this section first." />
        ) : (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
              <div className="flex flex-wrap gap-3">
                <span className="font-medium text-success">Present: {counts.present}</span>
                <span className="font-medium text-destructive">Absent: {counts.absent}</span>
                <span className="font-medium text-warning-foreground dark:text-warning">On leave: {counts.leave}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="sm" variant="outline" onClick={() => setAll("present")}>Mark all present</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setAll("absent")}>Mark all absent</Button>
              </div>
            </div>
            <div className="divide-y rounded-lg border">
              {roster.data.students.map((s) => {
                const status = marks[s.id] ?? roster.data!.statuses[s.id] ?? "present";
                const pct = roster.data!.pctMap.get(s.id) ?? null;
                const low = pct !== null && pct < me.institution.attendance_threshold;
                return (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div>
                      <p className="font-medium">
                        {s.full_name}{" "}
                        {low && <StatusBadge status="overdue" label={`${pct}% overall`} />}
                      </p>
                      <p className="text-xs text-muted-foreground">{s.enrollment_no}</p>
                    </div>
                    <select
                      aria-label={`Attendance for ${s.full_name}`}
                      className="rounded-md border bg-background px-3 py-2 text-sm"
                      value={status}
                      onChange={(e) => setMarks((m) => ({ ...m, [s.id]: e.target.value }))}
                    >
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="leave">On leave</option>
                    </select>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {roster.data.sessionId ? "Updating existing session for this date." : "Creating a new session for this date."}
              </p>
              <Button disabled={save.isPending || !date} onClick={() => save.mutate()}>
                <Check /> {save.isPending ? "Saving…" : "Save attendance"}
              </Button>
            </div>
          </div>
        )
      )}
    </Panel>
  );
}

export function AttendancePage() {
  const me = useMe();
  const threshold = me.institution.attendance_threshold;
  const studentsMap = useStudentsMap(me.role !== "student");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const sessions = useQuery({
    queryKey: ["attendance-sessions", me.role, from, to],
    enabled: me.role !== "student",
    queryFn: async () => {
      let q = db.from("v_attendance_sessions").select("*").order("date", { ascending: false }).limit(500);
      if (from) q = q.gte("date", from);
      if (to) q = q.lte("date", to);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const overall = useQuery({
    queryKey: ["attendance-overall", me.role],
    enabled: me.role !== "student",
    queryFn: async () => {
      const { data, error } = await db.from("v_student_attendance_overall").select("*").order("percent", { ascending: true, nullsFirst: false }).limit(500);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const studentSummary = useQuery({
    queryKey: ["student-attendance-summary", me.student?.id],
    enabled: me.role === "student",
    queryFn: async () => {
      const [attRes, subRes] = await Promise.all([
        db.from("v_student_attendance").select("*").eq("student_id", me.student?.id ?? NONE_ID),
        db.from("subjects").select("id, name, code").eq("semester_id", me.student?.semester_id ?? NONE_ID),
      ]);
      if (attRes.error) throw attRes.error;
      const subMap = new Map<string, Row>(((subRes.data ?? []) as Row[]).map((s) => [s.id as string, s]));
      return ((attRes.data ?? []) as Row[]).map((r) => ({
        ...r,
        subject_name: subMap.get(r.subject_id)?.name ?? "Subject",
        subject_code: subMap.get(r.subject_id)?.code ?? "",
        percent: attendancePercent(Number(r.present_classes), Number(r.total_classes)),
      }));
    },
  });

  const history = useQuery({
    queryKey: ["attendance-history", me.role, me.student?.id, from, to, statusFilter],
    queryFn: async () => {
      let q = db
        .from("attendance_records")
        .select("id, status, student_id, attendance(date, subjects(name))")
        .order("created_at", { ascending: false })
        .limit(500);
      if (me.role === "student") q = q.eq("student_id", me.student?.id ?? NONE_ID);
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      const { data, error } = await q;
      if (error) throw error;
      return ((data ?? []) as Row[]).filter((r) => {
        const d = r.attendance?.date as string | undefined;
        if (!d) return true;
        if (from && d < from) return false;
        if (to && d > to) return false;
        return true;
      });
    },
  });

  if (me.role === "student") {
    const totals = (studentSummary.data ?? []).reduce(
      (acc, r) => ({ present: acc.present + Number(r.present_classes), total: acc.total + Number(r.total_classes), leave: acc.leave + Number(r.leave_classes) }),
      { present: 0, total: 0, leave: 0 },
    );
    const pct = attendancePercent(totals.present, totals.total);
    const shortage = isShortage(totals.present, totals.total, threshold);
    const needed = classesNeeded(totals.present, totals.total, threshold);

    return (
      <TabsPage
        title="My Attendance"
        description={`Track your attendance across subjects (required: ${threshold}%).`}
        tabs={[
          {
            key: "overview",
            label: "Subject breakdown",
            render: () => (
              <div className="space-y-4">
                {shortage && (
                  <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/8 px-4 py-3 text-sm text-destructive">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <span>
                      Your attendance is <strong>{pct}%</strong>, below the required {threshold}%. Attend the next{" "}
                      <strong>{Number.isFinite(needed) ? needed : "remaining"}</strong> class{needed === 1 ? "" : "es"} in a row to recover.
                    </span>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard label="Overall Attendance" value={pct == null ? "—" : `${pct}%`} hint={`Required ${threshold}%`} icon={ClipboardCheck} tone={shortage ? "danger" : "success"} loading={studentSummary.isLoading} />
                  <StatCard label="Classes Held" value={totals.total} hint="Excluding approved leave" icon={BookOpen} loading={studentSummary.isLoading} />
                  <StatCard label="Present" value={totals.present} hint={`${totals.leave} on leave`} icon={Check} tone="success" loading={studentSummary.isLoading} />
                  <StatCard label="To Reach Threshold" value={shortage ? (Number.isFinite(needed) ? needed : "—") : 0} hint={shortage ? "Consecutive classes needed" : "You're safe"} icon={AlertTriangle} tone={shortage ? "warning" : "primary"} loading={studentSummary.isLoading} />
                </div>
                <DataTable
                  title="Attendance by subject"
                  rows={studentSummary.data ?? []}
                  loading={studentSummary.isLoading}
                  error={studentSummary.error}
                  columns={[
                    { label: "Subject", value: (r) => r.subject_name },
                    { label: "Code", value: (r) => r.subject_code },
                    { label: "Present", value: (r) => r.present_classes },
                    { label: "Held", value: (r) => r.total_classes },
                    { label: "Leave", value: (r) => r.leave_classes },
                    { label: "Percentage", value: (r) => (r.percent == null ? "—" : `${r.percent}%`), render: (r) => <PercentBar value={r.percent} threshold={threshold} /> },
                    {
                      label: "Status",
                      value: (r) => (isShortage(r.present_classes, r.total_classes, threshold) ? `Short (${classesNeeded(r.present_classes, r.total_classes, threshold)} needed)` : "OK"),
                      render: (r) => {
                        const s = isShortage(r.present_classes, r.total_classes, threshold);
                        return <StatusBadge status={s ? "overdue" : "active"} label={s ? `Need ${classesNeeded(r.present_classes, r.total_classes, threshold)}` : "Safe"} />;
                      },
                    },
                  ]}
                />
              </div>
            ),
          },
          {
            key: "history",
            label: "History",
            render: () => (
              <div className="space-y-4">
                <Panel title="Filters">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div><Label htmlFor="st-att-from">From</Label><Input id="st-att-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
                    <div><Label htmlFor="st-att-to">To</Label><Input id="st-att-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
                    <div>
                      <Label htmlFor="st-att-status">Status</Label>
                      <select id="st-att-status" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                        <option value="all">All statuses</option>
                        <option value="present">Present</option>
                        <option value="absent">Absent</option>
                        <option value="leave">On leave</option>
                      </select>
                    </div>
                  </div>
                </Panel>
                <DataTable
                  title="Attendance history"
                  rows={history.data ?? []}
                  loading={history.isLoading}
                  error={history.error}
                  columns={[
                    { label: "Date", value: (r) => fmtDate(r.attendance?.date) },
                    { label: "Subject", value: (r) => r.attendance?.subjects?.name },
                    { label: "Status", value: (r) => r.status, render: (r) => <StatusBadge status={r.status} /> },
                  ]}
                />
              </div>
            ),
          },
        ]}
      />
    );
  }

  const shortageRows = (overall.data ?? []).filter((r) => r.percent != null && Number(r.percent) < threshold);
  return (
    <TabsPage
      title="Attendance Management"
      description={me.role === "admin" ? "Mark registers, review sessions, and monitor students below threshold." : "Mark attendance, review past sessions, and track student shortage."}
      tabs={[
        { key: "mark", label: "Mark register", render: () => <AttendanceRegister /> },
        {
          key: "sessions",
          label: "Sessions",
          render: () => (
            <div className="space-y-4">
              <Panel title="Date range">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><Label htmlFor="ses-from">From</Label><Input id="ses-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
                  <div><Label htmlFor="ses-to">To</Label><Input id="ses-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
                </div>
              </Panel>
              <DataTable
                title="Recorded sessions"
                rows={sessions.data ?? []}
                loading={sessions.isLoading}
                error={sessions.error}
                columns={[
                  { label: "Date", value: (r) => fmtDate(r.date) },
                  { label: "Subject", value: (r) => r.subject_name },
                  { label: "Class", value: (r) => `${r.course_name} · Sem ${r.semester_number} · Sec ${r.section_name}` },
                  { label: "Present", value: (r) => r.present_count },
                  { label: "Absent", value: (r) => r.absent_count },
                  { label: "Marked", value: (r) => r.total_marked },
                  {
                    label: "Rate",
                    value: (r) => (attendancePercent(r.present_count, r.total_marked) == null ? "—" : `${attendancePercent(r.present_count, r.total_marked)}%`),
                    render: (r) => <PercentBar value={attendancePercent(r.present_count, r.total_marked)} threshold={threshold} />,
                  },
                ]}
              />
            </div>
          ),
        },
        {
          key: "shortage",
          label: `Shortage (${shortageRows.length})`,
          render: () => (
            <DataTable
              title="Students below required attendance"
              description={`Threshold: ${threshold}%`}
              rows={shortageRows}
              loading={overall.isLoading}
              error={overall.error}
              columns={[
                { label: "Student", value: (r) => r.full_name },
                { label: "Enrollment", value: (r) => r.enrollment_no },
                { label: "Department", value: (r) => r.department_name },
                { label: "Section", value: (r) => r.section_name },
                { label: "Present / Held", value: (r) => `${r.present_classes} / ${r.total_classes}` },
                { label: "Attendance", value: (r) => `${r.percent}%`, render: (r) => <PercentBar value={Number(r.percent)} threshold={threshold} /> },
                { label: "Classes needed", value: (r) => classesNeeded(Number(r.present_classes), Number(r.total_classes), threshold) },
              ]}
            />
          ),
        },
        {
          key: "records",
          label: "All records",
          render: () => (
            <div className="space-y-4">
              <Panel title="Filters">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div><Label htmlFor="rec-from">From</Label><Input id="rec-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
                  <div><Label htmlFor="rec-to">To</Label><Input id="rec-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
                  <div>
                    <Label htmlFor="rec-status">Status</Label>
                    <select id="rec-status" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                      <option value="all">All statuses</option>
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="leave">On leave</option>
                    </select>
                  </div>
                </div>
              </Panel>
              <DataTable
                title="Attendance records"
                rows={history.data ?? []}
                loading={history.isLoading}
                error={history.error}
                columns={[
                  { label: "Student", value: (r) => studentsMap.data?.map.get(r.student_id)?.full_name ?? "—" },
                  { label: "Enrollment", value: (r) => studentsMap.data?.map.get(r.student_id)?.enrollment_no ?? "—" },
                  { label: "Date", value: (r) => fmtDate(r.attendance?.date) },
                  { label: "Subject", value: (r) => r.attendance?.subjects?.name },
                  { label: "Status", value: (r) => r.status, render: (r) => <StatusBadge status={r.status} /> },
                ]}
              />
            </div>
          ),
        },
      ]}
    />
  );
}

/* ---------------------------------- Assignments ---------------------------------- */
export function AssignmentsPage() {
  const me = useMe();
  const classes = useMyClasses();
  const client = useQueryClient();
  const [active, setActive] = useState<Row | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [filter, setFilter] = useState<"all" | "pending" | "submitted" | "graded" | "overdue">("all");
  const student = me.role === "student";
  const teacher = me.role === "teacher";

  const assignments = useQuery({
    queryKey: ["student-assignments", me.student?.id],
    enabled: student,
    queryFn: async () => {
      const [a, s] = await Promise.all([
        db.from("assignments").select("*, subjects(name, code)").eq("section_id", me.student?.section_id ?? NONE_ID).eq("status", "published").order("due_at"),
        db.from("assignment_submissions").select("*").eq("student_id", me.student?.id ?? NONE_ID),
      ]);
      if (a.error) throw a.error;
      if (s.error) throw s.error;
      return (a.data ?? []).map((r) => ({ ...r, submission: (s.data ?? []).find((x) => x.assignment_id === r.id) }));
    },
  });

  const submit = useMutation({
    mutationFn: async () => {
      if (!active || !me.student) throw new Error("Choose an assignment first.");
      const existing = active.submission as Row | undefined;
      let stored = existing?.file_path ? { file_path: existing.file_path, file_name: existing.file_name } : null;
      if (file) stored = await uploadFile("submissions", submissionFolder(me, active.id), file);
      if (!stored) throw new Error("Choose a file to submit.");
      const { error } = await db
        .from("assignment_submissions")
        .upsert({ assignment_id: active.id, student_id: me.student.id, ...stored, notes: notes.trim() || null }, { onConflict: "assignment_id,student_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      setActive(null);
      setFile(null);
      setNotes("");
      void client.invalidateQueries({ queryKey: ["student-assignments"] });
      void client.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Assignment submitted.");
    },
    onError: (e) => toast.error(friendlyError(e)),
  });

  const subjectIds = [...new Set((classes.data ?? []).map((c) => c.subject_id))];
  const classPairs = classes.data ?? [];

  const config: CrudConfig = {
    id: `assignments-${me.role}-${subjectIds.join(",")}`,
    table: "assignments",
    select: "*, subjects(name, code), sections(name, semesters(number, courses(name)))",
    noun: "Assignment",
    searchColumns: ["title", "description"],
    orderBy: { column: "due_at", ascending: false },
    filters: [{ key: "status", label: "Status", options: [{ value: "published", label: "Published" }, { value: "draft", label: "Draft" }], apply: (q, v) => q.eq("status", v) }],
    filter: (q) => (teacher ? q.eq("teacher_id", me.teacher?.id ?? NONE_ID) : q),
    columns: [
      { label: "Title", value: (r) => r.title, sort: "title", render: (r) => <span className="font-medium">{r.title}</span> },
      { label: "Subject", value: (r) => subjectLabel(r.subjects) },
      { label: "Class", value: (r) => sectionLabel(r.sections) },
      { label: "Due", value: (r) => fmtDateTime(r.due_at), sort: "due_at" },
      { label: "Max marks", value: (r) => r.max_marks },
      { label: "Status", value: (r) => r.status, render: (r) => <StatusBadge status={r.status} /> },
    ],
    fields: [
      { name: "title", label: "Title", required: true, full: true },
      { name: "description", label: "Instructions", type: "textarea", full: true },
      {
        name: "subject_id", label: "Subject", type: "relation", required: true,
        relation: teacher
          ? { ...REL.subject, cacheKey: `asg-sub-${subjectIds.join(",")}`, filter: (q) => q.in("id", subjectIds.length ? subjectIds : [NONE_ID]) }
          : REL.subject,
      },
      {
        name: "section_id", label: "Class", type: "relation", required: true,
        relation: teacher
          ? {
              ...REL.section,
              cacheKey: `asg-sec-${classPairs.map((c) => c.id).join(",")}`,
              deps: ["subject_id"],
              clientFilter: (rows, v) => {
                const allowed = new Set(classPairs.filter((c) => !v.subject_id || c.subject_id === v.subject_id).map((c) => c.section_id));
                return rows.filter((r) => allowed.has(r.id));
              },
            }
          : REL.section,
      },
      { name: "due_at", label: "Deadline", type: "datetime", required: true },
      { name: "max_marks", label: "Maximum marks", type: "number", min: 1, default: 100, required: true },
      { name: "status", label: "Status", type: "select", default: "published", options: [{ value: "draft", label: "Draft" }, { value: "published", label: "Published" }] },
    ],
    canCreate: teacher,
    canEdit: teacher,
    canDelete: true,
    beforeSave: (p) => (teacher ? { ...p, teacher_id: me.teacher?.id } : p),
    emptyText: teacher ? "Create an assignment for one of your assigned classes." : "Teachers publish assignments for their assigned classes; you can review and remove them here.",
  };

  if (!student) {
    if (teacher && classes.isLoading) return <ListSkeleton />;
    return (
      <TabsPage
        title="Assignment Management"
        description={teacher ? "Publish assignments and grade student submissions." : "Monitor all assignments and submissions across your institution."}
        tabs={[
          { key: "assignments", label: "Assignments", render: () => <CrudPage config={config} /> },
          { key: "submissions", label: "Submissions", render: () => <SubmissionsPage /> },
        ]}
      />
    );
  }

  const now = new Date();
  const statusOf = (a: Row): "graded" | "submitted" | "overdue" | "pending" => {
    if (a.submission?.marks != null) return "graded";
    if (a.submission) return "submitted";
    if (new Date(a.due_at) < now) return "overdue";
    return "pending";
  };
  const visible = (assignments.data ?? []).filter((a) => filter === "all" || statusOf(a) === filter);

  return (
    <>
      <PageHeader title="Assignments" description="Review instructions, deadlines, and your submission feedback." />
      <div className="mb-4 flex flex-wrap gap-2">
        {(["all", "pending", "submitted", "graded", "overdue"] as const).map((k) => (
          <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} className="capitalize" onClick={() => setFilter(k)}>
            {k}
          </Button>
        ))}
      </div>
      <Panel title="Your assignments" description={`${visible.length} assignment(s)`}>
        {assignments.isLoading ? (
          <ListSkeleton />
        ) : assignments.error ? (
          <ErrorState message={friendlyError(assignments.error)} />
        ) : !visible.length ? (
          <EmptyState title="No assignments here" text={filter === "all" ? "Published assignments for your class will appear here." : `You have no ${filter} assignments.`} />
        ) : (
          <div className="space-y-4">
            {visible.map((a) => {
              const st = statusOf(a);
              const overdue = new Date(a.due_at) < now;
              const graded = a.submission?.marks != null;
              return (
                <div key={a.id} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{a.title}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {a.subjects?.name} · Max {a.max_marks} marks · Due {fmtDateTime(a.due_at)}
                      </p>
                    </div>
                    <StatusBadge status={st} />
                  </div>
                  {a.description && <p className="mt-2 whitespace-pre-wrap text-sm">{a.description}</p>}
                  {a.submission && (
                    <div className="mt-3 rounded-lg bg-muted/60 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">Submitted {fmtDateTime(a.submission.submitted_at)}</span>
                        {a.submission.file_path && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-auto p-0 text-xs"
                            onClick={() => void downloadStored("submissions", a.submission.file_path, a.submission.file_name).catch((e) => toast.error(friendlyError(e)))}
                          >
                            <Download className="size-3.5" /> {a.submission.file_name}
                          </Button>
                        )}
                      </div>
                      {a.submission.notes && <p className="mt-1 text-xs text-muted-foreground">Note: {a.submission.notes}</p>}
                      {graded && (
                        <p className="mt-2 font-medium text-success">
                          Marks: {a.submission.marks}/{a.max_marks}
                          {a.submission.feedback ? ` · Feedback: ${a.submission.feedback}` : ""}
                        </p>
                      )}
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {!graded && !overdue && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setActive(a);
                          setFile(null);
                          setNotes(a.submission?.notes ?? "");
                        }}
                      >
                        <Upload /> {a.submission ? "Update submission" : "Submit assignment"}
                      </Button>
                    )}
                    {overdue && !graded && (
                      <span className="text-xs text-muted-foreground">
                        {a.submission ? "Deadline passed — submission is locked." : "Deadline passed — submissions are closed."}
                      </span>
                    )}
                    {graded && <span className="text-xs text-muted-foreground">Already graded — submission is locked.</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      <Dialog open={!!active} onOpenChange={(o) => !submit.isPending && !o && setActive(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{active?.submission ? "Update submission" : "Submit assignment"}</DialogTitle>
            <DialogDescription>{active?.title} · Due {fmtDateTime(active?.due_at)}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="upload">Assignment file (up to 20 MB){active?.submission?.file_name ? " — optional if keeping current file" : ""}</Label>
              <Input id="upload" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes (optional)</Label>
              <Textarea id="notes" rows={3} placeholder="Add notes for your teacher…" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={submit.isPending} onClick={() => setActive(null)}>Cancel</Button>
            <Button disabled={(!file && !active?.submission?.file_path) || submit.isPending} onClick={() => submit.mutate()}>
              {submit.isPending ? <Loader2 className="animate-spin" /> : <Upload />} Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SubmissionsPage() {
  const me = useMe();
  const studentsMap = useStudentsMap();
  const config: CrudConfig = {
    id: "submissions-" + me.role,
    table: "assignment_submissions",
    select: "*, assignments(title, max_marks, teacher_id)",
    noun: "Submission",
    searchColumns: ["notes", "feedback", "file_name"],
    orderBy: { column: "submitted_at", ascending: false },
    filters: [
      {
        key: "graded",
        label: "Status",
        options: [{ value: "graded", label: "Graded" }, { value: "ungraded", label: "Pending review" }],
        apply: (q, v) => (v === "graded" ? q.not("marks", "is", null) : q.is("marks", null)),
      },
    ],
    columns: [
      { label: "Assignment", value: (r) => r.assignments?.title },
      { label: "Student", value: (r) => studentsMap.data?.map.get(r.student_id)?.full_name ?? "—" },
      { label: "Enrollment", value: (r) => studentsMap.data?.map.get(r.student_id)?.enrollment_no ?? "—" },
      { label: "Submitted", value: (r) => fmtDateTime(r.submitted_at), sort: "submitted_at" },
      { label: "Marks", value: (r) => (r.marks == null ? "—" : `${r.marks}/${r.assignments?.max_marks ?? "—"}`) },
      { label: "Status", value: (r) => (r.marks == null ? "pending" : "graded"), render: (r) => <StatusBadge status={r.marks == null ? "pending" : "graded"} /> },
      { label: "Feedback", value: (r) => r.feedback },
    ],
    fields: [
      { name: "marks", label: "Marks", type: "number", min: 0 },
      { name: "feedback", label: "Feedback", type: "textarea" },
    ],
    canEdit: (r) => me.role === "teacher" && r.assignments?.teacher_id === me.teacher?.id,
    beforeSave: (p, { editing }) => {
      if (p.marks != null && p.marks > (editing?.assignments?.max_marks ?? 100)) throw new Error("Marks exceed the assignment maximum.");
      return { ...p, graded_at: new Date().toISOString(), graded_by: me.userId };
    },
    rowActions: [
      { label: "Download file", icon: Download, show: (r) => !!r.file_path, run: (r) => downloadStored("submissions", r.file_path, r.file_name) },
    ],
    emptyText: "Student submissions will appear here once submitted.",
  };
  return <CrudPage config={config} />;
}

/* ---------------------------------- Marks & Results ---------------------------------- */
function BulkMarkEntry() {
  const me = useMe();
  const teacher = me.role === "teacher";
  const classes = useMyClasses();
  const client = useQueryClient();
  const [examId, setExamId] = useState("");
  const [entries, setEntries] = useState<Record<string, { marks: string; remarks: string }>>({});

  const sectionIds = [...new Set((classes.data ?? []).map((c) => c.section_id))];
  const exams = useQuery({
    queryKey: ["bulk-mark-exams", me.role, sectionIds.join(",")],
    queryFn: async () => {
      let q = db.from("examinations").select("*, subjects(name, code), sections(name, semesters(number, courses(name)))").order("exam_date", { ascending: false });
      if (teacher) q = q.in("section_id", sectionIds.length ? sectionIds : [NONE_ID]);
      const { data, error } = await q;
      if (error) throw error;
      const list = (data ?? []) as Row[];
      if (!teacher) return list;
      const allowed = new Set((classes.data ?? []).map((c) => `${c.subject_id}|${c.section_id}`));
      return list.filter((e) => allowed.has(`${e.subject_id}|${e.section_id}`));
    },
  });

  const selected = exams.data?.find((e) => e.id === examId);
  const locked = teacher && !!selected?.results_published;

  const roster = useQuery({
    queryKey: ["bulk-mark-roster", selected?.id, selected?.section_id],
    enabled: !!selected,
    queryFn: async () => {
      const [studentsRes, resultsRes] = await Promise.all([
        db.from("v_students").select("id, full_name, enrollment_no").eq("section_id", selected!.section_id).eq("status", "active").order("full_name"),
        db.from("examination_results").select("*").eq("examination_id", selected!.id),
      ]);
      if (studentsRes.error) throw studentsRes.error;
      if (resultsRes.error) throw resultsRes.error;
      const existing = new Map<string, Row>(((resultsRes.data ?? []) as Row[]).map((r) => [r.student_id as string, r]));
      return { students: (studentsRes.data ?? []) as Row[], existing };
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!selected || !roster.data) throw new Error("Select an examination first.");
      if (locked) throw new Error("Results for this examination are published and locked for editing.");
      const maxMarks = Number(selected.max_marks);
      const rows: Row[] = [];
      for (const s of roster.data.students) {
        const draft = entries[s.id];
        const prev = roster.data.existing.get(s.id);
        const rawMarks = draft?.marks ?? (prev?.marks != null ? String(prev.marks) : "");
        if (rawMarks === "") continue;
        const num = Number(rawMarks);
        if (!Number.isFinite(num) || num < 0 || num > maxMarks) {
          throw new Error(`Marks for ${s.full_name} must be between 0 and ${maxMarks}.`);
        }
        rows.push({
          examination_id: selected.id,
          student_id: s.id,
          marks: num,
          grade: gradeFor(num, maxMarks),
          remarks: (draft?.remarks ?? prev?.remarks ?? "").trim() || null,
          entered_by: me.userId,
        });
      }
      if (!rows.length) throw new Error("Enter marks for at least one student before saving.");
      const { error } = await db.from("examination_results").upsert(rows, { onConflict: "examination_id,student_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      setEntries({});
      void client.invalidateQueries({ queryKey: ["bulk-mark-roster"] });
      void client.invalidateQueries({ queryKey: ["crud"] });
      void client.invalidateQueries({ queryKey: ["performance"] });
      void client.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Examination marks saved.");
    },
    onError: (e) => toast.error(friendlyError(e)),
  });

  return (
    <Panel title="Class mark entry" description="Select an examination to enter or update marks for the whole class at once.">
      <div className="max-w-lg space-y-1">
        <Label htmlFor="bulk-exam">Examination</Label>
        <select
          id="bulk-exam"
          className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          value={examId}
          onChange={(e) => {
            setExamId(e.target.value);
            setEntries({});
          }}
        >
          <option value="">Select an examination</option>
          {(exams.data ?? []).map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} — {e.subjects?.name} ({sectionLabel(e.sections)}){e.results_published ? " [Published]" : ""}
            </option>
          ))}
        </select>
      </div>
      {exams.error && <ErrorState message={friendlyError(exams.error)} />}
      {locked && (
        <div role="alert" className="mt-4 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
          Results for this examination are published and locked. Ask an administrator to unpublish them before making changes.
        </div>
      )}
      {selected && (
        roster.isLoading ? (
          <div className="mt-4"><ListSkeleton /></div>
        ) : roster.error ? (
          <ErrorState message={friendlyError(roster.error)} />
        ) : !roster.data?.students.length ? (
          <EmptyState title="No active students in this class" />
        ) : (
          <div className="mt-5 space-y-4">
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Student</th>
                    <th className="px-3 py-2 font-medium">Marks (/{selected.max_marks})</th>
                    <th className="px-3 py-2 font-medium">%</th>
                    <th className="px-3 py-2 font-medium">Grade</th>
                    <th className="px-3 py-2 font-medium">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {roster.data.students.map((s) => {
                    const prev = roster.data!.existing.get(s.id);
                    const draft = entries[s.id];
                    const mVal = draft?.marks ?? (prev?.marks != null ? String(prev.marks) : "");
                    const rVal = draft?.remarks ?? (prev?.remarks ?? "");
                    const num = mVal === "" ? null : Number(mVal);
                    const valid = num !== null && Number.isFinite(num) && num >= 0 && num <= Number(selected.max_marks);
                    const pct = valid ? Math.round((num / Number(selected.max_marks)) * 100) : null;
                    const grade = valid ? gradeFor(num, Number(selected.max_marks)) : "—";
                    return (
                      <tr key={s.id} className="border-b last:border-0">
                        <td className="px-3 py-2">
                          <p className="font-medium">{s.full_name}</p>
                          <p className="text-xs text-muted-foreground">{s.enrollment_no}</p>
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            type="number"
                            min={0}
                            max={Number(selected.max_marks)}
                            step="any"
                            disabled={locked}
                            aria-label={`Marks for ${s.full_name}`}
                            className="w-28"
                            placeholder="—"
                            value={mVal}
                            onChange={(e) => setEntries((prevMap) => ({ ...prevMap, [s.id]: { marks: e.target.value, remarks: rVal } }))}
                          />
                        </td>
                        <td className="px-3 py-2 tabular-nums">{pct == null ? "—" : `${pct}%`}</td>
                        <td className="px-3 py-2 font-semibold">{grade}</td>
                        <td className="px-3 py-2">
                          <Input
                            disabled={locked}
                            aria-label={`Remarks for ${s.full_name}`}
                            placeholder="Optional remarks"
                            value={rVal}
                            onChange={(e) => setEntries((prevMap) => ({ ...prevMap, [s.id]: { marks: mVal, remarks: e.target.value } }))}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <Button disabled={locked || save.isPending} onClick={() => save.mutate()}>
                <Check /> {save.isPending ? "Saving…" : "Save all marks"}
              </Button>
            </div>
          </div>
        )
      )}
    </Panel>
  );
}

export function MarksPage({ embedded = false }: { embedded?: boolean }) {
  const me = useMe();
  const student = me.role === "student";
  const teacher = me.role === "teacher";
  const studentsMap = useStudentsMap(!student);
  const classes = useMyClasses();

  const studentResults = useQuery({
    queryKey: ["student-results", me.student?.id],
    enabled: student,
    queryFn: async () => {
      const { data, error } = await db
        .from("examination_results")
        .select("*, examinations(name, exam_date, max_marks, subjects(name, code))")
        .eq("student_id", me.student?.id ?? NONE_ID)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  if (student) {
    const rows = (studentResults.data ?? []).map((r) => {
      const max = Number(r.examinations?.max_marks ?? 0);
      const pct = max > 0 ? Math.round((Number(r.marks) / max) * 100) : null;
      return { ...r, percent: pct, passed: pct != null ? pct >= PASS_PERCENT : null };
    });
    const avg = rows.length ? Math.round(rows.reduce((s, r) => s + (r.percent ?? 0), 0) / rows.length) : null;
    const highest = rows.length ? Math.max(...rows.map((r) => r.percent ?? 0)) : null;
    const passed = rows.filter((r) => r.passed).length;

    return (
      <>
        {!embedded && <PageHeader title="Results & Grades" description="Your published examination results and grades." />}
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Exams Published" value={rows.length} icon={Award} loading={studentResults.isLoading} />
          <StatCard label="Average Score" value={avg == null ? "—" : `${avg}%`} icon={GraduationCap} tone={avg != null && avg < PASS_PERCENT ? "danger" : "success"} loading={studentResults.isLoading} />
          <StatCard label="Highest Score" value={highest == null ? "—" : `${highest}%`} icon={Check} tone="primary" loading={studentResults.isLoading} />
          <StatCard label="Passed" value={`${passed} / ${rows.length}`} icon={FileText} tone="success" loading={studentResults.isLoading} />
        </div>
        <DataTable
          title="Published results"
          rows={rows}
          loading={studentResults.isLoading}
          error={studentResults.error}
          columns={[
            { label: "Examination", value: (r) => r.examinations?.name },
            { label: "Subject", value: (r) => r.examinations?.subjects?.name },
            { label: "Exam Date", value: (r) => fmtDate(r.examinations?.exam_date) },
            { label: "Marks", value: (r) => `${r.marks}/${r.examinations?.max_marks ?? "—"}` },
            { label: "Percentage", value: (r) => (r.percent == null ? "—" : `${r.percent}%`) },
            { label: "Grade", value: (r) => r.grade },
            { label: "Status", value: (r) => (r.passed ? "Pass" : "Fail"), render: (r) => <StatusBadge status={r.passed ? "active" : "failed"} label={r.passed ? "Pass" : "Fail"} /> },
            { label: "Remarks", value: (r) => r.remarks },
          ]}
        />
      </>
    );
  }

  const allowedPairs = new Set((classes.data ?? []).map((c) => `${c.subject_id}|${c.section_id}`));
  const examsMeta = useQuery({
    queryKey: ["results-exams-filter"],
    staleTime: 60_000,
    queryFn: async () => ((await db.from("examinations").select("id, name, section_id, subject_id, results_published").order("exam_date", { ascending: false })).data ?? []) as Row[],
  });
  const examSectionMap = new Map<string, string>((examsMeta.data ?? []).map((e) => [e.id as string, e.section_id as string]));

  const config: CrudConfig = {
    id: "results-" + me.role,
    table: "examination_results",
    select: "*, examinations(name, max_marks, subject_id, section_id, results_published, subjects(name))",
    noun: "Result",
    orderBy: { column: "created_at", ascending: false },
    filters: examsMeta.data?.length
      ? [{ key: "examination_id", label: "Examination", options: examsMeta.data.map((e) => ({ value: e.id as string, label: e.name as string })), apply: (q, v) => q.eq("examination_id", v) }]
      : [],
    columns: [
      { label: "Examination", value: (r) => r.examinations?.name },
      { label: "Subject", value: (r) => r.examinations?.subjects?.name },
      { label: "Student", value: (r) => studentsMap.data?.map.get(r.student_id)?.full_name ?? "—" },
      { label: "Enrollment", value: (r) => studentsMap.data?.map.get(r.student_id)?.enrollment_no ?? "—" },
      { label: "Marks", value: (r) => `${r.marks}/${r.examinations?.max_marks ?? "—"}` },
      { label: "%", value: (r) => (r.examinations?.max_marks ? `${Math.round((Number(r.marks) / Number(r.examinations.max_marks)) * 100)}%` : "—") },
      { label: "Grade", value: (r) => r.grade },
      {
        label: "Status",
        value: (r) => (r.examinations?.results_published ? "Published" : "Draft"),
        render: (r) => <StatusBadge status={r.examinations?.results_published ? "published" : "draft"} label={r.examinations?.results_published ? "Published" : "Draft"} />,
      },
      { label: "Remarks", value: (r) => r.remarks },
    ],
    fields: [
      {
        name: "examination_id",
        label: "Examination",
        type: "relation",
        required: true,
        only: "create",
        relation: {
          table: "examinations",
          select: "id, name, max_marks, subject_id, section_id, results_published",
          cacheKey: `res-exams-${me.role}`,
          label: (r) => r.name,
          clientFilter: (rows) => (teacher ? rows.filter((e) => !e.results_published && allowedPairs.has(`${e.subject_id}|${e.section_id}`)) : rows),
        },
      },
      {
        name: "student_id",
        label: "Student",
        type: "relation",
        required: true,
        only: "create",
        relation: {
          ...REL.student,
          cacheKey: "res-student-by-exam",
          deps: ["examination_id"],
          clientFilter: (rows, v) => {
            const secId = v.examination_id ? examSectionMap.get(v.examination_id) : undefined;
            return secId ? rows.filter((r) => r.section_id === secId) : rows;
          },
        },
      },
      { name: "marks", label: "Marks", type: "number", min: 0, required: true },
      { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    canCreate: true,
    canEdit: (r) => !teacher || !r.examinations?.results_published,
    canDelete: me.role === "admin",
    beforeSave: async (p, { editing }) => {
      const exam = editing?.examinations ?? (await db.from("examinations").select("max_marks, section_id").eq("id", p.examination_id).single()).data;
      if (!exam || p.marks > exam.max_marks) throw new Error(`Marks must be between 0 and ${exam?.max_marks ?? "maximum"}.`);
      return { ...p, grade: gradeFor(Number(p.marks), exam.max_marks), entered_by: me.userId };
    },
  };

  if (embedded) {
    return (
      <div className="space-y-4">
        <BulkMarkEntry />
        <CrudPage config={config} />
      </div>
    );
  }
  return (
    <TabsPage
      title="Marks & Grading"
      description="Enter marks in bulk by class or manage individual examination results."
      tabs={[
        { key: "bulk", label: "Bulk entry", render: () => <BulkMarkEntry /> },
        { key: "all", label: "All results", render: () => <CrudPage config={config} /> },
      ]}
    />
  );
}

/* ---------------------------------- Fees ---------------------------------- */
export function FeesPage() {
  const me = useMe();
  const student = me.role === "student";
  const client = useQueryClient();
  const [payDue, setPayDue] = useState<Row | null>(null);
  const [payForm, setPayForm] = useState({ amount: "", method: "cash", reference: "", paid_at: today() });
  const [paying, setPaying] = useState(false);

  const totals = useQuery({
    queryKey: ["fee-totals"],
    enabled: !student,
    queryFn: async () => (await db.from("v_fee_totals").select("*").maybeSingle()).data as Row | null,
  });

  const duesAdmin = useQuery({
    queryKey: ["fee-dues-admin"],
    enabled: !student,
    queryFn: async () => {
      const { data, error } = await db.from("v_fee_dues").select("*").order("due_date", { ascending: true }).limit(1000);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const duesStudent = useQuery({
    queryKey: ["student-fees", me.student?.id],
    enabled: student,
    queryFn: async () => {
      const { data, error } = await db.from("v_student_fees").select("*").eq("student_id", me.student?.id ?? NONE_ID).order("due_date");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const recordDuePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payDue) return;
    const amount = Number(payForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) return void toast.error("Enter a valid positive amount.");
    setPaying(true);
    try {
      const { error } = await db.from("fee_payments").insert({
        student_id: payDue.student_id,
        fee_structure_id: payDue.fee_structure_id,
        amount,
        method: payForm.method,
        status: "paid",
        reference: payForm.reference.trim() || null,
        paid_at: new Date(`${payForm.paid_at}T12:00:00`).toISOString(),
        recorded_by: me.userId,
      });
      if (error) throw error;
      toast.success("Payment recorded.");
      setPayDue(null);
      void client.invalidateQueries({ queryKey: ["fee-dues-admin"] });
      void client.invalidateQueries({ queryKey: ["fee-totals"] });
      void client.invalidateQueries({ queryKey: ["crud"] });
      void client.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setPaying(false);
    }
  };

  const structures: CrudConfig = {
    id: "fee-structures",
    table: "fee_structures",
    select: "*, courses(name), semesters(number)",
    noun: "Fee structure",
    searchColumns: ["name"],
    orderBy: { column: "due_date", ascending: true },
    columns: [
      { label: "Name", value: (r) => r.name, sort: "name", render: (r) => <span className="font-medium">{r.name}</span> },
      { label: "Course", value: (r) => r.courses?.name },
      { label: "Semester", value: (r) => (r.semesters?.number ? `Sem ${r.semesters.number}` : "All semesters") },
      { label: "Amount", value: (r) => money(r.amount), sort: "amount" },
      { label: "Due date", value: (r) => fmtDate(r.due_date), sort: "due_date" },
    ],
    fields: [
      { name: "name", label: "Fee name", required: true, full: true },
      { name: "course_id", label: "Course", type: "relation", required: true, relation: REL.course },
      {
        name: "semester_id",
        label: "Semester (optional)",
        type: "relation",
        relation: { ...REL.semester, cacheKey: "fee-sem-by-course", deps: ["course_id"], filter: (q, v) => (v.course_id ? q.eq("course_id", v.course_id) : q) },
      },
      { name: "amount", label: "Amount (₹)", type: "number", min: 0.01, required: true },
      { name: "due_date", label: "Due date", type: "date", required: true },
    ],
    canCreate: true,
    canEdit: true,
    canDelete: true,
  };

  const payments: CrudConfig = {
    id: "fee-payments-" + me.role,
    table: "fee_payments",
    select: "*, fee_structures(name), students(profiles(full_name))",
    noun: "Payment",
    orderBy: { column: "paid_at", ascending: false },
    filter: (q) => (student ? q.eq("student_id", me.student?.id ?? NONE_ID) : q),
    filters: [
      { key: "status", label: "Status", options: ["paid", "pending", "failed"].map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) })), apply: (q, v) => q.eq("status", v) },
      { key: "method", label: "Method", options: ["cash", "bank_transfer", "cheque", "upi", "card"].map((v) => ({ value: v, label: v.replace("_", " ") })), apply: (q, v) => q.eq("method", v) },
    ],
    columns: [
      ...(!student ? [{ label: "Student", value: (r: Row) => r.students?.profiles?.full_name }] : []),
      { label: "Fee", value: (r) => r.fee_structures?.name },
      { label: "Amount", value: (r) => money(r.amount), sort: "amount" },
      { label: "Status", value: (r) => r.status, render: (r) => <StatusBadge status={r.status} /> },
      { label: "Method", value: (r) => String(r.method ?? "").replace(/_/g, " "), render: (r) => <span className="capitalize">{String(r.method ?? "").replace(/_/g, " ")}</span> },
      { label: "Reference", value: (r) => r.reference },
      { label: "Date", value: (r) => fmtDate(r.paid_at), sort: "paid_at" },
    ],
    fields: [
      { name: "student_id", label: "Student", type: "relation", required: true, relation: REL.student },
      { name: "fee_structure_id", label: "Fee", type: "relation", required: true, relation: { table: "fee_structures", select: "id, name", label: (r) => r.name } },
      { name: "amount", label: "Amount (₹)", type: "number", min: 0.01, required: true },
      { name: "method", label: "Method", type: "select", default: "cash", options: ["cash", "bank_transfer", "cheque", "upi", "card"].map((v) => ({ value: v, label: v.replace("_", " ") })) },
      { name: "status", label: "Status", type: "select", default: "paid", options: ["paid", "pending", "failed"].map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) })) },
      { name: "paid_at", label: "Payment date", type: "date", default: today(), required: true },
      { name: "reference", label: "Reference / receipt no." },
    ],
    canCreate: !student,
    canEdit: !student,
    canDelete: !student,
    beforeSave: (p) => ({
      ...p,
      paid_at: p.paid_at ? new Date(`${p.paid_at}T12:00:00`).toISOString() : new Date().toISOString(),
      recorded_by: me.userId,
    }),
    rowActions: [
      {
        label: "Download receipt (PDF)",
        icon: Download,
        show: (r) => r.status === "paid",
        run: (r) => downloadReceiptPdf(me.institution, { ...r, student_name: student ? me.fullName : r.students?.profiles?.full_name }),
      },
    ],
  };

  if (student) {
    const dueRows = (duesStudent.data ?? []).map((r) => {
      const balance = Math.max(0, Number(r.amount) - Number(r.paid));
      const status = balance <= 0 ? "paid" : r.due_date < today() ? "overdue" : Number(r.paid) > 0 ? "pending" : "pending";
      const label = balance <= 0 ? "Paid" : r.due_date < today() ? "Overdue" : Number(r.paid) > 0 ? "Partial" : "Due";
      return { ...r, balance, status, statusLabel: label };
    });
    const totalDue = dueRows.reduce((s, r) => s + Number(r.amount), 0);
    const totalPaid = dueRows.reduce((s, r) => s + Number(r.paid), 0);
    const totalBalance = dueRows.reduce((s, r) => s + r.balance, 0);

    return (
      <>
        <PageHeader title="Fee Management" description="Review your fee dues, payment history, and download receipts." />
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <StatCard label="Total Fees" value={money(totalDue)} icon={Banknote} loading={duesStudent.isLoading} />
          <StatCard label="Paid" value={money(totalPaid)} icon={Check} tone="success" loading={duesStudent.isLoading} />
          <StatCard label="Remaining Balance" value={money(totalBalance)} icon={AlertTriangle} tone={totalBalance > 0 ? "warning" : "success"} loading={duesStudent.isLoading} />
        </div>
        <div className="mb-4 rounded-xl border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          Online payment checkout is not enabled for this institution. To clear dues, pay at the accounts office (cash, bank transfer, UPI, or cheque) — your payment and PDF receipt will appear here once recorded.
        </div>
        <DataTable
          title="Fee summary"
          rows={dueRows}
          loading={duesStudent.isLoading}
          error={duesStudent.error}
          columns={[
            { label: "Fee", value: (r) => r.name },
            { label: "Due date", value: (r) => fmtDate(r.due_date) },
            { label: "Amount", value: (r) => money(r.amount) },
            { label: "Paid", value: (r) => money(r.paid) },
            { label: "Balance", value: (r) => money(r.balance) },
            { label: "Status", value: (r) => r.statusLabel, render: (r) => <StatusBadge status={r.status} label={r.statusLabel} /> },
          ]}
        />
        <div className="mt-4"><CrudPage config={payments} /></div>
      </>
    );
  }

  return (
    <>
      <TabsPage
        title="Fee Management"
        description="Configure fee structures, track student dues, and record payments with PDF receipts."
        tabs={[
          {
            key: "dues",
            label: "Student dues",
            render: () => (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard label="Total Assigned" value={money(totals.data?.total_due ?? 0)} icon={Banknote} loading={totals.isLoading} />
                  <StatCard label="Collected" value={money(totals.data?.total_paid ?? 0)} icon={Check} tone="success" loading={totals.isLoading} />
                  <StatCard label="Pending Balance" value={money(totals.data?.pending ?? 0)} icon={AlertTriangle} tone="warning" loading={totals.isLoading} />
                  <StatCard label="Unpaid Entries" value={totals.data?.pending_count ?? 0} icon={Users} loading={totals.isLoading} />
                </div>
                <DataTable
                  title="Fee dues and balances"
                  rows={duesAdmin.data ?? []}
                  loading={duesAdmin.isLoading}
                  error={duesAdmin.error}
                  columns={[
                    { label: "Student", value: (r) => r.full_name },
                    { label: "Enrollment", value: (r) => r.enrollment_no },
                    { label: "Fee", value: (r) => r.name },
                    { label: "Due date", value: (r) => fmtDate(r.due_date) },
                    { label: "Amount", value: (r) => money(r.amount) },
                    { label: "Paid", value: (r) => money(r.paid) },
                    { label: "Balance", value: (r) => money(r.balance) },
                    {
                      label: "Status",
                      value: (r) => (Number(r.balance) <= 0 ? "Paid" : r.due_date < today() ? "Overdue" : "Pending"),
                      render: (r) => {
                        const bal = Number(r.balance);
                        const over = bal > 0 && r.due_date < today();
                        return <StatusBadge status={bal <= 0 ? "paid" : over ? "overdue" : "pending"} label={bal <= 0 ? "Paid" : over ? "Overdue" : Number(r.paid) > 0 ? "Partial" : "Due"} />;
                      },
                    },
                    {
                      label: "Action",
                      value: () => "",
                      render: (r) =>
                        Number(r.balance) > 0 ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setPayDue(r);
                              setPayForm({ amount: String(r.balance), method: "cash", reference: "", paid_at: today() });
                            }}
                          >
                            Record payment
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">Cleared</span>
                        ),
                    },
                  ]}
                />
              </div>
            ),
          },
          { key: "structures", label: "Fee structures", render: () => <CrudPage config={structures} /> },
          { key: "payments", label: "Payments", render: () => <CrudPage config={payments} /> },
        ]}
      />
      <Dialog open={!!payDue} onOpenChange={(o) => !paying && !o && setPayDue(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record payment</DialogTitle>
            <DialogDescription>
              {payDue ? `${payDue.full_name} · ${payDue.name} (Balance: ${money(payDue.balance)})` : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={recordDuePayment} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="quick-pay-amount">Amount (₹)</Label>
              <Input id="quick-pay-amount" type="number" min={0.01} step="any" required value={payForm.amount} onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quick-pay-method">Method</Label>
              <select id="quick-pay-method" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={payForm.method} onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="card">Card</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quick-pay-date">Payment date</Label>
              <Input id="quick-pay-date" type="date" required value={payForm.paid_at} onChange={(e) => setPayForm((f) => ({ ...f, paid_at: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quick-pay-ref">Reference / receipt no. (optional)</Label>
              <Input id="quick-pay-ref" value={payForm.reference} onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={paying} onClick={() => setPayDue(null)}>Cancel</Button>
              <Button type="submit" disabled={paying}>{paying && <Loader2 className="animate-spin" />} Save payment</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ---------------------------------- Student Performance (Teacher) ---------------------------------- */
export function PerformancePage() {
  const me = useMe();
  const threshold = me.institution.attendance_threshold;
  const studentsMap = useStudentsMap();
  const [sectionFilter, setSectionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const perf = useQuery({
    queryKey: ["performance-summary", me.userId],
    queryFn: async () => {
      const { data, error } = await db.from("v_student_performance").select("*").order("full_name").limit(500);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const examResults = useQuery({
    queryKey: ["performance-results", me.userId],
    queryFn: async () => {
      const { data, error } = await db.from("examination_results").select("id, student_id, marks, grade, examinations(name, max_marks)").limit(500);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const sectionNames = [...new Set((perf.data ?? []).map((r) => r.section_name as string).filter(Boolean))];
  const filtered = (perf.data ?? []).filter((r) => {
    if (sectionFilter !== "all" && r.section_name !== sectionFilter) return false;
    if (statusFilter === "low_att") return r.attendance_percent != null && Number(r.attendance_percent) < threshold;
    if (statusFilter === "low_exam") return r.exam_percent != null && Number(r.exam_percent) < PASS_PERCENT;
    return true;
  });

  const avgAtt = filtered.filter((r) => r.attendance_percent != null);
  const avgExam = filtered.filter((r) => r.exam_percent != null);
  const avgAsg = filtered.filter((r) => r.assignment_percent != null);
  const mean = (list: Row[], key: string) => (list.length ? Math.round(list.reduce((s, r) => s + Number(r[key]), 0) / list.length) : null);
  const lowCount = filtered.filter((r) => r.attendance_percent != null && Number(r.attendance_percent) < threshold).length;

  return (
    <TabsPage
      title="Student Performance"
      description="Monitor attendance, assignment scores, and examination performance for your classes."
      tabs={[
        {
          key: "overview",
          label: "Overview",
          render: () => (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Students" value={filtered.length} icon={Users} loading={perf.isLoading} />
                <StatCard label="Avg Attendance" value={mean(avgAtt, "attendance_percent") == null ? "—" : `${mean(avgAtt, "attendance_percent")}%`} icon={ClipboardCheck} tone="success" loading={perf.isLoading} />
                <StatCard label="Avg Exam Score" value={mean(avgExam, "exam_percent") == null ? "—" : `${mean(avgExam, "exam_percent")}%`} icon={Award} loading={perf.isLoading} />
                <StatCard label="Below Threshold" value={lowCount} hint={`Under ${threshold}% attendance`} icon={AlertTriangle} tone={lowCount ? "danger" : "success"} loading={perf.isLoading} />
              </div>
              <Panel title="Filters">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="perf-sec">Section</Label>
                    <select id="perf-sec" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
                      <option value="all">All sections</option>
                      {sectionNames.map((n) => <option key={n} value={n}>Section {n}</option>)}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="perf-status">Focus</Label>
                    <select id="perf-status" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                      <option value="all">All students</option>
                      <option value="low_att">Low attendance (&lt; {threshold}%)</option>
                      <option value="low_exam">Low exam score (&lt; {PASS_PERCENT}%)</option>
                    </select>
                  </div>
                </div>
              </Panel>
              <ChartCard
                title="Attendance vs Exam average"
                {...(mean(avgAsg, "assignment_percent") != null ? { description: `Overall assignment avg: ${mean(avgAsg, "assignment_percent")}%` } : {})}
                data={filtered.slice(0, 12).map((r) => ({ name: r.full_name, attendance: Number(r.attendance_percent ?? 0), exam: Number(r.exam_percent ?? 0) }))}
                xKey="name"
                series={[{ key: "attendance", label: "Attendance %" }, { key: "exam", label: "Exam %" }]}
                unit="%"
                loading={perf.isLoading}
              />
              <DataTable
                title="Student performance table"
                rows={filtered}
                loading={perf.isLoading}
                error={perf.error}
                columns={[
                  { label: "Student", value: (r) => r.full_name },
                  { label: "Enrollment", value: (r) => r.enrollment_no },
                  { label: "Section", value: (r) => r.section_name },
                  { label: "Attendance", value: (r) => (r.attendance_percent == null ? "—" : `${r.attendance_percent}%`), render: (r) => <PercentBar value={r.attendance_percent == null ? null : Number(r.attendance_percent)} threshold={threshold} /> },
                  { label: "Exam Avg", value: (r) => (r.exam_percent == null ? "—" : `${r.exam_percent}%`) },
                  { label: "Assignment Avg", value: (r) => (r.assignment_percent == null ? "—" : `${r.assignment_percent}%`) },
                ]}
              />
            </div>
          ),
        },
        {
          key: "exams",
          label: "Examination results",
          render: () => (
            <DataTable
              title="Examination performance"
              rows={examResults.data ?? []}
              loading={examResults.isLoading}
              error={examResults.error}
              columns={[
                { label: "Student", value: (r) => studentsMap.data?.map.get(r.student_id)?.full_name ?? "—" },
                { label: "Enrollment", value: (r) => studentsMap.data?.map.get(r.student_id)?.enrollment_no ?? "—" },
                { label: "Examination", value: (r) => r.examinations?.name },
                { label: "Marks", value: (r) => `${r.marks}/${r.examinations?.max_marks ?? "—"}` },
                { label: "Grade", value: (r) => r.grade },
              ]}
            />
          ),
        },
      ]}
    />
  );
}

/* ---------------------------------- Reports & Analytics (Admin) ---------------------------------- */
export function ReportsPage() {
  const dir = useDirectory();
  const { search } = useUrlState();
  const year = new Date().getFullYear();
  const [kind, setKind] = useState(search.tab === "audit" ? "audit" : "attendance");
  const [from, setFrom] = useState(`${year}-01-01`);
  const [to, setTo] = useState(`${year}-12-31`);
  const [deptId, setDeptId] = useState("");
  const [courseId, setCourseId] = useState("");

  const departments = useQuery({
    queryKey: ["report-departments"],
    staleTime: 60_000,
    queryFn: async () => ((await db.from("departments").select("id, name").order("name")).data ?? []) as Row[],
  });
  const courses = useQuery({
    queryKey: ["report-courses", deptId],
    staleTime: 60_000,
    queryFn: async () => {
      let q = db.from("courses").select("id, name, department_id").order("name");
      if (deptId) q = q.eq("department_id", deptId);
      return ((await q).data ?? []) as Row[];
    },
  });

  const deptParam = deptId || null;
  const courseParam = courseId || null;

  const report = useQuery({
    queryKey: ["reports-v2", kind, from, to, deptParam, courseParam],
    queryFn: async () => {
      if (kind === "attendance") {
        const [trend, byDept] = await Promise.all([
          db.rpc("report_attendance", { _from: from || `${year}-01-01`, _to: to || `${year}-12-31`, _department: deptParam, _course: courseParam }),
          db.rpc("report_department_attendance"),
        ]);
        if (trend.error) throw trend.error;
        if (byDept.error) throw byDept.error;
        return {
          rows: ((trend.data ?? []) as Row[]).map((r) => ({ ...r, month_label: fmtMonth(r.month), percent: attendancePercent(Number(r.present), Number(r.total)) })),
          secondary: (byDept.data ?? []) as Row[],
        };
      }
      if (kind === "fees") {
        const [monthly, dues] = await Promise.all([
          db.rpc("report_fees", { _from: from || `${year}-01-01`, _to: to || `${year}-12-31`, _department: deptParam, _course: courseParam }),
          db.from("v_fee_dues").select("*").gt("balance", 0).order("due_date").limit(500),
        ]);
        if (monthly.error) throw monthly.error;
        if (dues.error) throw dues.error;
        let duesRows = (dues.data ?? []) as Row[];
        if (deptParam) duesRows = duesRows.filter((d) => d.department_id === deptParam);
        if (courseParam) duesRows = duesRows.filter((d) => d.course_id === courseParam);
        return {
          rows: ((monthly.data ?? []) as Row[]).map((r) => ({ ...r, month_label: fmtMonth(r.month), collected: Number(r.collected) })),
          secondary: duesRows,
        };
      }
      if (kind === "enrollment") {
        const { data, error } = await db.rpc("report_enrollment", { _department: deptParam, _course: courseParam });
        if (error) throw error;
        return { rows: (data ?? []) as Row[], secondary: [] as Row[] };
      }
      if (kind === "performance") {
        const [bySub, top] = await Promise.all([
          db.rpc("report_performance", { _department: deptParam, _course: courseParam }),
          db.rpc("report_top_students", { _department: deptParam, _course: courseParam }),
        ]);
        if (bySub.error) throw bySub.error;
        if (top.error) throw top.error;
        return { rows: (bySub.data ?? []) as Row[], secondary: (top.data ?? []) as Row[] };
      }
      if (kind === "semesters") {
        const { data, error } = await db.rpc("report_semesters", { _department: deptParam, _course: courseParam });
        if (error) throw error;
        return { rows: ((data ?? []) as Row[]).map((r) => ({ ...r, label: `Sem ${r.semester}` })), secondary: [] as Row[] };
      }
      if (kind === "assignments") {
        const { data, error } = await db.rpc("report_assignments", { _department: deptParam, _course: courseParam });
        if (error) throw error;
        return { rows: (data ?? []) as Row[], secondary: [] as Row[] };
      }
      const { data, error } = await db.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return { rows: (data ?? []) as Row[], secondary: [] as Row[] };
    },
  });

  const rows = report.data?.rows ?? [];
  const secondary = report.data?.secondary ?? [];

  return (
    <div className="space-y-4">
      <PageHeader title="Reports & Analytics" description="Analyze attendance, fees, enrollment, results, assignments, and audit activity." />
      <Panel title="Report filters">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <Label htmlFor="rep-kind">Report</Label>
            <select id="rep-kind" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="attendance">Attendance trends</option>
              <option value="fees">Fee collection & dues</option>
              <option value="enrollment">Enrollment by department</option>
              <option value="performance">Subject performance</option>
              <option value="semesters">Semester pass rates</option>
              <option value="assignments">Assignment submissions</option>
              <option value="audit">Activity & audit log</option>
            </select>
          </div>
          {kind !== "audit" && (
            <>
              <div>
                <Label htmlFor="rep-dept">Department</Label>
                <select id="rep-dept" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={deptId} onChange={(e) => { setDeptId(e.target.value); setCourseId(""); }}>
                  <option value="">All departments</option>
                  {(departments.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <Label htmlFor="rep-course">Course</Label>
                <select id="rep-course" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                  <option value="">All courses</option>
                  {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </>
          )}
          {(kind === "attendance" || kind === "fees") && (
            <>
              <div><Label htmlFor="rep-from">From</Label><Input id="rep-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
              <div><Label htmlFor="rep-to">To</Label><Input id="rep-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            </>
          )}
        </div>
      </Panel>

      {kind === "attendance" && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Monthly attendance rate" data={rows} xKey="month_label" series={[{ key: "percent", label: "Attendance %" }]} kind="area" unit="%" loading={report.isLoading} />
            <ChartCard title="Attendance by department" data={secondary} xKey="name" series={[{ key: "percent", label: "Attendance %" }]} unit="%" loading={report.isLoading} />
          </div>
          <DataTable title="Monthly attendance summary" rows={rows} loading={report.isLoading} error={report.error}
            columns={[{ label: "Month", value: (r) => r.month_label }, { label: "Present", value: (r) => r.present }, { label: "Total marked", value: (r) => r.total }, { label: "Rate", value: (r) => (r.percent == null ? "—" : `${r.percent}%`) }]} />
          <DataTable title="Department attendance" rows={secondary} loading={report.isLoading} error={report.error}
            columns={[{ label: "Department", value: (r) => r.name }, { label: "Attendance %", value: (r) => (r.percent == null ? "—" : `${r.percent}%`) }]} />
        </>
      )}

      {kind === "fees" && (
        <>
          <ChartCard title="Monthly fee collection" data={rows} xKey="month_label" series={[{ key: "collected", label: "Collected (₹)" }]} loading={report.isLoading} />
          <DataTable title="Monthly fee collection" rows={rows} loading={report.isLoading} error={report.error}
            columns={[{ label: "Month", value: (r) => r.month_label }, { label: "Collected", value: (r) => money(r.collected) }]} />
          <DataTable title="Outstanding student dues" rows={secondary} loading={report.isLoading} error={report.error}
            columns={[{ label: "Student", value: (r) => r.full_name }, { label: "Enrollment", value: (r) => r.enrollment_no }, { label: "Fee", value: (r) => r.name }, { label: "Due Date", value: (r) => fmtDate(r.due_date) }, { label: "Amount", value: (r) => money(r.amount) }, { label: "Paid", value: (r) => money(r.paid) }, { label: "Balance", value: (r) => money(r.balance) }]} />
        </>
      )}

      {kind === "enrollment" && (
        <>
          <ChartCard title="Active students by department" data={rows} xKey="name" series={[{ key: "students", label: "Students" }]} kind="pie" loading={report.isLoading} />
          <DataTable title="Enrollment by department" rows={rows} loading={report.isLoading} error={report.error}
            columns={[{ label: "Department", value: (r) => r.name }, { label: "Active students", value: (r) => r.students }]} />
        </>
      )}

      {kind === "performance" && (
        <>
          <ChartCard title="Average marks by subject" data={rows} xKey="subject_name" series={[{ key: "average_percent", label: "Average %" }]} unit="%" loading={report.isLoading} />
          <DataTable title="Subject performance" rows={rows} loading={report.isLoading} error={report.error}
            columns={[{ label: "Subject", value: (r) => r.subject_name }, { label: "Average %", value: (r) => `${r.average_percent ?? 0}%` }, { label: "Results count", value: (r) => r.results }]} />
          <DataTable title="Top performing students" rows={secondary} loading={report.isLoading} error={report.error}
            columns={[{ label: "Student", value: (r) => r.full_name }, { label: "Enrollment", value: (r) => r.enrollment_no }, { label: "Average %", value: (r) => `${r.average_percent ?? 0}%` }]} />
        </>
      )}

      {kind === "semesters" && (
        <>
          <ChartCard title="Semester average & pass rate" data={rows} xKey="label" series={[{ key: "average_percent", label: "Average %" }, { key: "pass_percent", label: "Pass %" }]} unit="%" loading={report.isLoading} />
          <DataTable title="Semester performance" rows={rows} loading={report.isLoading} error={report.error}
            columns={[{ label: "Semester", value: (r) => `Semester ${r.semester}` }, { label: "Average %", value: (r) => `${r.average_percent ?? 0}%` }, { label: "Pass %", value: (r) => `${r.pass_percent ?? 0}%` }]} />
        </>
      )}

      {kind === "assignments" && (
        <>
          <ChartCard title="Assignment submissions by subject" data={rows} xKey="subject_name" series={[{ key: "expected", label: "Expected" }, { key: "submitted", label: "Submitted" }]} loading={report.isLoading} />
          <DataTable title="Assignment submission rates" rows={rows} loading={report.isLoading} error={report.error}
            columns={[{ label: "Subject", value: (r) => r.subject_name }, { label: "Expected", value: (r) => r.expected }, { label: "Submitted", value: (r) => r.submitted }, { label: "Rate", value: (r) => (Number(r.expected) > 0 ? `${Math.round((Number(r.submitted) / Number(r.expected)) * 100)}%` : "—") }]} />
        </>
      )}

      {kind === "audit" && (
        <DataTable
          title="Activity and audit log"
          description="Automatic trail of student changes, attendance edits, marks, fee payments, and leave decisions."
          rows={rows}
          loading={report.isLoading}
          error={report.error}
          columns={[
            { label: "When", value: (r) => fmtDateTime(r.created_at) },
            { label: "Actor", value: (r) => (r.actor_id ? dir.data?.map.get(r.actor_id) ?? "System" : "System") },
            { label: "Entity", value: (r) => String(r.entity ?? "").replace(/_/g, " ") },
            { label: "Action", value: (r) => r.action, render: (r) => <StatusBadge status={r.action === "deleted" ? "rejected" : r.action === "created" ? "active" : "pending"} label={r.action} /> },
          ]}
        />
      )}
    </div>
  );
}
