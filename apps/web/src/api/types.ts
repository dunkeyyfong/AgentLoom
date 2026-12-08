import type { Workflow } from "@agentloom/schema";

// Studio API shapes (studio-ui.md §21.1). TODO(M1-14): move these DTOs into `packages/schema`
// together with RunRecord / NodeRunRecord when the run views consume them.

export interface WorkflowSummary {
  id: string;
  name: string;
  updatedAt: number;
  lastRun?: { status: string; at: number };
}

export interface WorkflowDetail {
  id: string;
  draft: Workflow;
  versions: { version: number; note: string | null; published: boolean; createdAt: number }[];
}

export interface Page<T> {
  items: T[];
  nextCursor?: string;
}

export interface StudioSettings {
  language?: "vi" | "en" | "ja";
  theme: "system" | "light" | "dark";
  defaultMode: "simple" | "advanced";
  defaultModel?: string;
  wizardDone: boolean;
}

export interface StudioProvider {
  id: string;
  displayName: string;
  billing: import("@agentloom/schema").ProviderBilling;
  enabled: boolean;
}
