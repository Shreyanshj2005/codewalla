import {
  Banknote, BarChart3, Bell, BookOpen, Bot, Briefcase, Building2, CalendarDays, CalendarClock, ClipboardCheck, ClipboardList,
  FileText, GraduationCap, LayoutDashboard, Library, type LucideIcon, MessageSquare, Megaphone, NotebookPen, Plane, Settings,
  ShieldCheck, TrendingUp, UserCircle, Users, UsersRound, Layers, Award,
} from "lucide-react";

import type { Role } from "@/lib/session";

export type NavItem = { slug: string; label: string; icon: LucideIcon; group: string; hidden?: boolean };

const n = (slug: string, label: string, icon: LucideIcon, group: string, hidden = false): NavItem =>
  hidden ? { slug, label, icon, group, hidden } : { slug, label, icon, group };

export const NAV: Record<Role, NavItem[]> = {
  admin: [
    n("overview", "Overview", LayoutDashboard, "Home"),
    n("students", "Student Management", GraduationCap, "People"),
    n("faculty", "Faculty Management", UsersRound, "People"),
    n("users", "Users & Roles", ShieldCheck, "People"),
    n("departments", "Departments", Building2, "Academics"),
    n("courses", "Courses & Subjects", BookOpen, "Academics"),
    n("classes", "Classes & Sections", Layers, "Academics"),
    n("timetable", "Timetable", CalendarClock, "Academics"),
    n("attendance", "Attendance", ClipboardCheck, "Academics"),
    n("assignments", "Assignments", ClipboardList, "Academics"),
    n("exams", "Examinations & Results", Award, "Academics"),
    n("fees", "Fee Management", Banknote, "Operations"),
    n("leave", "Leave Management", Plane, "Operations"),
    n("library", "Library", Library, "Operations"),
    n("placements", "Placements", Briefcase, "Operations"),
    n("notices", "Notice Board", Megaphone, "Operations"),
    n("messages", "Messages", MessageSquare, "Operations"),
    n("reports", "Reports & Analytics", BarChart3, "Insights"),
    n("assistant", "AI Campus Assistant", Bot, "Insights"),
    n("settings", "Institution Settings", Settings, "System"),
    n("profile", "My Profile", UserCircle, "System", true),
  ],
  teacher: [
    n("dashboard", "Dashboard", LayoutDashboard, "Home"),
    n("profile", "My Profile", UserCircle, "Home"),
    n("classes", "My Classes", Users, "Teaching"),
    n("subjects", "My Subjects", BookOpen, "Teaching"),
    n("attendance", "Attendance", ClipboardCheck, "Teaching"),
    n("assignments", "Assignments", ClipboardList, "Teaching"),
    n("materials", "Study Materials", FileText, "Teaching"),
    n("marks", "Marks & Grading", NotebookPen, "Teaching"),
    n("exams", "Examinations", Award, "Teaching"),
    n("timetable", "Timetable", CalendarClock, "Teaching"),
    n("performance", "Student Performance", TrendingUp, "Teaching"),
    n("leave", "Leave Applications", Plane, "Campus"),
    n("notices", "Announcements", Megaphone, "Campus"),
    n("messages", "Messages", MessageSquare, "Campus"),
    n("calendar", "Calendar", CalendarDays, "Campus"),
    n("assistant", "AI Campus Assistant", Bot, "Campus"),
    n("settings", "Settings", Settings, "Campus"),
  ],
  student: [
    n("dashboard", "Dashboard", LayoutDashboard, "Home"),
    n("profile", "My Profile", UserCircle, "Home"),
    n("attendance", "My Attendance", ClipboardCheck, "Academics"),
    n("timetable", "My Timetable", CalendarClock, "Academics"),
    n("subjects", "My Subjects", BookOpen, "Academics"),
    n("assignments", "Assignments", ClipboardList, "Academics"),
    n("materials", "Study Materials", FileText, "Academics"),
    n("exams", "Examinations", Award, "Academics"),
    n("results", "Results & Grades", TrendingUp, "Academics"),
    n("fees", "Fee Management", Banknote, "Campus"),
    n("leave", "Leave Applications", Plane, "Campus"),
    n("library", "Library", Library, "Campus"),
    n("placements", "Placement & Internship", Briefcase, "Campus"),
    n("notices", "Notice Board", Bell, "Campus"),
    n("calendar", "Calendar", CalendarDays, "Campus"),
    n("messages", "Messages", MessageSquare, "Campus"),
    n("assistant", "AI Campus Assistant", Bot, "Campus"),
    n("settings", "Settings", Settings, "Campus"),
  ],
};

export const PORTAL_LABEL: Record<Role, string> = { admin: "Admin", teacher: "Teacher", student: "Student" };
export const homeOf = (role: Role) => (role === "admin" ? "overview" : "dashboard");
export const findNav = (role: Role, slug: string) => NAV[role].find((i) => i.slug === slug);

/** Search, page number and tab kept in the address bar for every portal page. */
export type PortalSearch = { q?: string; p?: number; tab?: string };
