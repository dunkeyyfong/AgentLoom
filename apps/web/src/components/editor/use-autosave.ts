import { Workflow } from "@agentloom/schema";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { keys } from "../../api/keys.js";
import { saveDraft } from "../../api/queries.js";
import { useGraphStore } from "../../stores/graph-store.js";
import { useSaveStore } from "../../stores/save-store.js";
import { toast } from "../common/toaster.js";

export const AUTOSAVE_MS = 800;

/**
 * Autosaves the draft 800 ms after the last change (§6.3), skipping unchanged documents; validates
 * with the schema first (a failure is a bug: toast `INTERNAL_ERROR`). Warns before leaving with
 * unsaved changes. Returns `flush` (save now), used by "try again" and before running.
 */
export function useAutosave(workflowId: string | undefined): { flush(): Promise<void> } {
  const { t } = useTranslation("errors");
  const qc = useQueryClient();
  const lastSaved = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const doc = useGraphStore.getState().doc;
    const status = useSaveStore.getState();
    if (!doc || !workflowId) return;
    const text = JSON.stringify(doc);
    if (text === lastSaved.current) {
      status.set("saved");
      return;
    }
    const parsed = Workflow.safeParse(doc);
    if (!parsed.success) {
      status.set("failed");
      toast("error", t("INTERNAL_ERROR.title"));
      return;
    }
    status.set("saving");
    try {
      await saveDraft(workflowId, parsed.data);
      lastSaved.current = text;
      if (useGraphStore.getState().doc === doc) status.set("saved");
      void qc.invalidateQueries({ queryKey: keys.workflowsAll() });
    } catch {
      status.set("failed");
    }
  }, [workflowId, qc, t]);

  useEffect(() => {
    lastSaved.current = undefined;
    useSaveStore.getState().set("saved");
    const unsub = useGraphStore.subscribe((s, prev) => {
      // `load()` resets the revision to 0: a freshly loaded document is not a change.
      if (s.revision === prev.revision || s.revision === 0 || !s.doc) return;
      useSaveStore.getState().set("dirty");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
    });
    // The loaded document counts as saved.
    const doc = useGraphStore.getState().doc;
    if (doc) lastSaved.current = JSON.stringify(doc);
    return () => {
      unsub();
      if (useSaveStore.getState().status === "dirty") void flush();
      clearTimeout(timer.current);
    };
  }, [flush]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (useSaveStore.getState().status !== "saved") e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  return { flush };
}
