import { createContext, useContext, type ReactNode } from "react";

import { db, type Row } from "@/lib/db";

export type Role = "admin" | "teacher" | "student";
export const ROLES: Role[] = ["admin", "teacher", "student"];
export const isRole = (v: string): v is Role => (ROLES as string[]).includes(v);

export type Institution = {
  id: string;
  name: string;
  code: string | null;
  address: string | null;
  contact_email: string | null;
  academic_year: string;
  attendance_threshold: number;
};

export type Me = {
  userId: string;
  email: string;
  fullName: string;
  role: Role | null;
  institution: Institution | null;
  /** The student's own record with class names, when the user is a student. */
  student: Row | null;
  /** The teacher's own record, when the user is a teacher. */
  teacher: Row | null;
};

export async function loadMe(user: { id: string; email?: string | undefined }): Promise<Me> {
  const [profile, roles, student, teacher] = await Promise.all([
    db.from("profiles").select("*, institutions(*)").eq("id", user.id).maybeSingle(),
    db.from("user_roles").select("role").eq("user_id", user.id),
    db.from("v_students").select("*").eq("user_id", user.id).maybeSingle(),
    db.from("v_teachers").select("*").eq("user_id", user.id).maybeSingle(),
  ]);
  const held = ((roles.data ?? []) as { role: Role }[]).map((r) => r.role);
  const role = profile.data ? (ROLES.find((r) => held.includes(r)) ?? null) : null;
  return {
    userId: user.id,
    email: user.email ?? profile.data?.email ?? "",
    fullName: profile.data?.full_name ?? user.email ?? "User",
    role,
    institution: (profile.data?.institutions as Institution | undefined) ?? null,
    student: student.data ?? null,
    teacher: teacher.data ?? null,
  };
}

export type ActiveMe = Me & { role: Role; institution: Institution };

const MeContext = createContext<ActiveMe | null>(null);

export function MeProvider({ me, children }: { me: ActiveMe; children: ReactNode }) {
  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}

export function useMe(): ActiveMe {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe must be used inside the signed-in area");
  return me;
}
