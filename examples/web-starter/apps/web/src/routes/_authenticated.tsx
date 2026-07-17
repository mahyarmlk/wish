import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Pathless layout — protects all child routes with an SSR session check
 * (Better Auth cookie via `getSession` on the root `beforeLoad`).
 */
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ context, location }) => {
    if (!context.session) {
      throw redirect({
        to: "/auth",
        search: { redirect: location.pathname } as { redirect?: string },
      });
    }
    return { user: context.session.user };
  },
  component: () => <Outlet />,
});
