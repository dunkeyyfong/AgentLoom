import { Outlet, useMatch } from "react-router";
import { useViewportWidth } from "../../lib/use-viewport-width.js";
import { SideNav } from "./side-nav.js";

/** Side nav + page. In the editor the nav hides below 1440 px wide (§4). */
export function AppShell() {
  const inEditor = useMatch("/workflows/:id") !== null;
  const width = useViewportWidth();
  return (
    <div className="flex h-full">
      {(!inEditor || width >= 1440) && <SideNav />}
      <main className="flex min-w-0 flex-1 flex-col">
        <Outlet />
      </main>
    </div>
  );
}
