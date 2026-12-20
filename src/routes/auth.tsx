import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { GraduationCap, Loader2, MailCheck, ShieldCheck, UsersRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Logo } from "@/components/brand/Logo";
import { Showcase } from "@/components/brand/Showcase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — CodingWalla" },
      { name: "description", content: "Sign in to your CodingWalla student, teacher or admin portal." },
      { property: "og:title", content: "Sign in — CodingWalla" },
      { property: "og:description", content: "Sign in to your CodingWalla student, teacher or admin portal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type View = "signin" | "register" | "forgot" | "sent";

const ROLE_COPY = [
  { key: "student", label: "Student", icon: GraduationCap, hint: "Use the email and password your institution gave you." },
  { key: "teacher", label: "Teacher", icon: UsersRound, hint: "Use the faculty account created by your administrator." },
  { key: "admin", label: "Admin", icon: ShieldCheck, hint: "Sign in with your administrator account." },
] as const;

function AuthPage() {
  const navigate = useNavigate();
  const [view, setView] = useState<View>("signin");
  const [role, setRole] = useState<(typeof ROLE_COPY)[number]["key"]>("student");
  const [busy, setBusy] = useState(false);
  const [sentText, setSentText] = useState("");
  const [form, setForm] = useState({ email: "", password: "", name: "", institution: "" });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (view === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: form.email.trim(), password: form.password });
        if (error) {
          toast.error(/confirm/i.test(error.message) ? "Please confirm your email first, then sign in." : "Wrong email or password.");
          return;
        }
        void navigate({ to: "/dashboard", replace: true });
      } else if (view === "register") {
        if (form.password.length < 8) {
          toast.error("Choose a password with at least 8 characters.");
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: form.name.trim(), institution_name: form.institution.trim() },
          },
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        if (data.session) {
          void navigate({ to: "/dashboard", replace: true });
          return;
        }
        setSentText(`We sent a confirmation link to ${form.email.trim()}. Open it, then sign in as the administrator of ${form.institution.trim()}.`);
        setView("sent");
      } else if (view === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(form.email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        setSentText(`If ${form.email.trim()} has an account, a link to set a new password is on its way.`);
        setView("sent");
      }
    } finally {
      setBusy(false);
    }
  }

  const active = ROLE_COPY.find((r) => r.key === role) ?? ROLE_COPY[0];

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-navy p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="grid-dots absolute inset-0 opacity-60" />
        <div className="absolute -right-32 -top-32 size-96 rounded-full bg-brand opacity-25 blur-3xl" />
        <Link to="/" className="relative">
          <Logo tone="inverse" />
        </Link>
        <div className="relative py-10">
          <Showcase />
        </div>
        <div className="relative">
          <h2 className="font-display text-3xl font-bold leading-tight text-navy-foreground">
            One Campus. One Platform.
            <br />
            Infinite Possibilities.
          </h2>
          <p className="mt-3 max-w-md text-sm text-navy-foreground/65">
            Attendance, assignments, exams, fees and notices — shared by students, teachers and administrators in one place.
          </p>
        </div>
      </aside>

      <main className="flex items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-md animate-rise">
          <Link to="/" className="mb-8 inline-block lg:hidden">
            <Logo />
          </Link>

          {view === "sent" ? (
            <div className="surface p-8 text-center">
              <MailCheck className="mx-auto size-10 text-primary" />
              <h1 className="mt-4 text-2xl font-bold">Check your email</h1>
              <p className="mt-2 text-sm text-muted-foreground">{sentText}</p>
              <Button className="mt-6 w-full" variant="outline" onClick={() => setView("signin")}>
                Back to sign in
              </Button>
            </div>
          ) : (
            <div className="surface p-7 sm:p-8">
              <h1 className="text-2xl font-bold">
                {view === "signin" ? "Welcome back" : view === "register" ? "Register your institution" : "Reset your password"}
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {view === "signin"
                  ? "Sign in to your CodingWalla portal."
                  : view === "register"
                    ? "You become its first administrator and add teachers and students from your dashboard."
                    : "Enter your email and we'll send you a link to choose a new password."}
              </p>

              {view === "signin" && (
                <div className="mt-6">
                  <div role="tablist" aria-label="I am a" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
                    {ROLE_COPY.map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        role="tab"
                        aria-selected={role === r.key}
                        onClick={() => setRole(r.key)}
                        className={cn(
                          "flex items-center justify-center gap-1.5 rounded-md px-2 py-2 text-sm font-medium transition-colors",
                          role === r.key ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <r.icon className="size-4" />
                        {r.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2.5 text-xs text-muted-foreground">{active.hint}</p>
                </div>
              )}

              <form onSubmit={submit} className="mt-6 space-y-4">
                {view === "register" && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="institution">Institution name</Label>
                      <Input id="institution" required maxLength={120} value={form.institution} onChange={set("institution")} placeholder="e.g. Greenfield College of Engineering" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="name">Your full name</Label>
                      <Input id="name" required maxLength={120} value={form.name} onChange={set("name")} autoComplete="name" />
                    </div>
                  </>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" required value={form.email} onChange={set("email")} autoComplete="email" placeholder="you@institution.edu" />
                </div>
                {view !== "forgot" && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="password">Password</Label>
                      {view === "signin" && (
                        <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setView("forgot")}>
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <Input
                      id="password"
                      type="password"
                      required
                      minLength={view === "register" ? 8 : 1}
                      value={form.password}
                      onChange={set("password")}
                      autoComplete={view === "register" ? "new-password" : "current-password"}
                    />
                  </div>
                )}
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  {view === "signin" ? `Sign in as ${active.label}` : view === "register" ? "Create institution" : "Send reset link"}
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-muted-foreground">
                {view === "signin" ? (
                  <>
                    Setting up a new institution?{" "}
                    <button type="button" className="font-medium text-primary hover:underline" onClick={() => setView("register")}>
                      Register it
                    </button>
                  </>
                ) : (
                  <button type="button" className="font-medium text-primary hover:underline" onClick={() => setView("signin")}>
                    Back to sign in
                  </button>
                )}
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
