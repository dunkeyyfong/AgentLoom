import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { type createBrowserRouter, type RouteObject, RouterProvider } from "react-router";
import { useSettings } from "./api/queries.js";
import { Toaster } from "./components/common/toaster.js";
import { AppShell } from "./components/shell/app-shell.js";
import { TooltipProvider } from "./components/ui/tooltip.js";
import { i18n } from "./i18n/index.js";
import { ComingSoonRoute } from "./routes/coming-soon-route.js";
import { RootRoute } from "./routes/root-route.js";
import { WorkflowsRoute } from "./routes/workflows-route.js";

export const routes: RouteObject[] = [
  { path: "/", element: <RootRoute /> },
  {
    element: <AppShell />,
    children: [
      { path: "/workflows", element: <WorkflowsRoute /> },
      {
        // Code-split: React Flow and the editor load only when a workflow opens (§20).
        path: "/workflows/:id",
        lazy: () => import("./routes/editor-route.js").then((m) => ({ Component: m.EditorRoute })),
      },
      { path: "/runs", element: <ComingSoonRoute /> },
      { path: "/templates", element: <ComingSoonRoute /> },
      { path: "/providers", element: <ComingSoonRoute /> },
      { path: "/settings", element: <ComingSoonRoute /> },
      { path: "*", element: <RootRoute /> },
    ],
  },
];

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      // Retry once, and only failures that are not an answer from the server (network, 5xx).
      queries: {
        staleTime: 0,
        retry: (count, err) => count < 1 && (err as { code?: string }).code === "INTERNAL_ERROR",
      },
    },
  });
}

/** Applies the saved language and theme (Settings, §3 / §18). */
function SettingsEffects() {
  const { data } = useSettings();
  useEffect(() => {
    if (data?.language && data.language !== i18n.language) {
      void i18n.changeLanguage(data.language);
      document.documentElement.lang = data.language;
    }
  }, [data?.language]);
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark =
        data?.theme === "dark" ||
        ((data?.theme ?? "system") === "system" && media?.matches === true);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    };
    apply();
    media?.addEventListener("change", apply);
    return () => media?.removeEventListener("change", apply);
  }, [data?.theme]);
  return null;
}

export function App({
  router,
  queryClient,
}: {
  router: ReturnType<typeof createBrowserRouter>;
  queryClient: QueryClient;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <SettingsEffects />
        <RouterProvider router={router} />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
