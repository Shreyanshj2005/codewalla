import { CheckCircle2, ClipboardCheck, GraduationCap, TrendingUp } from "lucide-react";

const BARS = [46, 62, 54, 78, 70, 88, 82];

/** Abstract product illustration built from the design tokens. Purely decorative. */
export function Showcase() {
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-md">
      <div className="rounded-2xl border border-navy-foreground/15 bg-navy-foreground/6 p-5 shadow-pop backdrop-blur-sm">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-navy-foreground/60">Campus attendance</p>
            <p className="font-display text-3xl font-bold text-navy-foreground">92%</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-success/20 px-2.5 py-1 text-xs font-medium text-navy-foreground">
            <TrendingUp className="size-3.5" /> this week
          </span>
        </div>
        <div className="mt-5 flex h-28 items-end gap-2.5">
          {BARS.map((h, i) => (
            <div key={i} className="flex-1 rounded-md bg-brand opacity-90" style={{ height: `${h}%` }} />
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[10px] text-navy-foreground/50">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span key={i} className="flex-1 text-center">{d}</span>
          ))}
        </div>
      </div>
      <div className="absolute -left-6 -bottom-8 w-52 rounded-xl border border-navy-foreground/15 bg-navy p-4 shadow-pop">
        <div className="flex items-center gap-2 text-navy-foreground">
          <ClipboardCheck className="size-4 text-primary-glow" />
          <p className="text-xs font-medium">Assignment graded</p>
        </div>
        <p className="mt-2 text-[11px] text-navy-foreground/60">Data Structures · Lab 4</p>
        <div className="mt-2 h-1.5 rounded-full bg-navy-foreground/10">
          <div className="h-full w-4/5 rounded-full bg-brand" />
        </div>
      </div>
      <div className="absolute -right-4 -top-6 flex items-center gap-2 rounded-xl border border-navy-foreground/15 bg-navy px-3.5 py-2.5 shadow-pop">
        <GraduationCap className="size-4 text-primary-glow" />
        <span className="text-xs font-medium text-navy-foreground">Results published</span>
        <CheckCircle2 className="size-4 text-success" />
      </div>
    </div>
  );
}
