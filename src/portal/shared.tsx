import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Bot, CalendarDays, Check, ChevronLeft, ChevronRight, ChevronsUpDown, Download, ExternalLink, Eye, Loader2, MessageSquarePlus, Moon, RotateCcw, Search, Send, Sparkles, Sun, X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from "@/components/common";
import { CrudPage, TabsPage, type CrudConfig } from "@/components/crud/CrudPage";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { askAssistant } from "@/lib/assistant.functions";
import { DAYS, db, downloadStored, fmtDate, fmtDateTime, fmtTime, friendlyError, initials, isoWeekday, today, type Row } from "@/lib/db";
import { PORTAL_LABEL } from "@/lib/nav";
import { useMe, type ActiveMe } from "@/lib/session";
import { getTheme, setTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { materialFolder, NONE_ID, REL, sectionLabel, subjectLabel, uploadFile, useDirectory } from "./configs";

/** The classes (subject + section) a teacher is assigned to. */
export function useMyClasses() {
  const me = useMe();
  return useQuery({
    queryKey: ["my-classes", me.teacher?.id],
    enabled: !!me.teacher,
    queryFn: async () => {
      const { data, error } = await db
        .from("teacher_assignments")
        .select("id, subject_id, section_id, subjects(name, code, credits), sections(name, semesters(number, courses(name)))")
        .eq("teacher_id", me.teacher.id);
      if (error) throw error;
      return (data as Row[]).map((r) => ({
        id: r.id as string,
        subject_id: r.subject_id as string,
        section_id: r.section_id as string,
        subject: r.subjects as Row,
        section: sectionLabel(r.sections),
        label: `${r.subjects?.name} · ${sectionLabel(r.sections)}`,
      }));
    },
  });
}

/* ---------------------------------- Notices ---------------------------------- */
export function NoticesPage() {
  const me = useMe();
  const dir = useDirectory();
  const [viewing, setViewing] = useState<Row | null>(null);
  const mine = (r: Row) => me.role === "admin" || r.author_id === me.userId;
  const authorName = (r: Row) => dir.data?.map.get(r.author_id) ?? (r.author_id === me.userId ? me.fullName : "—");
  const config: CrudConfig = {
    id: "notices",
    title: me.role === "teacher" ? "Announcements" : "Notice Board",
    description: me.role === "student" ? "Notices from your institution and teachers." : "Publish notices; the people they are for get a notification.",
    table: "announcements",
    searchColumns: ["title", "body"],
    filters: [{ key: "audience", label: "Audience", options: [{ value: "all", label: "Everyone" }, { value: "students", label: "Students" }, { value: "teachers", label: "Teachers" }], apply: (q, v) => q.eq("audience", v) }],
    noun: "Notice",
    columns: [
      { label: "Notice", value: (r) => r.title, sort: "title", render: (r) => (
        <button type="button" onClick={() => setViewing(r)} className="max-w-xl whitespace-normal text-left hover:text-primary">
          <p className="font-medium">{r.title}</p>
          <p className="line-clamp-2 text-sm text-muted-foreground">{r.body}</p>
        </button>
      ) },
      { label: "For", value: (r) => r.audience, render: (r) => <StatusBadge status={r.audience} label={r.audience === "all" ? "Everyone" : r.audience} /> },
      { label: "Posted by", value: authorName },
      { label: "Date", value: (r) => fmtDate(r.created_at), sort: "created_at" },
    ],
    fields: [
      { name: "title", label: "Title", required: true, full: true },
      { name: "body", label: "Message", type: "textarea", required: true },
      {
        name: "audience", label: "Who is it for", type: "select", required: true, default: me.role === "admin" ? "all" : "students",
        options: me.role === "admin"
          ? [{ value: "all", label: "Everyone" }, { value: "students", label: "Students" }, { value: "teachers", label: "Teachers" }]
          : [{ value: "students", label: "Students" }],
      },
    ],
    canCreate: me.role !== "student",
    canEdit: me.role !== "student" && mine,
    canDelete: me.role !== "student" && mine,
    beforeSave: (p, { editing }) => (editing ? p : { ...p, author_id: me.userId }),
    rowActions: [{ label: "Read full notice", icon: Eye, run: (r) => setViewing(r) }],
  };
  return (
    <>
      <CrudPage config={config} />
      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{viewing?.title}</DialogTitle>
            <DialogDescription>
              Posted by {viewing ? authorName(viewing) : ""} · {fmtDateTime(viewing?.created_at)}
            </DialogDescription>
          </DialogHeader>
          <div className="whitespace-pre-wrap break-words text-sm leading-relaxed">{viewing?.body}</div>
          <DialogFooter>
            <StatusBadge status={viewing?.audience} label={viewing?.audience === "all" ? "Everyone" : viewing?.audience} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ----------------------------------- Leave ----------------------------------- */
export function LeavePage() {
  const me = useMe();
  const admin = me.role === "admin";
  const dir = useDirectory();
  const queryClient = useQueryClient();
  const [viewing, setViewing] = useState<Row | null>(null);
  const [reviewing, setReviewing] = useState<{ row: Row; status: "approved" | "rejected" } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [busy, setBusy] = useState(false);

  const submitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewing) return;
    setBusy(true);
    try {
      const { error } = await db
        .from("leave_applications")
        .update({ status: reviewing.status, reviewed_by: me.userId, review_note: reviewNote.trim() || null })
        .eq("id", reviewing.row.id);
      if (error) throw error;
      toast.success(reviewing.status === "approved" ? "Leave approved." : "Leave rejected.");
      setReviewing(null);
      setReviewNote("");
      await queryClient.invalidateQueries({ queryKey: ["crud"] });
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const config: CrudConfig = {
    id: "leave",
    title: admin ? "Leave Management" : "Leave Applications",
    description: admin ? "Approve or reject leave requests from students and faculty." : "Apply for leave and follow the decision.",
    table: "leave_applications",
    select: admin ? "*, profiles(full_name, email)" : "*",
    noun: admin ? "Leave request" : "Leave application",
    filter: (q) => (admin ? q : q.eq("applicant_id", me.userId)),
    filters: [
      { key: "status", label: "Status", options: ["pending", "approved", "rejected"].map((v) => ({ value: v, label: v[0]?.toUpperCase() + v.slice(1) })), apply: (q, v) => q.eq("status", v) },
      ...(admin ? [{ key: "applicant_role", label: "Role", options: [{ value: "student", label: "Student" }, { value: "teacher", label: "Teacher" }], apply: (q: any, v: string) => q.eq("applicant_role", v) }] : []),
    ],
    columns: [
      ...(admin ? [{ label: "Applicant", value: (r: Row) => r.profiles?.full_name ?? dir.data?.map.get(r.applicant_id) }, { label: "Role", value: (r: Row) => r.applicant_role, render: (r: Row) => <span className="capitalize">{r.applicant_role}</span> }] : []),
      { label: "From", value: (r) => fmtDate(r.from_date), sort: "from_date" },
      { label: "To", value: (r) => fmtDate(r.to_date), sort: "to_date" },
      { label: "Reason", value: (r) => r.reason, render: (r) => <button type="button" onClick={() => setViewing(r)} className="line-clamp-2 max-w-sm whitespace-normal text-left hover:text-primary">{r.reason}</button> },
      { label: "Status", value: (r) => r.status, render: (r) => <StatusBadge status={r.status} /> },
      { label: "Review note", value: (r) => r.review_note, render: (r) => <span className="line-clamp-1 max-w-xs text-muted-foreground">{r.review_note || "—"}</span> },
    ],
    fields: [
      { name: "from_date", label: "From", type: "date", required: true },
      { name: "to_date", label: "To", type: "date", required: true },
      { name: "reason", label: "Reason", type: "textarea", required: true },
    ],
    canCreate: !admin,
    canDelete: (r) => !admin && r.status === "pending",
    beforeSave: (p) => {
      if (p.to_date < p.from_date) throw new Error("The end date can't be before the start date.");
      return { ...p, applicant_id: me.userId, applicant_role: me.role };
    },
    rowActions: [
      { label: "View details", icon: Eye, run: (r) => setViewing(r) },
      ...(admin
        ? [
            { label: "Approve", icon: Check, show: (r: Row) => r.status === "pending", run: (r: Row) => { setReviewNote(""); setReviewing({ row: r, status: "approved" }); } },
            { label: "Reject", icon: X, show: (r: Row) => r.status === "pending", run: (r: Row) => { setReviewNote(""); setReviewing({ row: r, status: "rejected" }); } },
          ]
        : []),
    ],
  };
  return (
    <>
      <CrudPage config={config} />
      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Leave application</DialogTitle>
            <DialogDescription>
              {viewing ? `${fmtDate(viewing.from_date)} – ${fmtDate(viewing.to_date)}` : ""}
            </DialogDescription>
          </DialogHeader>
          {viewing && (
            <dl className="space-y-3 text-sm">
              {admin && <div><dt className="text-xs text-muted-foreground">Applicant</dt><dd className="font-medium">{viewing.profiles?.full_name ?? dir.data?.map.get(viewing.applicant_id) ?? "—"} <span className="capitalize text-muted-foreground">({viewing.applicant_role})</span></dd></div>}
              <div><dt className="text-xs text-muted-foreground">Status</dt><dd className="mt-1"><StatusBadge status={viewing.status} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">Reason</dt><dd className="mt-0.5 whitespace-pre-wrap break-words">{viewing.reason}</dd></div>
              {viewing.reviewed_by && <div><dt className="text-xs text-muted-foreground">Reviewed by</dt><dd>{dir.data?.map.get(viewing.reviewed_by) ?? "Administrator"}</dd></div>}
              {viewing.review_note && <div><dt className="text-xs text-muted-foreground">Review note</dt><dd className="mt-0.5 whitespace-pre-wrap break-words">{viewing.review_note}</dd></div>}
            </dl>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!reviewing} onOpenChange={(o) => !busy && !o && setReviewing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{reviewing?.status === "approved" ? "Approve leave request" : "Reject leave request"}</DialogTitle>
            <DialogDescription>
              {reviewing ? `${reviewing.row.profiles?.full_name ?? dir.data?.map.get(reviewing.row.applicant_id) ?? "Applicant"} · ${fmtDate(reviewing.row.from_date)} – ${fmtDate(reviewing.row.to_date)}` : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitReview} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="leave-review-note">Review note (optional)</Label>
              <Textarea id="leave-review-note" rows={3} placeholder="Add a short note for the applicant…" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setReviewing(null)}>Cancel</Button>
              <Button type="submit" variant={reviewing?.status === "rejected" ? "destructive" : "default"} disabled={busy}>
                {busy && <Loader2 className="animate-spin" />} {reviewing?.status === "approved" ? "Approve" : "Reject"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ---------------------------------- Library ---------------------------------- */
const loanStatus = (r: Row) => (r.returned_at ? "returned" : r.due_at < today() ? "overdue" : "issued");

export function LibraryPage() {
  const me = useMe();
  const admin = me.role === "admin";
  const books: CrudConfig = {
    id: "library-books",
    table: "library_books",
    noun: "Book",
    orderBy: { column: "title", ascending: true },
    searchColumns: ["title", "author", "isbn", "category"],
    searchPlaceholder: "Search by title, author or ISBN…",
    filters: [
      { key: "availability", label: "Availability", options: [{ value: "available", label: "Available" }, { value: "out", label: "All issued" }], apply: (q, v) => (v === "available" ? q.gt("available_copies", 0) : q.eq("available_copies", 0)) },
    ],
    columns: [
      { label: "Title", value: (r) => r.title, sort: "title", render: (r) => <span className="font-medium">{r.title}</span> },
      { label: "Author", value: (r) => r.author, sort: "author" },
      { label: "Category", value: (r) => r.category },
      { label: "ISBN", value: (r) => r.isbn },
      { label: "Available", value: (r) => `${r.available_copies} of ${r.total_copies}`, render: (r) => <StatusBadge status={r.available_copies > 0 ? "active" : "inactive"} label={`${r.available_copies} of ${r.total_copies}`} /> },
    ],
    fields: [
      { name: "title", label: "Title", required: true, full: true },
      { name: "author", label: "Author", required: true },
      { name: "category", label: "Category" },
      { name: "isbn", label: "ISBN" },
      { name: "total_copies", label: "Total copies", type: "number", required: true, default: 1, min: 0 },
      { name: "available_copies", label: "Copies on the shelf", type: "number", required: true, default: 1, min: 0 },
    ],
    canCreate: admin, canEdit: admin, canDelete: admin,
    beforeSave: (p) => {
      if (p.available_copies > p.total_copies) throw new Error("Copies on the shelf can't be more than total copies.");
      return p;
    },
  };
  const loans: CrudConfig = {
    id: "library-loans",
    table: "library_transactions",
    select: "*, library_books(title, author), profiles(full_name)",
    noun: "Loan",
    orderBy: { column: "issued_at", ascending: false },
    filter: (q) => (admin ? q : q.eq("borrower_id", me.userId)),
    filters: [
      {
        key: "loan_status", label: "Status",
        options: [{ value: "issued", label: "Issued" }, { value: "overdue", label: "Overdue" }, { value: "returned", label: "Returned" }],
        apply: (q, v) => (v === "returned" ? q.not("returned_at", "is", null) : v === "overdue" ? q.is("returned_at", null).lt("due_at", today()) : q.is("returned_at", null).gte("due_at", today())),
      },
    ],
    columns: [
      { label: "Book", value: (r) => r.library_books?.title, render: (r) => <span className="font-medium">{r.library_books?.title}</span> },
      ...(admin ? [{ label: "Borrower", value: (r: Row) => r.profiles?.full_name }] : []),
      { label: "Issued", value: (r) => fmtDate(r.issued_at), sort: "issued_at" },
      { label: "Due", value: (r) => fmtDate(r.due_at), sort: "due_at" },
      { label: "Returned", value: (r) => fmtDate(r.returned_at) },
      { label: "Status", value: loanStatus, render: (r) => <StatusBadge status={loanStatus(r)} /> },
    ],
    fields: [
      { name: "book_id", label: "Book", type: "relation", required: true, relation: { table: "library_books", select: "id, title, available_copies", label: (r) => `${r.title} (${r.available_copies} available)`, order: "title", filter: (q) => q.gt("available_copies", 0) } },
      { name: "borrower_id", label: "Borrower", type: "relation", required: true, relation: REL.person },
      { name: "due_at", label: "Return by", type: "date", required: true },
    ],
    canCreate: admin, canDelete: admin,
    beforeSave: (p) => {
      if (p.due_at < today()) throw new Error("The return date can't be in the past.");
      return p;
    },
    rowActions: admin
      ? [{
          label: "Mark returned", icon: RotateCcw, show: (r) => !r.returned_at, success: "Book marked as returned.",
          run: async (r) => {
            const { error } = await db.from("library_transactions").update({ returned_at: today() }).eq("id", r.id);
            if (error) throw error;
          },
        }]
      : [],
    emptyText: admin ? "Issue a book to a student or teacher to see it here." : "Books issued to you by the library appear here.",
  };
  return (
    <TabsPage
      title={admin ? "Library Management" : "Library"}
      description={admin ? "Manage the catalogue and track issued books." : "Search the catalogue and see the books issued to you."}
      tabs={[
        { key: "books", label: "Books", render: () => <CrudPage config={books} /> },
        { key: "loans", label: admin ? "Issued books" : "My books", render: () => <CrudPage config={loans} /> },
      ]}
    />
  );
}

/* --------------------------------- Placements -------------------------------- */
export function PlacementsPage() {
  const me = useMe();
  const admin = me.role === "admin";
  const [viewing, setViewing] = useState<Row | null>(null);
  const stamp = today();
  const config: CrudConfig = {
    id: "placements",
    title: admin ? "Placement Management" : "Placement & Internship",
    description: admin ? "Post jobs and internships for students." : "Open jobs and internships shared by your institution.",
    table: "placements",
    noun: "Opportunity",
    orderBy: { column: "deadline", ascending: true },
    searchColumns: ["company", "role", "location"],
    filters: [
      { key: "type", label: "Type", options: [{ value: "job", label: "Job" }, { value: "internship", label: "Internship" }], apply: (q, v) => q.eq("type", v) },
      { key: "window", label: "Status", options: [{ value: "open", label: "Open" }, { value: "closed", label: "Closed" }], apply: (q, v) => (v === "open" ? q.gte("deadline", stamp) : q.lt("deadline", stamp)) },
    ],
    columns: [
      { label: "Company", value: (r) => r.company, sort: "company", render: (r) => (
        <button type="button" onClick={() => setViewing(r)} className="text-left font-medium hover:text-primary">{r.company}</button>
      ) },
      { label: "Role", value: (r) => r.role, render: (r) => (
        <div className="max-w-sm whitespace-normal"><p>{r.role}</p>{r.description && <p className="line-clamp-2 text-xs text-muted-foreground">{r.description}</p>}</div>
      ) },
      { label: "Type", value: (r) => r.type, render: (r) => <StatusBadge status={r.type === "job" ? "submitted" : "pending"} label={r.type} /> },
      { label: "Package", value: (r) => r.package },
      { label: "Location", value: (r) => r.location },
      { label: "Apply by", value: (r) => fmtDate(r.deadline), sort: "deadline" },
      { label: "Status", value: (r) => (r.deadline < stamp ? "closed" : "open"), render: (r) => <StatusBadge status={r.deadline < stamp ? "inactive" : "active"} label={r.deadline < stamp ? "Closed" : "Open"} /> },
    ],
    fields: [
      { name: "company", label: "Company", required: true },
      { name: "role", label: "Role", required: true },
      { name: "type", label: "Type", type: "select", required: true, default: "job", options: [{ value: "job", label: "Job" }, { value: "internship", label: "Internship" }] },
      { name: "package", label: "Package / stipend", placeholder: "e.g. ₹6 LPA" },
      { name: "location", label: "Location" },
      { name: "deadline", label: "Apply by", type: "date", required: true },
      { name: "apply_url", label: "Application link", placeholder: "https://…", full: true },
      { name: "description", label: "Details", type: "textarea" },
    ],
    canCreate: admin, canEdit: admin, canDelete: admin,
    beforeSave: (p) => {
      if (p.apply_url && !/^https?:\/\//i.test(p.apply_url)) throw new Error("The application link must start with http:// or https://");
      return p;
    },
    rowActions: [
      { label: "View details", icon: Eye, run: (r) => setViewing(r) },
      { label: "Open application link", icon: ExternalLink, show: (r) => !!r.apply_url, run: (r) => void window.open(r.apply_url, "_blank", "noopener,noreferrer") },
    ],
  };
  return (
    <>
      <CrudPage config={config} />
      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{viewing?.role}</DialogTitle>
            <DialogDescription>{viewing?.company} · {viewing?.type}</DialogDescription>
          </DialogHeader>
          {viewing && (
            <div className="space-y-4 text-sm">
              <dl className="grid grid-cols-2 gap-3">
                <div><dt className="text-xs text-muted-foreground">Package / stipend</dt><dd className="font-medium">{viewing.package || "—"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Location</dt><dd className="font-medium">{viewing.location || "—"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Apply by</dt><dd className="font-medium">{fmtDate(viewing.deadline)}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Status</dt><dd className="mt-0.5"><StatusBadge status={viewing.deadline < stamp ? "inactive" : "active"} label={viewing.deadline < stamp ? "Closed" : "Open"} /></dd></div>
              </dl>
              {viewing.description && (
                <div>
                  <p className="text-xs text-muted-foreground">Details</p>
                  <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">{viewing.description}</p>
                </div>
              )}
              {viewing.apply_url && (
                <DialogFooter>
                  <Button asChild>
                    <a href={viewing.apply_url} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open application link</a>
                  </Button>
                </DialogFooter>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ----------------------------------- Exams ----------------------------------- */
export function ExamsList({ title }: { title?: string }) {
  const me = useMe();
  const admin = me.role === "admin";
  const classes = useMyClasses();
  const sectionIds = [...new Set((classes.data ?? []).map((c) => c.section_id))];
  const sectionsMeta = useQuery({
    queryKey: ["sections-semesters"],
    enabled: admin,
    staleTime: 60_000,
    queryFn: async () => new Map<string, string>(((await db.from("sections").select("id, semester_id")).data ?? []).map((s: Row) => [s.id as string, s.semester_id as string])),
  });
  const setPublished = async (r: Row, results_published: boolean) => {
    const { error } = await db.from("examinations").update({ results_published }).eq("id", r.id);
    if (error) throw error;
  };
  const config: CrudConfig = {
    id: `exams-${me.role}-${sectionIds.join(",")}`,
    ...(title ? { title, description: me.role === "student" ? "Your examination schedule." : "Examinations for the classes you teach. Enter marks under Marks & Grading." } : {}),
    table: "examinations",
    select: "*, subjects(name, code), sections(name, semesters(number, courses(name)))",
    noun: "Examination",
    orderBy: { column: "exam_date", ascending: true },
    searchColumns: ["name", "room"],
    filters: [
      { key: "results_published", label: "Results", options: [{ value: "true", label: "Published" }, { value: "false", label: "Not published" }], apply: (q, v) => q.eq("results_published", v === "true") },
    ],
    filter: (q) => (me.role === "student" ? q.eq("section_id", me.student?.section_id ?? NONE_ID) : me.role === "teacher" ? q.in("section_id", sectionIds.length ? sectionIds : [NONE_ID]) : q),
    columns: [
      { label: "Examination", value: (r) => r.name, sort: "name", render: (r) => <span className="font-medium">{r.name}</span> },
      { label: "Subject", value: (r) => subjectLabel(r.subjects) },
      ...(me.role === "student" ? [] : [{ label: "Class", value: (r: Row) => sectionLabel(r.sections) }]),
      { label: "Date", value: (r) => fmtDate(r.exam_date), sort: "exam_date" },
      { label: "Time", value: (r) => fmtTime(r.start_time) },
      { label: "Max marks", value: (r) => r.max_marks },
      { label: "Room", value: (r) => r.room },
      { label: "Results", value: (r) => (r.results_published ? "Published" : "Not published"), render: (r) => <StatusBadge status={r.results_published ? "published" : "draft"} label={r.results_published ? "Published" : "Not published"} /> },
    ],
    fields: [
      { name: "name", label: "Examination name", required: true, placeholder: "e.g. Mid-term", full: true },
      { name: "section_id", label: "Class", type: "relation", required: true, relation: REL.section },
      {
        name: "subject_id", label: "Subject", type: "relation", required: true,
        relation: {
          ...REL.subject, cacheKey: "exam-subject-by-section", deps: ["section_id"],
          clientFilter: (rows, v) => {
            const semId = v.section_id ? sectionsMeta.data?.get(v.section_id) : undefined;
            return semId ? rows.filter((r) => r.semester_id === semId) : rows;
          },
        },
      },
      { name: "exam_date", label: "Date", type: "date", required: true },
      { name: "start_time", label: "Start time", type: "time" },
      { name: "duration_minutes", label: "Duration (minutes)", type: "number", required: true, default: 180, min: 1 },
      { name: "max_marks", label: "Maximum marks", type: "number", required: true, default: 100, min: 1 },
      { name: "room", label: "Room" },
    ],
    canCreate: admin, canEdit: admin, canDelete: admin,
    rowActions: admin
      ? [
          { label: "Publish results", icon: Check, show: (r) => !r.results_published, run: (r) => setPublished(r, true), success: "Results published. Students have been notified." },
          { label: "Unpublish results", icon: X, show: (r) => r.results_published, run: (r) => setPublished(r, false), success: "Results hidden from students." },
        ]
      : [],
  };
  if (me.role === "teacher" && classes.isLoading) return <ListSkeleton />;
  return <CrudPage config={config} />;
}

/* --------------------------------- Materials --------------------------------- */
export function MaterialsPage() {
  const me = useMe();
  const student = me.role === "student";
  const classes = useMyClasses();
  const subjectIds = [...new Set((classes.data ?? []).map((c) => c.subject_id))];
  const sectionIds = [...new Set((classes.data ?? []).map((c) => c.section_id))];
  const none = ["00000000-0000-0000-0000-000000000000"];
  const config: CrudConfig = {
    id: `materials-${me.role}-${subjectIds.join(",")}`,
    title: "Study Materials",
    description: student ? "Notes and files shared by your teachers." : "Upload notes, PDFs and slides for your classes.",
    table: "study_materials",
    select: "*, subjects(name, code), sections(name)",
    noun: "Material",
    searchColumns: ["title", "description", "file_name"],
    filter: (q) => (me.role === "teacher" ? q.eq("teacher_id", me.teacher?.id ?? none[0]) : q),
    columns: [
      { label: "Title", value: (r) => r.title, sort: "title", render: (r) => (
        <div className="max-w-md whitespace-normal"><p className="font-medium">{r.title}</p>{r.description && <p className="line-clamp-1 text-xs text-muted-foreground">{r.description}</p>}</div>
      ) },
      { label: "Subject", value: (r) => subjectLabel(r.subjects) },
      { label: "For", value: (r) => (r.sections?.name ? `Section ${r.sections.name}` : "All sections") },
      { label: "File", value: (r) => r.file_name },
      { label: "Added", value: (r) => fmtDate(r.created_at), sort: "created_at" },
    ],
    fields: [
      { name: "title", label: "Title", required: true, full: true },
      { name: "subject_id", label: "Subject", type: "relation", required: true, relation: me.role === "teacher" ? { ...REL.subject, cacheKey: `mat-sub-${subjectIds.join(",")}`, filter: (q) => q.in("id", subjectIds.length ? subjectIds : none) } : REL.subject },
      { name: "section_id", label: "Section (leave empty for all)", type: "relation", relation: me.role === "teacher" ? { ...REL.section, cacheKey: `mat-sec-${sectionIds.join(",")}`, filter: (q) => q.in("id", sectionIds.length ? sectionIds : none) } : REL.section },
      { name: "description", label: "Description", type: "textarea" },
      { name: "file", label: "File (up to 20 MB)", type: "file", required: true, only: "create", full: true },
    ],
    canCreate: !student, canEdit: !student, canDelete: !student,
    beforeSave: async (p, { values, editing }) => {
      if (editing) return p;
      const stored = await uploadFile("materials", materialFolder(me), values.file as File);
      return { ...p, ...stored, ...(me.teacher ? { teacher_id: me.teacher.id } : {}) };
    },
    rowActions: [{ label: "Download", icon: Download, run: (r) => downloadStored("materials", r.file_path, r.file_name) }],
    emptyText: student ? "Your teachers haven't shared anything yet." : "Upload your first file for a class.",
  };
  if (me.role === "teacher" && classes.isLoading) return <ListSkeleton />;
  return <CrudPage config={config} />;
}

/* --------------------------------- Timetable --------------------------------- */
export function TimetablePage() {
  const me = useMe();
  const dir = useDirectory();
  const list = useQuery({
    queryKey: ["timetable", me.role, me.userId],
    queryFn: async () => {
      let q = db.from("timetables").select("*, subjects(name, code), sections(name, semesters(number, courses(name))), teachers(user_id)").order("start_time");
      if (me.role === "student") q = q.eq("section_id", me.student?.section_id ?? NONE_ID);
      if (me.role === "teacher") q = q.eq("teacher_id", me.teacher?.id ?? NONE_ID);
      const { data, error } = await q.limit(500);
      if (error) throw error;
      return data as Row[];
    },
  });
  const teacherName = (s: Row) => (s.teachers?.user_id ? dir.data?.map.get(s.teachers.user_id) : undefined);
  const todayNo = isoWeekday();
  const used = new Set((list.data ?? []).map((r) => r.day_of_week as number));
  const days = DAYS.map((name, i) => ({ name, no: i + 1 })).filter((d) => d.no <= 6 || used.has(d.no));
  return (
    <div>
      <PageHeader title={me.role === "student" ? "My Timetable" : "Timetable"} description="Your weekly class schedule." />
      {list.isError ? (
        <Panel><ErrorState message={friendlyError(list.error)} onRetry={() => void list.refetch()} /></Panel>
      ) : list.isLoading ? (
        <Panel><ListSkeleton rows={6} /></Panel>
      ) : !list.data?.length ? (
        <Panel><EmptyState icon={CalendarDays} title="No classes scheduled yet" text="Your timetable appears here once the administrator sets it up." /></Panel>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {days.map((d) => {
            const slots = list.data.filter((r) => r.day_of_week === d.no);
            return (
              <Panel key={d.no} title={d.name} {...(d.no === todayNo ? { description: "Today" } : {})} className={cn(d.no === todayNo && "ring-2 ring-primary/40")}>
                {slots.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No classes.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {slots.map((s) => (
                      <li key={s.id} className="rounded-lg border-l-3 border-primary bg-muted/60 px-3 py-2">
                        <p className="text-sm font-medium">{s.subjects?.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {fmtTime(s.start_time)}–{fmtTime(s.end_time)}
                          {s.room ? ` · Room ${s.room}` : ""}
                          {me.role === "student" ? (teacherName(s) ? ` · ${teacherName(s)}` : "") : ` · ${sectionLabel(s.sections)}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- Calendar --------------------------------- */
type CalEvent = { date: string; label: string; kind: "exam" | "assignment" | "fee" | "leave" };
const KIND_STYLE: Record<CalEvent["kind"], string> = {
  exam: "bg-destructive/12 text-destructive",
  assignment: "bg-accent text-accent-foreground",
  fee: "bg-warning/20 text-warning-foreground dark:text-warning",
  leave: "bg-success/15 text-success",
};

export function CalendarPage() {
  const me = useMe();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [kindFilter, setKindFilter] = useState<"all" | CalEvent["kind"]>("all");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const first = iso(cursor);
  const last = iso(new Date(y, m + 1, 0));

  const events = useQuery({
    queryKey: ["calendar", me.userId, first],
    queryFn: async () => {
      let exams = db.from("examinations").select("name, exam_date, subjects(name)").gte("exam_date", first).lte("exam_date", last);
      if (me.role === "student") exams = exams.eq("section_id", me.student?.section_id ?? NONE_ID);
      const [e, a, f, l] = await Promise.all([
        exams,
        db.from("v_assignment_overview").select("title, due_at, subject_name").eq("status", "published").gte("due_at", `${first}T00:00:00`).lte("due_at", `${last}T23:59:59`),
        me.role === "student"
          ? db.from("v_student_fees").select("name, due_date").gte("due_date", first).lte("due_date", last)
          : me.role === "admin" ? db.from("fee_structures").select("name, due_date").gte("due_date", first).lte("due_date", last) : Promise.resolve({ data: [] as Row[] }),
        db.from("leave_applications").select("from_date, to_date, status").eq("applicant_id", me.userId).eq("status", "approved").lte("from_date", last).gte("to_date", first),
      ]);
      const out: CalEvent[] = [];
      for (const r of (e.data ?? []) as Row[]) out.push({ date: r.exam_date, label: `Exam: ${r.name} (${r.subjects?.name ?? ""})`, kind: "exam" });
      for (const r of (a.data ?? []) as Row[]) out.push({ date: iso(new Date(r.due_at)), label: `Due: ${r.title}`, kind: "assignment" });
      for (const r of (f.data ?? []) as Row[]) out.push({ date: r.due_date, label: `Fee due: ${r.name}`, kind: "fee" });
      for (const r of (l.data ?? []) as Row[]) {
        for (let d = new Date(`${r.from_date}T00:00:00`); iso(d) <= r.to_date; d.setDate(d.getDate() + 1)) {
          const dStr = iso(d);
          if (dStr >= first && dStr <= last) out.push({ date: dStr, label: "Approved leave", kind: "leave" });
        }
      }
      return out.sort((x, z) => x.date.localeCompare(z.date));
    },
  });

  const visibleEvents = useMemo(
    () => (events.data ?? []).filter((ev) => kindFilter === "all" || ev.kind === kindFilter),
    [events.data, kindFilter],
  );
  const lead = (cursor.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const cells = [...Array.from({ length: lead }, () => null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const byDate = useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    for (const ev of visibleEvents) map.set(ev.date, [...(map.get(ev.date) ?? []), ev]);
    return map;
  }, [visibleEvents]);
  const todayIso = today();
  const sidebarEvents = selectedDate ? (byDate.get(selectedDate) ?? []) : visibleEvents;

  return (
    <div>
      <PageHeader
        title="Calendar"
        description="Exams, assignment deadlines, fee due dates and your approved leave."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const now = new Date();
                setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                setSelectedDate(todayIso);
              }}
            >
              Today
            </Button>
            <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => { setCursor(new Date(y, m - 1, 1)); setSelectedDate(""); }}><ChevronLeft /></Button>
            <span className="min-w-36 text-center text-sm font-semibold">{cursor.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</span>
            <Button variant="outline" size="icon" aria-label="Next month" onClick={() => { setCursor(new Date(y, m + 1, 1)); setSelectedDate(""); }}><ChevronRight /></Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {(["all", "exam", "assignment", "fee", "leave"] as const).map((k) => (
          <Button key={k} size="sm" variant={kindFilter === k ? "default" : "outline"} className="capitalize" onClick={() => setKindFilter(k)}>
            {k === "all" ? "All events" : k}
          </Button>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel className="p-3">
          <div className="grid grid-cols-7 text-center text-xs font-medium text-muted-foreground">
            {DAYS.map((d) => <div key={d} className="py-2">{d.slice(0, 3)}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, i) => {
              if (day === null) return <div key={`b${i}`} />;
              const date = `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const evs = byDate.get(date) ?? [];
              const selected = selectedDate === date;
              return (
                <button
                  type="button"
                  key={date}
                  onClick={() => setSelectedDate(selected ? "" : date)}
                  className={cn(
                    "min-h-20 rounded-lg border p-1.5 text-left transition-colors hover:border-primary/60",
                    date === todayIso && "border-primary bg-accent/50",
                    selected && "ring-2 ring-primary",
                  )}
                >
                  <p className={cn("text-xs font-medium", date === todayIso && "text-primary")}>{day}</p>
                  <div className="mt-1 space-y-1">
                    {evs.slice(0, 2).map((ev, j) => (
                      <p key={j} title={ev.label} className={cn("truncate rounded px-1 py-0.5 text-[10px] font-medium", KIND_STYLE[ev.kind])}>{ev.label}</p>
                    ))}
                    {evs.length > 2 && <p className="text-[10px] text-muted-foreground">+{evs.length - 2} more</p>}
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>
        <Panel
          title={selectedDate ? fmtDate(selectedDate) : "This month"}
          action={selectedDate ? <Button variant="ghost" size="sm" onClick={() => setSelectedDate("")}>Show month</Button> : undefined}
        >
          {events.isLoading ? <ListSkeleton /> : !sidebarEvents.length ? (
            <EmptyState icon={CalendarDays} title="Nothing scheduled" text={selectedDate ? "No events on this day." : "No events fall in this month."} />
          ) : (
            <ul className="space-y-2.5">
              {sidebarEvents.map((ev, i) => (
                <li key={i} className="flex items-start gap-3">
                  <span className={cn("mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase", KIND_STYLE[ev.kind])}>{ev.kind}</span>
                  <div className="min-w-0"><p className="text-sm">{ev.label}</p><p className="text-xs text-muted-foreground">{fmtDate(ev.date)}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

/* ---------------------------------- Messages --------------------------------- */
export function MessagesPage() {
  const me = useMe();
  const dir = useDirectory();
  const queryClient = useQueryClient();
  const [active, setActive] = useState<string>("");
  const [draft, setDraft] = useState("");
  const [picking, setPicking] = useState(false);
  const [threadSearch, setThreadSearch] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const key = ["messages", me.userId];
  const list = useQuery({
    queryKey: key,
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await db
        .from("messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return data as Row[];
    },
  });
  const threads = useMemo(() => {
    const map = new Map<string, { id: string; name: string; last: Row; unread: number }>();
    for (const msg of list.data ?? []) {
      const mineSent = msg.sender_id === me.userId;
      const id = mineSent ? msg.recipient_id : msg.sender_id;
      const resolvedName = dir.data?.map.get(id) ?? "Campus user";
      const t = map.get(id) ?? { id, name: resolvedName, last: msg, unread: 0 };
      if (!mineSent && !msg.read_at) t.unread += 1;
      map.set(id, t);
    }
    const all = [...map.values()];
    const q = threadSearch.trim().toLowerCase();
    return q ? all.filter((t) => t.name.toLowerCase().includes(q) || String(t.last.body).toLowerCase().includes(q)) : all;
  }, [list.data, me.userId, dir.data, threadSearch]);
  const recipients = useMemo(
    () => (dir.data?.list ?? []).filter((p) => p.id !== me.userId),
    [dir.data, me.userId],
  );
  const conversation = (list.data ?? []).filter((x) => x.sender_id === active || x.recipient_id === active).reverse();
  const activeName = dir.data?.map.get(active) ?? threads.find((t) => t.id === active)?.name ?? "";
  const unreadHere = conversation.some((x) => x.recipient_id === me.userId && !x.read_at);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [conversation.length, active]);
  useEffect(() => {
    if (!active || !unreadHere) return;
    void db.from("messages").update({ read_at: new Date().toISOString() }).eq("recipient_id", me.userId).eq("sender_id", active).is("read_at", null)
      .then(() => queryClient.invalidateQueries({ queryKey: key }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, unreadHere]);

  const send = useMutation({
    mutationFn: async () => {
      const { error } = await db.from("messages").insert({ sender_id: me.userId, recipient_id: active, body: draft.trim() });
      if (error) throw error;
    },
    onSuccess: () => {
      setDraft("");
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(friendlyError(e)),
  });

  return (
    <div>
      <PageHeader
        title="Messages"
        description="Private messages with people at your institution."
        actions={<Button size="sm" onClick={() => setPicking((p) => !p)}><MessageSquarePlus /> New message</Button>}
      />
      {picking && (
        <Panel className="mb-4" title="Who do you want to message?">
          <div className="max-w-md">
            <Popover open={picking} onOpenChange={setPicking}>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" role="combobox" className="w-full justify-between font-normal">
                  <span className="text-muted-foreground">Choose a person…</span>
                  <ChevronsUpDown className="opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search people…" />
                  <CommandList>
                    <CommandEmpty>{dir.isLoading ? "Loading directory…" : "No other active users found."}</CommandEmpty>
                    <CommandGroup>
                      {recipients.map((p) => (
                        <CommandItem
                          key={p.id}
                          value={`${p.full_name} ${p.id}`}
                          onSelect={() => {
                            setActive(p.id);
                            setPicking(false);
                          }}
                        >
                          <span className="truncate">{p.full_name}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
        </Panel>
      )}
      <div className="surface grid min-h-[28rem] overflow-hidden md:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className={cn("border-b md:border-b-0 md:border-r", active && "hidden md:block")}>
          <div className="border-b p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input aria-label="Search conversations" className="h-9 pl-8" placeholder="Search conversations…" value={threadSearch} onChange={(e) => setThreadSearch(e.target.value)} />
            </div>
          </div>
          {list.isLoading ? <div className="p-4"><ListSkeleton /></div> : threads.length === 0 ? (
            <EmptyState title="No conversations yet" text="Start one with the New message button." />
          ) : (
            <ul className="divide-y">
              {threads.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setActive(t.id)} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/60", active === t.id && "bg-accent")}>
                    <Avatar className="size-9"><AvatarFallback className="text-xs">{initials(t.name)}</AvatarFallback></Avatar>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.last.body}</span>
                    </span>
                    {t.unread > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{t.unread}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
        <section className={cn("flex min-w-0 flex-col", !active && "hidden md:flex")}>
          {!active ? (
            <div className="flex flex-1 items-center justify-center"><EmptyState title="Select a conversation" text="Or start a new one." /></div>
          ) : (
            <>
              <header className="flex items-center gap-2 border-b px-4 py-3">
                <Button variant="ghost" size="icon-sm" className="md:hidden" aria-label="Back to conversations" onClick={() => setActive("")}><ChevronLeft /></Button>
                <p className="truncate text-sm font-semibold">{activeName}</p>
              </header>
              <div className="flex-1 space-y-2 overflow-y-auto p-4" style={{ maxHeight: "24rem" }}>
                {conversation.length === 0 && <p className="text-center text-sm text-muted-foreground">Say hello to start the conversation.</p>}
                {conversation.map((msg) => {
                  const mine = msg.sender_id === me.userId;
                  return (
                    <div key={msg.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                      <div className={cn("max-w-[80%] rounded-2xl px-3.5 py-2 text-sm", mine ? "bg-primary text-primary-foreground" : "bg-muted")}>
                        <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                        <p className={cn("mt-1 text-[10px]", mine ? "text-primary-foreground/70" : "text-muted-foreground")}>{fmtDateTime(msg.created_at)}</p>
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>
              <form
                className="flex items-center gap-2 border-t p-3"
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  if (draft.trim()) send.mutate();
                }}
              >
                <Input aria-label="Message" placeholder="Write a message…" maxLength={4000} value={draft} onChange={(e) => setDraft(e.target.value)} />
                <Button type="submit" size="icon" aria-label="Send message" disabled={!draft.trim() || send.isPending}>
                  {send.isPending ? <Loader2 className="animate-spin" /> : <Send />}
                </Button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/* ----------------------------------- Profile --------------------------------- */
function useRefreshMe() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: ["me"] });
    await router.invalidate();
  };
}

export function ProfilePage() {
  const me = useMe();
  const refreshMe = useRefreshMe();
  const [name, setName] = useState(me.fullName);
  const [busy, setBusy] = useState(false);
  const details: [string, string | number | null | undefined][] =
    me.role === "student"
      ? [["Enrollment number", me.student?.enrollment_no], ["Department", me.student?.department_name], ["Course", me.student?.course_name], ["Current semester", me.student?.semester_number],
         ["Section", me.student?.section_name], ["Academic year", me.student?.academic_year], ["Phone", me.student?.phone], ["Guardian", me.student?.guardian_name]]
      : me.role === "teacher"
        ? [["Employee number", me.teacher?.employee_no], ["Department", me.teacher?.department_name], ["Designation", me.teacher?.designation]]
        : [["Institution", me.institution.name], ["Academic year", me.institution.academic_year]];

  async function save(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return void toast.error("Please enter your full name.");
    setBusy(true);
    const { error } = await db.from("profiles").update({ full_name: name.trim() }).eq("id", me.userId);
    setBusy(false);
    if (error) return void toast.error(friendlyError(error));
    toast.success("Profile updated.");
    await refreshMe();
  }

  return (
    <div>
      <PageHeader title="My Profile" description="Your account and institution details." />
      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <Panel className="text-center">
          <Avatar className="mx-auto size-20"><AvatarFallback className="bg-brand text-2xl font-bold text-primary-foreground">{initials(me.fullName)}</AvatarFallback></Avatar>
          <h2 className="mt-3 text-lg font-semibold">{me.fullName}</h2>
          <p className="text-sm text-muted-foreground">{me.email}</p>
          <p className="mt-2 inline-flex rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">{PORTAL_LABEL[me.role]}</p>
        </Panel>
        <div className="space-y-4">
          <Panel title="Details" description={me.role === "admin" ? undefined : "Managed by your administrator. Ask them if anything is wrong."}>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {details.map(([label, value]) => (
                <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm font-medium">{value ?? "—"}</dd></div>
              ))}
            </dl>
          </Panel>
          <Panel title="Edit your name">
            <form onSubmit={save} className="flex max-w-md flex-wrap items-end gap-3">
              <div className="min-w-48 flex-1 space-y-1.5">
                <Label htmlFor="profile-name">Full name</Label>
                <Input id="profile-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <Button type="submit" disabled={busy || name.trim() === me.fullName}>{busy && <Loader2 className="animate-spin" />} Save</Button>
            </form>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Settings --------------------------------- */
export function SettingsPage() {
  const me = useMe();
  const refreshMe = useRefreshMe();
  const [theme, setThemeState] = useState<Theme>("light");
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState("");
  const [inst, setInst] = useState({ ...me.institution, code: me.institution.code ?? "", address: me.institution.address ?? "", contact_email: me.institution.contact_email ?? "" });
  useEffect(() => setThemeState(getTheme()), []);

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    if (pw.next.length < 8) return void toast.error("Choose a new password with at least 8 characters.");
    if (pw.next !== pw.confirm) return void toast.error("The new passwords don't match.");
    setBusy("pw");
    try {
      const check = await supabase.auth.signInWithPassword({ email: me.email, password: pw.current });
      if (check.error) {
        toast.error("Your current password isn't right.");
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: pw.next });
      if (error) {
        toast.error(error.message);
        return;
      }
      setPw({ current: "", next: "", confirm: "" });
      toast.success("Password changed.");
    } finally {
      setBusy("");
    }
  }

  async function saveInstitution(e: FormEvent) {
    e.preventDefault();
    const threshold = Number(inst.attendance_threshold);
    if (!inst.name.trim()) return void toast.error("The institution needs a name.");
    if (!inst.academic_year.trim()) return void toast.error("Please enter the academic year.");
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100) return void toast.error("Required attendance must be between 0 and 100.");
    setBusy("inst");
    const { error } = await db.from("institutions").update({
      name: inst.name.trim(), code: inst.code.trim() || null, address: inst.address.trim() || null, contact_email: inst.contact_email.trim() || null,
      academic_year: inst.academic_year.trim(), attendance_threshold: threshold,
    }).eq("id", me.institution.id);
    setBusy("");
    if (error) return void toast.error(friendlyError(error));
    toast.success("Institution settings saved.");
    await refreshMe();
  }

  return (
    <div>
      <PageHeader title={me.role === "admin" ? "Institution Settings" : "Settings"} description="Appearance, password and preferences." />
      <div className="grid gap-4 lg:grid-cols-2">
        {me.role === "admin" && (
          <Panel title="Institution" description="These details apply to everyone at your institution." className="lg:col-span-2">
            <form onSubmit={saveInstitution} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="inst-name">Institution name</Label><Input id="inst-name" maxLength={120} value={inst.name} onChange={(e) => setInst({ ...inst, name: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="inst-code">Short code</Label><Input id="inst-code" maxLength={20} value={inst.code} onChange={(e) => setInst({ ...inst, code: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="inst-email">Contact email</Label><Input id="inst-email" type="email" value={inst.contact_email} onChange={(e) => setInst({ ...inst, contact_email: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="inst-year">Academic year</Label><Input id="inst-year" maxLength={20} value={inst.academic_year} onChange={(e) => setInst({ ...inst, academic_year: e.target.value })} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="inst-address">Address</Label><Textarea id="inst-address" rows={2} value={inst.address} onChange={(e) => setInst({ ...inst, address: e.target.value })} /></div>
              <div className="space-y-1.5">
                <Label htmlFor="inst-threshold">Required attendance (%)</Label>
                <Input id="inst-threshold" type="number" min={0} max={100} value={inst.attendance_threshold} onChange={(e) => setInst({ ...inst, attendance_threshold: Number(e.target.value) })} />
                <p className="text-xs text-muted-foreground">Students below this get a shortage warning.</p>
              </div>
              <div className="flex items-end sm:col-span-2"><Button type="submit" disabled={busy === "inst"}>{busy === "inst" && <Loader2 className="animate-spin" />} Save institution settings</Button></div>
            </form>
          </Panel>
        )}
        <Panel title="Appearance" description="Choose how CodingWalla looks on this device.">
          <div className="grid max-w-sm grid-cols-2 gap-3">
            {(["light", "dark"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={theme === t}
                onClick={() => {
                  setTheme(t);
                  setThemeState(t);
                }}
                className={cn("flex items-center justify-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium capitalize transition-colors", theme === t ? "border-primary bg-accent text-accent-foreground" : "hover:bg-muted")}
              >
                {t === "light" ? <Sun className="size-4" /> : <Moon className="size-4" />} {t} mode
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="Change password">
          <form onSubmit={changePassword} className="max-w-sm space-y-3">
            <div className="space-y-1.5"><Label htmlFor="pw-current">Current password</Label><Input id="pw-current" type="password" required autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="pw-next">New password</Label><Input id="pw-next" type="password" required minLength={8} autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="pw-confirm">Confirm new password</Label><Input id="pw-confirm" type="password" required minLength={8} autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></div>
            <Button type="submit" disabled={busy === "pw"}>{busy === "pw" && <Loader2 className="animate-spin" />} Update password</Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}

/* --------------------------------- AI assistant ------------------------------ */
const SUGGESTIONS: Record<ActiveMe["role"], string[]> = {
  student: ["What is my attendance?", "What assignments are pending?", "When is my next examination?", "Show my timetable for today.", "What are the latest announcements?"],
  teacher: ["Show my classes today.", "Which students have low attendance?", "Show pending assignment submissions."],
  admin: ["Show total student enrollment.", "Which departments have low attendance?", "Show pending fee collections."],
};

export function AssistantPage() {
  const me = useMe();
  const ask = useServerFn(askAssistant);
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [draft, setDraft] = useState("");
  const [notConfigured, setNotConfigured] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const send = useMutation({
    mutationFn: (history: { role: "user" | "assistant"; content: string }[]) => ask({ data: { messages: history.slice(-20) } }),
    onSuccess: (reply) => {
      if (reply.status === "ok") setMessages((prev) => [...prev, { role: "assistant", content: reply.text }]);
      else if (reply.status === "not_configured") setNotConfigured(true);
      else toast.error(reply.message);
    },
    onError: () => toast.error("The assistant couldn't answer just now. Please try again."),
  });
  useEffect(() => endRef.current?.scrollIntoView({ block: "nearest" }), [messages.length, send.isPending]);

  const submit = (text: string) => {
    const content = text.trim().slice(0, 2000);
    if (!content || send.isPending) return;
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setDraft("");
    send.mutate(next);
  };

  return (
    <div>
      <PageHeader title="AI Campus Assistant" description="Ask about your own data. The assistant only sees what you are allowed to see." />
      {notConfigured ? (
        <Panel>
          <EmptyState icon={Bot} title="The assistant isn't set up yet" text="AI isn't connected for this app, so the assistant can't answer. Ask the app's owner to enable it; nothing here is simulated." />
        </Panel>
      ) : (
        <div className="surface flex min-h-[30rem] flex-col overflow-hidden">
          <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6" style={{ maxHeight: "32rem" }} aria-live="polite">
            {messages.length === 0 && (
              <div className="mx-auto max-w-lg py-6 text-center">
                <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand text-primary-foreground"><Sparkles className="size-6" /></span>
                <h2 className="mt-4 text-lg font-semibold">Hi {me.fullName.split(" ")[0]}, what would you like to know?</h2>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS[me.role].map((s) => (
                    <button key={s} type="button" onClick={() => submit(s)} className="rounded-full border bg-card px-3.5 py-1.5 text-sm hover:border-primary hover:text-primary">{s}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((msg, i) => (
              <div key={i} className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm", msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted")}>{msg.content}</div>
              </div>
            ))}
            {send.isPending && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Looking through your records…</div>
            )}
            <div ref={endRef} />
          </div>
          <form
            className="flex items-center gap-2 border-t p-3"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              submit(draft);
            }}
          >
            <Input aria-label="Ask the assistant" placeholder="Ask a question…" maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <Button type="submit" size="icon" aria-label="Send question" disabled={!draft.trim() || send.isPending}><Send /></Button>
          </form>
        </div>
      )}
    </div>
  );
}
