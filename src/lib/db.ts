import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";

// Rows read through the dynamic module engine are untyped on purpose: one engine serves every table.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = any;

/** The signed-in browser client without table typing. Row-level security still applies to every call. */
export const db = supabase as unknown as SupabaseClient;

export function friendlyError(error: unknown): string {
  const e = error as { code?: string; message?: string } | null;
  const code = e?.code ?? "";
  const message = e?.message ?? "";
  if (code === "23505") return "That entry already exists.";
  if (code === "23503") return "This is still linked to other records, so it can't be removed or changed.";
  if (code === "23502") return "Please fill in every required field.";
  if (code === "23514") return "One of the values isn't allowed. Please check the form.";
  if (code === "42501" || /row-level security/i.test(message)) return "You don't have permission to do that.";
  return message || "Something went wrong. Please try again.";
}

export const fmtDate = (v: string | null | undefined) =>
  v ? new Date(v.length === 10 ? `${v}T00:00:00` : v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export const fmtDateTime = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

export const fmtTime = (v: string | null | undefined) => (v ? v.slice(0, 5) : "—");

export const fmtMonth = (v: string) =>
  new Date(`${v.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });

export const money = (v: number | string | null | undefined) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(v ?? 0));

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const initials = (name: string | null | undefined) =>
  (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("") || "?";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
/** ISO weekday: Monday = 1 … Sunday = 7. */
export const isoWeekday = (d = new Date()) => ((d.getDay() + 6) % 7) + 1;

export const classLabel = (r: { course_name?: string | null; semester_number?: number | null; section_name?: string | null }) =>
  [r.course_name, r.semester_number ? `Sem ${r.semester_number}` : null, r.section_name ? `Sec ${r.section_name}` : null]
    .filter(Boolean)
    .join(" · ") || "—";

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export const downloadCsv = (name: string, headers: string[], rows: (string | number | null | undefined)[][]) =>
  downloadBlob(new Blob([`\uFEFF${toCsv(headers, rows)}`], { type: "text/csv;charset=utf-8" }), `${name}.csv`);

/** Starts a download of a private stored file through a one-minute link. */
export async function downloadStored(bucket: string, path: string, filename: string) {
  const { data, error } = await db.storage.from(bucket).createSignedUrl(path, 60, { download: filename });
  if (error || !data) throw error ?? new Error("File not found");
  window.location.assign(data.signedUrl);
}

export const safeFileName = (name: string) => name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-120);
