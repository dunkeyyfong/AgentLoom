import { AgentLoomError } from "@agentloom/schema";
import type { PlanStep } from "../execution-plan.js";

/** Includes the requested stop step and every step before it in plan order. */
export function cappedSteps(steps: PlanStep[], stopAfter: string | undefined): PlanStep[] {
  if (stopAfter === undefined) return steps;
  const index = steps.findIndex(({ nodeId }) => nodeId === stopAfter);
  if (index < 0) {
    throw new AgentLoomError({
      code: "NOT_FOUND",
      message: `Node '${stopAfter}' is not a step of this workflow`,
      details: { nodeId: stopAfter },
    });
  }
  return steps.slice(0, index + 1);
}
