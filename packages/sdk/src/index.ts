// @agentloom/sdk — plugin SDK (plugin-sdk.md): defineNode and the node registry. Core nodes use it too.

export type {
  FilesFacade,
  LlmFacade,
  LlmObjectResult,
  LlmRequest,
  LlmResult,
  NodeContext,
  NodeEmit,
  NodeRunArgs,
  SecretsFacade,
} from "@agentloom/engine";
export { fileRefFor, mimeOf } from "@agentloom/engine";
export { z } from "zod";
export {
  createNodeRegistry,
  defineNode,
  type NodeCatalog,
  type NodeDefinition,
  NodeDefinitionError,
  type NodeDefinitionInput,
} from "./define-node.js";
