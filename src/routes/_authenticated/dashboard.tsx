import { createFileRoute, redirect } from "@tanstack/react-router";

import { homeOf } from "@/lib/nav";

export const Route = createFileRoute("/_authenticated/dashboard")({
  beforeLoad: ({ context }) => {
    const role = context.me.role;
    if (role) throw redirect({ to: "/$portal/$page", params: { portal: role, page: homeOf(role) } });
  },
  head: () => ({ meta: [{ title: "Dashboard — CodingWalla" }, { name: "robots", content: "noindex" }] }),
  component: () => null,
});
