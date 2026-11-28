/** One node in a plan (execution-engine §1). `order` is 1-based within its scope and shown in Studio. */
export interface PlanStep {
  nodeId: string;
  order: number;
  /** Steps of the same scope that must finish first. */
  dependsOn: string[];
  /** Resource slots the node needs (node type + provider), see execution-engine §6. */
  resources: string[];
}

/** Result of compiling a workflow: top-level steps, plus one sub-plan per ForEach / Loop container. */
export interface ExecutionPlan {
  workflowId: string;
  version: number;
  steps: PlanStep[];
  /** Container node id → plan of its body (ADR-0010). Nested containers live in their sub-plan. */
  subgraphs: Record<string, ExecutionPlan>;
}
