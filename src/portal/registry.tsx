import type { ComponentType } from "react";
import type { Role } from "@/lib/session";
import { useMe } from "@/lib/session";
import { TabsPage } from "@/components/crud/CrudPage";
import { DashboardPage } from "./dashboard";
import { AdminTimetablePage, ClassesPage, CoursesPage, DepartmentsPage } from "./admin-academics";
import { FacultyPage, StudentsPage, UsersPage } from "./admin-people";
import { AssistantPage, CalendarPage, ExamsList, LeavePage, LibraryPage, MaterialsPage, MessagesPage, NoticesPage, PlacementsPage, ProfilePage, SettingsPage, TimetablePage } from "./shared";
import { AssignmentsPage, AttendancePage, FeesPage, MarksPage, MyClassesPage, MySubjectsPage, PerformancePage, ReportsPage } from "./academic-workflows";

function ExaminationsPage() {
  const me = useMe();
  if (me.role !== "admin") return <ExamsList title="Examinations" />;
  return <TabsPage title="Examinations & Results" tabs={[
    { key: "schedule", label: "Examinations", render: () => <ExamsList /> },
    { key: "results", label: "Results", render: () => <MarksPage embedded /> },
  ]} />;
}

const common = {
  dashboard: DashboardPage,
  profile: ProfilePage,
  attendance: AttendancePage,
  timetable: TimetablePage,
  assignments: AssignmentsPage,
  exams: ExaminationsPage,
  leave: LeavePage,
  notices: NoticesPage,
  messages: MessagesPage,
  assistant: AssistantPage,
  settings: SettingsPage,
};
export const PAGES: Record<Role, Record<string, ComponentType>> = {
  admin: {
    ...common, overview: DashboardPage, students: StudentsPage, faculty: FacultyPage,
    users: UsersPage, departments: DepartmentsPage, courses: CoursesPage, classes: ClassesPage,
    timetable: AdminTimetablePage, fees: FeesPage, library: LibraryPage, placements: PlacementsPage,
    reports: ReportsPage, marks: MarksPage,
  },
  teacher: {
    ...common, classes: MyClassesPage, subjects: MySubjectsPage, materials: MaterialsPage,
    marks: MarksPage, performance: PerformancePage, calendar: CalendarPage,
  },
  student: {
    ...common, subjects: MySubjectsPage, materials: MaterialsPage, results: MarksPage,
    fees: FeesPage, library: LibraryPage, placements: PlacementsPage, calendar: CalendarPage,
  },
};
