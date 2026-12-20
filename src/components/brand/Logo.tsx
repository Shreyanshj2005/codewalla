import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9 shrink-0", className)} aria-hidden="true">
      <defs>
        <linearGradient id="cw-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--brand-from)" />
          <stop offset="1" stopColor="var(--brand-to)" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#cw-mark)" />
      <path d="M25 21 13 32l12 11" fill="none" stroke="#fff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M39 21l12 11-12 11" fill="none" stroke="#fff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" opacity=".75" />
      <circle cx="32" cy="32" r="3.6" fill="#fff" />
    </svg>
  );
}

export function Logo({ className, tone = "default" }: { className?: string; tone?: "default" | "inverse" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className={cn("font-display text-lg font-bold tracking-tight", tone === "inverse" ? "text-sidebar-foreground" : "text-foreground")}>
        Coding<span className={tone === "inverse" ? "text-sidebar-primary" : "text-primary"}>Walla</span>
      </span>
    </span>
  );
}
