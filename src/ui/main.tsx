import { LinkProvider } from "@astryxdesign/core/Link";
import { VStack } from "@astryxdesign/core/Stack";
import {
  ArchiveBoxIcon,
  BookmarkIcon,
  Cog6ToothIcon,
  InboxIcon,
} from "@heroicons/react/24/outline";
import { accessSession } from "@sphr2k/app-kit/access";
import { MutationErrors, PageError, QueryProvider } from "@sphr2k/app-kit/query";
import { AppProvider, AppShell } from "@sphr2k/app-kit/react";
import "@sphr2k/app-kit/styles.css";
import { useQuery } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import "./app.css";
import { BookmarksPage, parseSearch } from "./pages/bookmarks.js";
import { SettingsPage } from "./pages/settings.js";

const navigation = [
  { href: "/", label: "Bookmarks", icon: <BookmarkIcon width={18} aria-hidden="true" /> },
  { href: "/inbox", label: "Inbox", icon: <InboxIcon width={18} aria-hidden="true" /> },
  { href: "/archive", label: "Archive", icon: <ArchiveBoxIcon width={18} aria-hidden="true" /> },
  { href: "/settings", label: "Settings", icon: <Cog6ToothIcon width={18} aria-hidden="true" /> },
];

function ExactLink(props: ComponentProps<typeof Link>) {
  return <Link activeOptions={{ exact: true }} {...props} />;
}

function Frame() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const user = useQuery({ queryKey: ["identity"], queryFn: accessSession.user, retry: false });
  return (
    <LinkProvider component={ExactLink}>
      <AppShell
        name="flareding"
        homeHref="/"
        current={path}
        navigation={navigation}
        account={{
          name: user.data || "Account",
          onSignOut: accessSession.signOut,
        }}
      >
        <VStack gap={5}>
          <MutationErrors />
          <Outlet />
        </VStack>
      </AppShell>
    </LinkProvider>
  );
}

const root = createRootRoute({
  component: Frame,
  notFoundComponent: () => <Link to="/">Return to your bookmarks</Link>,
});
const list = { getParentRoute: () => root, validateSearch: parseSearch };
const router = createRouter({
  scrollRestoration: true,
  routeTree: root.addChildren([
    createRoute({
      ...list,
      path: "/",
      component: () => <BookmarksPage view="all" title="Bookmarks" />,
    }),
    createRoute({
      ...list,
      path: "/inbox",
      component: () => <BookmarksPage view="unread" title="Inbox" />,
    }),
    createRoute({
      ...list,
      path: "/archive",
      component: () => <BookmarksPage view="archived" title="Archive" />,
    }),
    createRoute({ getParentRoute: () => root, path: "/settings", component: SettingsPage }),
  ]),
  defaultErrorComponent: PageError,
});

createRoot(document.getElementById("root")!).render(
  <AppProvider storageKey="flareding-theme">
    <QueryProvider>
      <RouterProvider router={router} />
    </QueryProvider>
  </AppProvider>,
);
