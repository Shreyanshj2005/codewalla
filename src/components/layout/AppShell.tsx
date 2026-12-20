import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, LogOut, Moon, Search, Settings, Sun, UserCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Logo, LogoMark } from "@/components/brand/Logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { supabase } from "@/integrations/supabase/client";
import { db, fmtDateTime, initials, type Row } from "@/lib/db";
import { findNav, homeOf, NAV, PORTAL_LABEL } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { getTheme, setTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  };
}

function PortalSidebar({ page }: { page: string }) {
  const me = useMe();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const items = NAV[me.role].filter((i) => !i.hidden);
  const groups = [...new Set(items.map((i) => i.group))];
  const collapsed = state === "collapsed" && !isMobile;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-16 justify-center px-3">
        <Link to="/$portal/$page" params={{ portal: me.role, page: homeOf(me.role) }} aria-label="CodingWalla home">
          {collapsed ? <LogoMark className="size-8" /> : <Logo tone="inverse" />}
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group}>
            <SidebarGroupLabel>{group}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {items.filter((i) => i.group === group).map((item) => (
                  <SidebarMenuItem key={item.slug}>
                    <SidebarMenuButton asChild isActive={item.slug === page} tooltip={item.label}>
                      <Link to="/$portal/$page" params={{ portal: me.role, page: item.slug }} onClick={() => setOpenMobile(false)}>
                        <item.icon />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      {!collapsed && (
        <SidebarFooter className="border-t border-sidebar-border p-3">
          <p className="truncate text-xs font-medium text-sidebar-foreground">{me.institution.name}</p>
          <p className="truncate text-[11px] text-sidebar-foreground/60">Academic year {me.institution.academic_year}</p>
        </SidebarFooter>
      )}
      <SidebarRail />
    </Sidebar>
  );
}

function GlobalSearch() {
  const me = useMe();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim().replace(/[%,()]/g, "")), 250);
    return () => clearTimeout(t);
  }, [text]);

  const people = useQuery({
    queryKey: ["global-search", term],
    enabled: open && me.role === "admin" && term.length >= 2,
    queryFn: async () => {
      const [s, t] = await Promise.all([
        db.from("v_students").select("id, full_name, enrollment_no").or(`full_name.ilike.%${term}%,enrollment_no.ilike.%${term}%`).limit(5),
        db.from("v_teachers").select("id, full_name, employee_no").or(`full_name.ilike.%${term}%,employee_no.ilike.%${term}%`).limit(5),
      ]);
      return { students: (s.data ?? []) as Row[], teachers: (t.data ?? []) as Row[] };
    },
  });

  const go = (page: string, q?: string) => {
    setOpen(false);
    setText("");
    void navigate({ to: "/$portal/$page", params: { portal: me.role, page }, search: q ? { q } : {} });
  };

  return (
    <>
      <Button variant="outline" className="h-9 w-full max-w-xs justify-start gap-2 px-3 text-muted-foreground" onClick={() => setOpen(true)}>
        <Search />
        <span className="truncate">Search…</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 text-[10px] font-medium sm:inline">Ctrl K</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder={me.role === "admin" ? "Search pages, students or faculty…" : "Search pages…"} value={text} onValueChange={setText} />
        <CommandList>
          <CommandEmpty>Nothing matches that.</CommandEmpty>
          {(people.data?.students.length ?? 0) > 0 && (
            <CommandGroup heading="Students">
              {people.data?.students.map((s) => (
                <CommandItem key={s.id} value={`student ${s.full_name} ${s.enrollment_no}`} onSelect={() => go("students", s.enrollment_no)}>
                  {s.full_name} <span className="ml-2 text-xs text-muted-foreground">{s.enrollment_no}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {(people.data?.teachers.length ?? 0) > 0 && (
            <CommandGroup heading="Faculty">
              {people.data?.teachers.map((t) => (
                <CommandItem key={t.id} value={`teacher ${t.full_name} ${t.employee_no}`} onSelect={() => go("faculty", t.employee_no)}>
                  {t.full_name} <span className="ml-2 text-xs text-muted-foreground">{t.employee_no}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandGroup heading="Pages">
            {NAV[me.role].map((item) => (
              <CommandItem key={item.slug} value={`page ${item.label}`} onSelect={() => go(item.slug)}>
                <item.icon /> {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}

function Notifications() {
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const key = ["notifications", me.userId];
  const list = useQuery({
    queryKey: key,
    refetchInterval: 30_000,
    queryFn: async () => {
      const [rows, unread] = await Promise.all([
        db.from("notifications").select("*").eq("user_id", me.userId).order("created_at", { ascending: false }).limit(20),
        db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", me.userId).is("read_at", null),
      ]);
      if (rows.error) throw rows.error;
      return { rows: rows.data as Row[], unread: unread.count ?? 0 };
    },
  });
  const unread = list.data?.unread ?? 0;

  const markAll = async () => {
    await db.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", me.userId).is("read_at", null);
    void queryClient.invalidateQueries({ queryKey: key });
  };
  const openOne = async (n: Row) => {
    setOpen(false);
    if (!n.read_at) {
      await db.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
      void queryClient.invalidateQueries({ queryKey: key });
    }
    const page = typeof n.link === "string" && findNav(me.role, n.link) ? n.link : homeOf(me.role);
    void navigate({ to: "/$portal/$page", params: { portal: me.role, page } });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell />
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          {unread > 0 && (
            <Button variant="ghost" size="xs" onClick={markAll}>
              <CheckCheck /> Mark all read
            </Button>
          )}
        </div>
        <ScrollArea className="max-h-96">
          {(list.data?.rows.length ?? 0) === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">You're all caught up.</p>
          ) : (
            <ul className="divide-y">
              {list.data?.rows.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => openOne(n)} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-accent/60">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-primary")} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{n.title}</span>
                      {n.body && <span className="block truncate text-xs text-muted-foreground">{n.body}</span>}
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">{fmtDateTime(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

function ThemeToggle() {
  const [theme, setThemeState] = useState<Theme>("light");
  useEffect(() => setThemeState(getTheme()), []);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Switch to ${next} mode`}
      onClick={() => {
        setTheme(next);
        setThemeState(next);
      }}
    >
      {theme === "dark" ? <Sun /> : <Moon />}
    </Button>
  );
}

function ProfileMenu() {
  const me = useMe();
  const signOut = useSignOut();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex items-center gap-2 rounded-full p-0.5 pr-2 outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" aria-label="Account menu">
          <Avatar className="size-8">
            <AvatarFallback className="bg-brand text-xs font-semibold text-primary-foreground">{initials(me.fullName)}</AvatarFallback>
          </Avatar>
          <span className="hidden max-w-32 truncate text-sm font-medium md:block">{me.fullName}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <p className="truncate text-sm">{me.fullName}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">{me.email}</p>
          <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-primary">{PORTAL_LABEL[me.role]}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/$portal/$page" params={{ portal: me.role, page: "profile" }}>
            <UserCircle /> My profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/$portal/$page" params={{ portal: me.role, page: "settings" }}>
            <Settings /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ page, children }: { page: string; children: ReactNode }) {
  const me = useMe();
  const item = findNav(me.role, page);

  useEffect(() => {
    document.title = `${item?.label ?? "Portal"} — CodingWalla`;
  }, [item?.label]);

  return (
    <SidebarProvider>
      <PortalSidebar page={page} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur-md sm:px-5">
          <SidebarTrigger />
          <Breadcrumb className="hidden md:block">
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link to="/$portal/$page" params={{ portal: me.role, page: homeOf(me.role) }}>{PORTAL_LABEL[me.role]} portal</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{item?.label}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1.5">
            <GlobalSearch />
            <ThemeToggle />
            <Notifications />
            <ProfileMenu />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl animate-rise p-4 sm:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
