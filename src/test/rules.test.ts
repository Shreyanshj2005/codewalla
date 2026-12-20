import { describe, expect, it } from "vitest";

import { attendancePercent, classesNeeded, isShortage } from "@/lib/attendance";
import { gradeFor } from "@/lib/grading";
import { toCsv } from "@/lib/db";

describe("attendance shortage", () => {
  it("computes the percentage from present and held classes", () => {
    expect(attendancePercent(15, 20)).toBe(75);
    expect(attendancePercent(0, 0)).toBeNull();
  });
  it("warns only below the institution's threshold", () => {
    expect(isShortage(15, 20, 75)).toBe(false);
    expect(isShortage(14, 20, 75)).toBe(true);
    expect(isShortage(0, 0, 75)).toBe(false);
  });
  it("tells how many classes are needed to recover", () => {
    expect(classesNeeded(14, 20, 75)).toBe(4); // 18/24 = 75%
    expect(classesNeeded(15, 20, 75)).toBe(0);
  });
});

describe("grades", () => {
  it("fails below 40% and grades by band", () => {
    expect(gradeFor(39, 100)).toBe("F");
    expect(gradeFor(40, 100)).toBe("E");
    expect(gradeFor(45, 50)).toBe("A+");
  });
});

describe("csv export", () => {
  it("quotes commas and neutralises formulas", () => {
    expect(toCsv(["a"], [["x,y"], ["=1+1"]])).toBe('a\n"x,y"\n\'=1+1');
  });
});
