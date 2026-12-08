import { Navigate } from "react-router";
import { LAST_WORKFLOW_KEY } from "../lib/last-workflow.js";

/** `/` → the last opened workflow, else the list (§4). The first-run wizard joins in M1-15. */
export function RootRoute() {
  const last = localStorage.getItem(LAST_WORKFLOW_KEY);
  return <Navigate to={last ? `/workflows/${last}` : "/workflows"} replace />;
}
