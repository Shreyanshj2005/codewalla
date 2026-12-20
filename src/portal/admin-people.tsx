import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, KeyRound, Loader2, UserCheck, UserX } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/common";
import { CrudPage, FieldInput, missingField, type CrudConfig, type Field } from "@/components/crud/CrudPage";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createUser, setUserPassword } from "@/lib/admin-users.functions";
import { classLabel, db, fmtDate, friendlyError, type Row } from "@/lib/db";
import { PORTAL_LABEL } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { PLACEMENT_FIELDS, REL } from "./configs";

const ACCOUNT_FIELDS: Field[] = [
  { name: "full_name", label: "Full name", required: true },
  { name: "email", label: "Email", type: "email", required: true, only: "create" },
  { name: "password", label: "Temporary password", type: "password", required: true, only: "create", help: "At least 8 characters. Give it to the user privately; they can change it in Settings." },
];

export function PeoplePage({ kind }: { kind: "students" | "faculty" }) {
  const me = useMe();
  const create = useServerFn(createUser);
  const resetPassword = useServerFn(setUserPassword);
  const [detail, setDetail] = useState<Row | null>(null);
  const [reset, setReset] = useState<Row | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const student = kind === "students";
  const view = student ? "v_students" : "v_teachers";
  const table = student ? "students" : "teachers";

  const fields: Field[] = student
    ? [...ACCOUNT_FIELDS, { name: "enrollment_no", label: "Enrollment number", required: true }, ...PLACEMENT_FIELDS,
       { name: "academic_year", label: "Academic year", required: true, default: me.institution.academic_year },
       { name: "phone", label: "Phone" }, { name: "guardian_name", label: "Guardian name" }]
    : [...ACCOUNT_FIELDS, { name: "employee_no", label: "Employee number", required: true },
       { name: "department_id", label: "Department", type: "relation", relation: REL.department }, { name: "designation", label: "Designation" }];

  const config: CrudConfig = {
    id: kind,
    title: student ? "Student Management" : "Faculty Management",
    description: student ? "Create student accounts and assign their department, course and class." : "Create faculty accounts and manage their departments.",
    table, view, noun: student ? "Student" : "Faculty member",
    orderBy: { column: "full_name", ascending: true },
    searchColumns: ["full_name", "email", student ? "enrollment_no" : "employee_no"],
    searchPlaceholder: student ? "Search name or enrollment number…" : "Search name or employee number…",
    columns: [
      { label: student ? "Student" : "Faculty member", value: (r) => r.full_name, sort: "full_name", render: (r) => (
        <button type="button" onClick={() => setDetail(r)} className="text-left hover:text-primary"><p className="font-medium">{r.full_name}</p><p className="text-xs text-muted-foreground">{r.email}</p></button>
      ) },
      { label: student ? "Enrollment no." : "Employee no.", value: (r) => r.enrollment_no ?? r.employee_no },
      { label: "Department", value: (r) => r.department_name },
      ...(student ? [{ label: "Class", value: (r: Row) => classLabel(r) }] : [{ label: "Designation", value: (r: Row) => r.designation }]),
      { label: "Status", value: (r) => (r.is_active && r.status === "active" ? "active" : "inactive"), render: (r) => <StatusBadge status={r.is_active && r.status === "active" ? "active" : "inactive"} /> },
    ],
    fields, canCreate: true, canEdit: true,
    onCreate: async (p) => {
      const result = await create({ data: { ...p, role: student ? "student" : "teacher" } });
      if (!result.ok) throw new Error(result.error);
    },
    onUpdate: async (r, p) => {
      const { full_name, ...record } = p;
      const a = await db.from("profiles").update({ full_name }).eq("id", r.user_id);
      if (a.error) throw a.error;
      const b = await db.from(table).update(record).eq("id", r.id);
      if (b.error) throw b.error;
    },
    rowActions: [
      { label: "View details", icon: Eye, run: (r) => setDetail(r) },
      { label: "Set new password", icon: KeyRound, run: (r) => { setPassword(""); setReset(r); } },
      { label: "Deactivate", icon: UserX, show: (r) => r.is_active, success: "Account deactivated.", run: async (r) => {
        const { error } = await db.from("profiles").update({ is_active: false }).eq("id", r.user_id);
        if (error) throw error;
        const b = await db.from(table).update({ status: "inactive" }).eq("id", r.id);
        if (b.error) throw b.error;
      } },
      { label: "Reactivate", icon: UserCheck, show: (r) => !r.is_active, success: "Account reactivated.", run: async (r) => {
        const { error } = await db.from("profiles").update({ is_active: true }).eq("id", r.user_id);
        if (error) throw error;
        const b = await db.from(table).update({ status: "active" }).eq("id", r.id);
        if (b.error) throw b.error;
      } },
    ],
  };

  const history = useQuery({
    queryKey: ["enrollment-history", detail?.id], enabled: student && !!detail,
    queryFn: async () => (await db.from("student_enrollments").select("*, courses(name), semesters(number), sections(name)").eq("student_id", detail.id).order("created_at", { ascending: false })).data as Row[],
  });

  const details: [string, unknown][] = detail ? [
    ["Name", detail.full_name], ["Email", detail.email], [student ? "Enrollment number" : "Employee number", detail.enrollment_no ?? detail.employee_no],
    ["Department", detail.department_name], ...(student ? [["Course", detail.course_name], ["Semester", detail.semester_number], ["Section", detail.section_name], ["Academic year", detail.academic_year], ["Phone", detail.phone], ["Guardian", detail.guardian_name]] as [string, unknown][] : [["Designation", detail.designation]] as [string, unknown][]),
  ] : [];

  return (
    <>
      <CrudPage config={config} />
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{detail?.full_name}</DialogTitle><DialogDescription>{student ? "Student" : "Faculty"} details</DialogDescription></DialogHeader>
          <dl className="grid grid-cols-2 gap-3">{details.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm font-medium">{value == null || value === "" ? "—" : String(value)}</dd></div>)}</dl>
          {student && (history.data?.length ?? 0) > 0 && <div className="mt-3"><h3 className="text-sm font-semibold">Enrollment history</h3><ul className="mt-2 space-y-2">{history.data?.map((h) => <li key={h.id} className="rounded-lg border p-2 text-sm">{h.courses?.name ?? "Not assigned"} · Sem {h.semesters?.number ?? "—"} · Sec {h.sections?.name ?? "—"}<p className="text-xs text-muted-foreground">{h.academic_year} · {h.status} · {fmtDate(h.created_at)}</p></li>)}</ul></div>}
        </DialogContent>
      </Dialog>
      <Dialog open={!!reset} onOpenChange={(o) => !o && setReset(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Set a new password</DialogTitle><DialogDescription>For {reset?.full_name}. Give it to them privately; they can change it in Settings.</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            if (!reset || password.length < 8) return void toast.error("At least 8 characters are needed.");
            setBusy(true);
            try {
              const r = await resetPassword({ data: { user_id: reset.user_id, password } });
              if (!r.ok) toast.error(r.error);
              else { toast.success("Password changed."); setReset(null); }
            } catch { toast.error("The password couldn't be changed."); }
            finally { setBusy(false); }
          }}>
            <div className="space-y-1.5"><Label htmlFor="reset-user-password">New password</Label><Input id="reset-user-password" type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            <DialogFooter><Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save password</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function StudentsPage() { return <PeoplePage kind="students" />; }
export function FacultyPage() { return <PeoplePage kind="faculty" />; }

/** Every account and its protected role. Roles are chosen when creating an account, not in editable profile data. */
export function UsersPage() {
  const me = useMe();
  const config: CrudConfig = {
    id: "users", title: "Users & Roles", description: "View every account, create another administrator and deactivate access.", table: "profiles", noun: "Administrator",
    select: "*, user_roles!user_roles_user_id_fkey(role)", orderBy: { column: "full_name", ascending: true }, searchColumns: ["full_name", "email"],
    columns: [
      { label: "Name", value: (r) => r.full_name, sort: "full_name", render: (r) => <span className="font-medium">{r.full_name}</span> },
      { label: "Email", value: (r) => r.email },
      { label: "Role", value: (r) => (r.user_roles ?? []).map((x: Row) => x.role).join(", "), render: (r) => <span className="capitalize">{(r.user_roles ?? []).map((x: Row) => x.role).join(", ") || "—"}</span> },
      { label: "Status", value: (r) => r.is_active ? "active" : "inactive", render: (r) => <StatusBadge status={r.is_active ? "active" : "inactive"} /> },
    ],
    rowActions: [
      { label: "Deactivate", icon: UserX, show: (r) => r.is_active && r.id !== me.userId, success: "Account deactivated.", run: async (r) => { const { error } = await db.from("profiles").update({ is_active: false }).eq("id", r.id); if (error) throw error; } },
      { label: "Reactivate", icon: UserCheck, show: (r) => !r.is_active, success: "Account reactivated.", run: async (r) => { const { error } = await db.from("profiles").update({ is_active: true }).eq("id", r.id); if (error) throw error; } },
    ],
  };
  const create = useServerFn(createUser);
  config.fields = ACCOUNT_FIELDS;
  config.canCreate = true;
  config.onCreate = async (p) => {
    const r = await create({ data: { ...p, role: "admin" } });
    if (!r.ok) throw new Error(r.error);
  };
  return <CrudPage config={config} />;
}
