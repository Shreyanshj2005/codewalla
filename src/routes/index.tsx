import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BarChart3, Bell, Bot, ClipboardCheck, GraduationCap, ShieldCheck, UsersRound } from "lucide-react";

import { Logo } from "@/components/brand/Logo";
import { Showcase } from "@/components/brand/Showcase";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CodingWalla — One Campus. One Platform." },
      { name: "description", content: "A smart institution management system connecting students, teachers and administrators: attendance, assignments, exams, fees and notices." },
      { property: "og:title", content: "CodingWalla — One Campus. One Platform." },
      { property: "og:description", content: "A smart institution management system connecting students, teachers and administrators." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const PORTALS = [
  { icon: GraduationCap, title: "Students", tag: "Learn & grow", text: "Attendance, timetable, assignments, results and fees — everything that's yours, on one dashboard." },
  { icon: UsersRound, title: "Teachers", tag: "Teach & manage", text: "Mark attendance, set and grade assignments, enter marks and share notes with your classes." },
  { icon: ShieldCheck, title: "Admins", tag: "Control & monitor", text: "Run departments, classes, fees, exams and leave, and see how the whole institution is doing." },
];

const FEATURES = [
  { icon: ClipboardCheck, title: "Attendance that updates itself", text: "A teacher saves the register; the student's percentage and shortage alerts follow at once." },
  { icon: Bell, title: "Notifications that matter", text: "New assignments, grades, exam dates, fee dues, leave decisions and notices reach the right people." },
  { icon: BarChart3, title: "Reports you can export", text: "Attendance trends, fee collection and results by department, with CSV and PDF export." },
  { icon: Bot, title: "AI Campus Assistant", text: "Ask about your attendance, deadlines or dues. It only answers from what you are allowed to see." },
];

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="absolute inset-x-0 top-0 z-10">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between px-5">
          <Logo tone="inverse" />
          <Button asChild variant="secondary" size="sm">
            <Link to="/auth">Sign in</Link>
          </Button>
        </div>
      </header>

      <section className="relative overflow-hidden bg-navy">
        <div className="grid-dots absolute inset-0 opacity-60" />
        <div className="absolute -right-40 top-10 size-[32rem] rounded-full bg-brand opacity-20 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl gap-14 px-5 pb-24 pt-32 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:pb-32 lg:pt-40">
          <div className="animate-rise">
            <span className="inline-flex rounded-full border border-navy-foreground/15 px-3 py-1 text-xs font-medium text-navy-foreground/80">
              Smart Institution Management System
            </span>
            <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.08] text-navy-foreground sm:text-5xl lg:text-6xl">
              One Campus.
              <br />
              One Platform.
              <br />
              <span className="bg-linear-to-r from-primary-glow to-navy-foreground bg-clip-text text-transparent">Infinite Possibilities.</span>
            </h1>
            <p className="mt-5 max-w-lg text-base text-navy-foreground/70">
              CodingWalla connects students, teachers and administrators on one shared system, so what one person records is what everyone else sees.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="bg-brand text-primary-foreground shadow-pop hover:opacity-95">
                <Link to="/auth">
                  Sign in to your portal <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
          </div>
          <div className="hidden px-6 lg:block">
            <Showcase />
          </div>
        </div>
      </section>

      <section className="mx-auto -mt-12 grid max-w-6xl gap-4 px-5 md:grid-cols-3">
        {PORTALS.map((p) => (
          <article key={p.title} className="surface relative p-6">
            <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-accent-foreground">
              <p.icon className="size-5" />
            </span>
            <h2 className="mt-4 text-lg font-bold">{p.title}</h2>
            <p className="text-xs font-medium uppercase tracking-wide text-primary">{p.tag}</p>
            <p className="mt-2 text-sm text-muted-foreground">{p.text}</p>
          </article>
        ))}
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="max-w-xl text-3xl font-bold">Built around the work a campus does every day</h2>
        <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
              <span className="flex size-10 items-center justify-center rounded-lg bg-brand text-primary-foreground">
                <f.icon className="size-5" />
              </span>
              <div>
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6">
          <Logo />
          <p className="text-sm text-muted-foreground">One Campus. One Platform. Infinite Possibilities.</p>
        </div>
      </footer>
    </div>
  );
}
