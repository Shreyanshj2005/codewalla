import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";

import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { loadMe, MeProvider, type ActiveMe } from "@/lib/session";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) throw redirect({ to: "/auth" });
    const me = await context.queryClient.ensureQueryData({
      queryKey: ["me", user.id],
      queryFn: () => loadMe(user),
      staleTime: 60_000,
    });
    return { me };
  },
  component: SignedInLayout,
});

function SignedInLayout() {
  const { me } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  if (!me.role || !me.institution) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="surface max-w-md p-8 text-center">
          <Logo className="justify-center" />
          <ShieldAlert className="mx-auto mt-6 size-10 text-warning" />
          <h1 className="mt-4 text-xl font-semibold">Your account isn't active</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {me.email} isn't linked to an active CodingWalla account. Ask your institution's administrator to add or reactivate you.
          </p>
          <Button
            className="mt-6"
            variant="outline"
            onClick={async () => {
              await queryClient.cancelQueries();
              queryClient.clear();
              await supabase.auth.signOut();
              void navigate({ to: "/auth", replace: true });
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
    );
  }

  return (
    <MeProvider me={me as ActiveMe}>
      <Outlet />
    </MeProvider>
  );
}
