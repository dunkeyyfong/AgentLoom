// @agentloom/expr — `{{ }}` template expressions (workflow-schema §4). Hand-written parser, no eval.

export {
  EXPR_ROOTS,
  type Expression,
  type ExprRoot,
  type FilterCall,
  type Literal,
  type LiteralRef,
  type PathRef,
  type Span,
  type Template,
  type TemplateSegment,
} from "./ast.js";
export { type ExprErrorCode, exprError } from "./expr-error.js";
export {
  extractJsonRefs,
  extractRefs,
  type JsonTemplateRef,
  referencedNodeIds,
  type TemplateRef,
} from "./extract-refs.js";
export { FILTER_NAMES, type FilterName, isFilterName } from "./filters.js";
export { type ParseTemplateResult, parseTemplate } from "./parse-template.js";
export { renderJson } from "./render-json.js";
export type { RenderOptions } from "./render-options.js";
export {
  type ExprScope,
  evaluateExpression,
  renderTemplate,
  toTemplate,
} from "./render-template.js";
export { stringifyValue } from "./stringify-value.js";
export { ENV_NAME_PATTERN } from "./validate-ref.js";
