import { createFileRoute, Link, notFound, redirect, type ErrorComponentProps } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { findNav, homeOf, type PortalSearch } from "@/lib/nav";
import { isRole } from "@/lib/session";
import { PAGES } from "@/portal/registry";

export const Route = createFileRoute("/_authenticated/$portal/$page")({
  validateSearch: (s: Record<string, unknown>): PortalSearch => {
    const out: PortalSearch = {};
    const q = s["q"];
    const p = Number(s["p"]);
    const tab = s["tab"];
    if (typeof q === "string" && q) out.q = q.slice(0, 80);
    if (Number.isInteger(p) && p > 1) out.p = p;
    if (typeof tab === "string" && tab) out.tab = tab.slice(0, 40);
    return out;
  },
  beforeLoad: ({ context, params }) => {
    const role = context.me.role;
    if (!role) return;
    // Each portal is only reachable by its own role; the data behind it is protected separately in the database.
    if (!isRole(params.portal)) throw notFound();
    if (params.portal !== role) throw redirect({ to: "/$portal/$page", params: { portal: role, page: homeOf(role) } });
    if (!findNav(role, params.page)) throw notFound();
  },
  head: () => ({ meta: [{ title: "CodingWalla" }, { name: "robots", content: "noindex" }] }),
  component: PortalPage,
  notFoundComponent: () => (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
      <h1 className="text-2xl font-bold">We couldn't find that page</h1>
      <Button asChild>
        <Link to="/dashboard">Back to your dashboard</Link>
      </Button>
    </div>
  ),
  errorComponent: PageError,
});

function PageError({ error, reset }: ErrorComponentProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4 text-center">
      <h1 className="text-xl font-semibold">This page didn't load</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}

function PortalPage() {
  const { portal, page } = Route.useParams();
  const { me } = Route.useRouteContext();
  if (!me.role) return null;
  const Page = PAGES[me.role][page];
  return (
    <AppShell page={page} key={portal}>
      {Page ? <Page key={page} /> : null}
    </AppShell>
  );
}
