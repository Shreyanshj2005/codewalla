export const PASS_PERCENT = 40;

/** Letter grade from marks; the scale is the app's default and can be changed here in one place. */
export function gradeFor(marks: number, maxMarks: number): string {
  if (maxMarks <= 0) return "—";
  const pct = (marks / maxMarks) * 100;
  if (pct >= 90) return "A+";
  if (pct >= 80) return "A";
  if (pct >= 70) return "B";
  if (pct >= 60) return "C";
  if (pct >= 50) return "D";
  if (pct >= PASS_PERCENT) return "E";
  return "F";
}
