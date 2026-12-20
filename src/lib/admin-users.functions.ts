import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const uuid = z.string().uuid();
const optionalUuid = uuid.nullish();

const createUserSchema = z.object({
  role: z.enum(["admin", "teacher", "student"]),
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(8).max(72),
  enrollment_no: z.string().trim().max(40).nullish(),
  employee_no: z.string().trim().max(40).nullish(),
  designation: z.string().trim().max(80).nullish(),
  department_id: optionalUuid,
  course_id: optionalUuid,
  semester_id: optionalUuid,
  section_id: optionalUuid,
  academic_year: z.string().trim().max(20).nullish(),
  phone: z.string().trim().max(30).nullish(),
  guardian_name: z.string().trim().max(120).nullish(),
});

type Result = { ok: true } | { ok: false; error: string };

export const createUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => createUserSchema.parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    // The caller's own (access-limited) connection decides whether they are an admin and of which institution.
    const [{ data: isAdmin }, { data: institutionId }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("my_institution"),
    ]);
    if (!isAdmin || !institutionId) return { ok: false, error: "Only administrators can add users." };

    if (data.role === "student" && !data.enrollment_no) return { ok: false, error: "Enrollment number is required." };
    if (data.role === "teacher" && !data.employee_no) return { ok: false, error: "Employee number is required." };

    // Every linked record must belong to the admin's own institution.
    const links = [
      ["departments", data.department_id],
      ["courses", data.course_id],
      ["semesters", data.semester_id],
      ["sections", data.section_id],
    ] as const;
    for (const [table, id] of links) {
      if (!id) continue;
      const { data: found } = await context.supabase.from(table).select("id").eq("id", id).maybeSingle();
      if (!found) return { ok: false, error: "One of the selected options no longer exists." };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const created = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.full_name },
    });
    if (created.error || !created.data.user) {
      const taken = /already|registered|exists/i.test(created.error?.message ?? "");
      if (!taken) console.error("createUser failed", created.error);
      return { ok: false, error: taken ? "That email already has an account." : "The account couldn't be created. Please try again." };
    }
    const userId = created.data.user.id;

    const fail = async (error: { code?: string; message: string }): Promise<Result> => {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      if (error.code === "23505") return { ok: false, error: "That enrollment or employee number is already in use." };
      console.error("createUser rollback", error);
      return { ok: false, error: "The account couldn't be created. Please check the details and try again." };
    };

    const profile = await supabaseAdmin.from("profiles").insert({ id: userId, institution_id: institutionId, full_name: data.full_name, email: data.email });
    if (profile.error) return fail(profile.error);
    const role = await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: data.role });
    if (role.error) return fail(role.error);

    if (data.role === "student") {
      const { data: institution } = await context.supabase.from("institutions").select("academic_year").eq("id", institutionId).maybeSingle();
      const student = await supabaseAdmin.from("students").insert({
        institution_id: institutionId,
        user_id: userId,
        enrollment_no: data.enrollment_no ?? "",
        department_id: data.department_id ?? null,
        course_id: data.course_id ?? null,
        semester_id: data.semester_id ?? null,
        section_id: data.section_id ?? null,
        academic_year: data.academic_year || institution?.academic_year || "2026-27",
        phone: data.phone ?? null,
        guardian_name: data.guardian_name ?? null,
      });
      if (student.error) return fail(student.error);
    } else if (data.role === "teacher") {
      const teacher = await supabaseAdmin.from("teachers").insert({
        institution_id: institutionId,
        user_id: userId,
        employee_no: data.employee_no ?? "",
        department_id: data.department_id ?? null,
        designation: data.designation ?? null,
      });
      if (teacher.error) return fail(teacher.error);
    }
    return { ok: true };
  });

export const setUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ user_id: uuid, password: z.string().min(8).max(72) }).parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) return { ok: false, error: "Only administrators can reset passwords." };
    // Readable only when the person is in the admin's own institution.
    const { data: target } = await context.supabase.from("profiles").select("id").eq("id", data.user_id).maybeSingle();
    if (!target) return { ok: false, error: "That person isn't in your institution." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.user_id, { password: data.password });
    if (error) {
      console.error("setUserPassword failed", error);
      return { ok: false, error: "The password couldn't be changed. Please try again." };
    }
    return { ok: true };
  });
