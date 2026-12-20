/** Attendance percentage, counting only classes where the student was not on approved leave. */
export function attendancePercent(present: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((present / total) * 100);
}

/** True when a student is below the institution's required attendance. */
export function isShortage(present: number, total: number, threshold: number): boolean {
  const pct = attendancePercent(present, total);
  return pct !== null && pct < threshold;
}

/** How many classes in a row a student must attend to get back to the required attendance. */
export function classesNeeded(present: number, total: number, threshold: number): number {
  if (threshold >= 100) return present >= total ? 0 : Number.POSITIVE_INFINITY;
  if (total <= 0 || present * 100 >= threshold * total) return 0;
  return Math.ceil((threshold * total - 100 * present) / (100 - threshold));
}
