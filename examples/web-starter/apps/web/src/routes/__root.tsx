import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { getSession } from "~/lib/auth.functions";
import { apiUrl } from "~/lib/flarebase";
import { authClient } from "~/lib/auth-client";
import appCss from "~/styles/app.css?url";

const NAV = [
  { group: "Start", items: [{ to: "/", label: "Overview" }, { to: "/auth", label: "Auth" }] },
  {
    group: "Client APIs",
    items: [
      { to: "/actions", label: "Actions" },
      { to: "/database", label: "Auto-CRUD" },
      { to: "/storage", label: "Storage" },
      { to: "/realtime", label: "Realtime" },
    ],
  },
  {
    group: "Platform",
    items: [
      { to: "/ai", label: "Workers AI" },
      { to: "/jobs", label: "Jobs & Cron" },
    ],
  },
] as const;

export const Route = createRootRoute({
  beforeLoad: async () => {
    const session = await getSession();
    return { session };
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Flarebase Playground" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <Shell />
    </RootDocument>
  );
}

function Shell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { session } = Route.useRouteContext();
  const user = session?.user;

  return (
    <div className="layout">
      <aside className="sidebar">
        <p className="mark">
          Flare<span>base</span>
        </p>
        <p className="sub">Developer playground</p>
        <nav className="nav">
          {NAV.map((section) => (
            <div key={section.group}>
              <div className="group">{section.group}</div>
              {section.items.map((item) => (
                <Link key={item.to} to={item.to} data-active={pathname === item.to}>
                  {item.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div style={{ marginTop: "1.5rem" }}>
          <span className="pill muted mono" title="Flarebase Worker URL">
            {apiUrl.replace(/^https?:\/\//, "")}
          </span>
          <div style={{ marginTop: "0.65rem", fontSize: "0.82rem", color: "var(--muted)" }}>
            {user ? (
              <>
                {user.email}
                <br />
                <button
                  type="button"
                  className="secondary"
                  style={{ marginTop: "0.45rem" }}
                  onClick={() => {
                    void authClient.signOut().then(() => {
                      window.location.href = "/auth";
                    });
                  }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link to="/auth" search={{}}>
                Not signed in
              </Link>
            )}
          </div>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
