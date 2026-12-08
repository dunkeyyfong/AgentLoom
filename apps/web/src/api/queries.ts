import type { HealthResult, ModelInfo, NodeDefinitionMeta, Workflow } from "@agentloom/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client.js";
import { keys } from "./keys.js";
import type {
  Page,
  StudioProvider,
  StudioSettings,
  WorkflowDetail,
  WorkflowSummary,
} from "./types.js";

const MINUTE = 60_000;

export function useNodeTypes() {
  return useQuery({
    queryKey: keys.nodeTypes(),
    queryFn: ({ signal }) => api<NodeDefinitionMeta[]>("/node-types", { signal }),
    staleTime: 5 * MINUTE,
  });
}

export function useWorkflows() {
  return useQuery({
    queryKey: keys.workflows({ limit: 100 }),
    queryFn: ({ signal }) => api<Page<WorkflowSummary>>("/workflows?limit=100", { signal }),
  });
}

export function useWorkflow(id: string) {
  return useQuery({
    queryKey: keys.workflow(id),
    queryFn: ({ signal }) =>
      api<WorkflowDetail>(`/workflows/${encodeURIComponent(id)}`, { signal }),
    // The editor owns the document after the first load (§21.2).
    refetchOnWindowFocus: false,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useCreateWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string } | { doc: unknown }) =>
      api<{ id: string; doc: Workflow }>("/workflows", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.workflowsAll() }),
  });
}

export function useDeleteWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<void>(`/workflows/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.workflowsAll() }),
  });
}

/** Autosave (§6.3): `PUT draft`. Not a TanStack mutation: the editor drives it with a debounce. */
export function saveDraft(id: string, doc: Workflow): Promise<{ savedAt: number }> {
  return api(`/workflows/${encodeURIComponent(id)}/draft`, { method: "PUT", body: doc });
}

export function useSettings() {
  return useQuery({
    queryKey: keys.settings(),
    queryFn: ({ signal }) => api<StudioSettings>("/settings", { signal }),
  });
}

export function useCredentials() {
  return useQuery({
    queryKey: keys.credentials(),
    queryFn: ({ signal }) => api<{ name: string }[]>("/credentials", { signal }),
  });
}

export function useProviders() {
  return useQuery({
    queryKey: keys.providers(),
    queryFn: ({ signal }) => api<StudioProvider[]>("/providers", { signal }),
  });
}

export function useModels(providerId: string) {
  const queryClient = useQueryClient();
  const queryKey = keys.models(providerId);
  const endpoint = `/providers/${encodeURIComponent(providerId)}/models`;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => api<ModelInfo[]>(endpoint, { signal }),
  });
  const refresh = useMutation({
    mutationFn: () => api<ModelInfo[]>(`${endpoint}?refresh=1`),
    onSuccess: (models) => queryClient.setQueryData(queryKey, models),
  });
  return { query, refresh };
}

export function useProviderHealth(providerId: string) {
  return useMutation({
    mutationFn: () =>
      api<HealthResult>(`/providers/${encodeURIComponent(providerId)}/health`, { method: "POST" }),
  });
}
