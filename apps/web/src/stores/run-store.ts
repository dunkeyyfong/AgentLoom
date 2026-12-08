import { create } from "zustand";

/** Run state of a step on the canvas (§3.2). `idle` = not run in this session. */
export type NodeRunState =
  | "idle"
  | "pending"
  | "running"
  | "succeeded"
  | "failed"
  | "cached"
  | "skipped"
  | "waiting";

export interface RunUiState {
  runId: string | undefined;
  states: Record<string, NodeRunState>;
  /** Error code of a failed step, for its banner (§9.6). */
  errors: Record<string, string>;
  setNodeState(nodeId: string, state: NodeRunState, errorCode?: string): void;
  reset(): void;
}

/** Live step states. Filled from run events in M1-14; cards select their own entry by id (§20). */
export const useRunStore = create<RunUiState>()((set, get) => ({
  runId: undefined,
  states: {},
  errors: {},
  setNodeState(nodeId, state, errorCode) {
    const errors = { ...get().errors };
    if (errorCode) errors[nodeId] = errorCode;
    else delete errors[nodeId];
    set({ states: { ...get().states, [nodeId]: state }, errors });
  },
  reset: () => set({ runId: undefined, states: {}, errors: {} }),
}));
