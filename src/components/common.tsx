import { AlertTriangle, Inbox, type LucideIcon, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions }: { title: string; description?: string | undefined; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-bold">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES = {
  primary: "bg-accent text-accent-foreground",
  success: "bg-success/12 text-success",
  warning: "bg-warning/15 text-warning-foreground dark:text-warning",
  danger: "bg-destructive/10 text-destructive",
} as const;
export type Tone = keyof typeof TONES;

export function StatCard({ label, value, hint, icon: Icon, tone = "primary", loading }: {
  label: string; value: ReactNode; hint?: ReactNode; icon: LucideIcon; tone?: Tone; loading?: boolean;
}) {
  return (
    <div className="surface flex items-start justify-between gap-3 p-5 transition-shadow hover:shadow-pop/20">
      <div className="min-w-0">
        <p className="truncate text-sm text-muted-foreground">{label}</p>
        {loading ? <Skeleton className="mt-2 h-8 w-20" /> : <p className="mt-1 font-display text-2xl font-bold tabular-nums">{value}</p>}
        {hint && !loading && <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>}
      </div>
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", TONES[tone])}>
        <Icon className="size-5" />
      </span>
    </div>
  );
}

export function Panel({ title, description, action, children, className }: {
  title?: string | undefined; description?: string | undefined; action?: ReactNode; children: ReactNode; className?: string | undefined;
}) {
  return (
    <section className={cn("surface p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="truncate text-base font-semibold">{title}</h2>}
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ title, text, icon: Icon = Inbox, action }: { title: string; text?: string | undefined; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </span>
      <p className="mt-3 text-sm font-medium">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center px-4 py-10 text-center">
      <AlertTriangle className="size-8 text-destructive" />
      <p className="mt-3 text-sm font-medium">We couldn't load this</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{message ?? "Please try again."}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
      )}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

const STATUS_TONE: Record<string, string> = {
  active: "bg-success/12 text-success", approved: "bg-success/12 text-success", paid: "bg-success/12 text-success",
  present: "bg-success/12 text-success", published: "bg-success/12 text-success", graded: "bg-success/12 text-success",
  returned: "bg-success/12 text-success", submitted: "bg-accent text-accent-foreground",
  pending: "bg-warning/15 text-warning-foreground dark:text-warning", leave: "bg-warning/15 text-warning-foreground dark:text-warning",
  draft: "bg-muted text-muted-foreground", inactive: "bg-muted text-muted-foreground", graduated: "bg-muted text-muted-foreground",
  rejected: "bg-destructive/10 text-destructive", absent: "bg-destructive/10 text-destructive", failed: "bg-destructive/10 text-destructive",
  overdue: "bg-destructive/10 text-destructive",
};

export function StatusBadge({ status, label }: { status: string | null | undefined; label?: string }) {
  const s = (status ?? "").toLowerCase();
  return (
    <Badge variant="outline" className={cn("border-transparent font-medium capitalize", STATUS_TONE[s] ?? "bg-muted text-muted-foreground")}>
      {label ?? (s.replace(/_/g, " ") || "—")}
    </Badge>
  );
}

export function PercentBar({ value, threshold }: { value: number | null; threshold?: number }) {
  if (value === null) return <span className="text-sm text-muted-foreground">No classes yet</span>;
  const low = threshold !== undefined && value < threshold;
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", low ? "bg-destructive" : "bg-brand")} style={{ width: `${Math.min(100, value)}%` }} />
      </div>
      <span className={cn("text-sm font-medium tabular-nums", low && "text-destructive")}>{value}%</span>
    </div>
  );
}
