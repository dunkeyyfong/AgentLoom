/** Where the engine reads workflow documents (server: `workflows` + `workflow_versions`). */
export interface WorkflowSource {
  /**
   * The document and its resolved version number (0 = draft), or undefined when unknown.
   * `"latest"` = newest published version.
   */
  load(
    workflowId: string,
    version: number | "latest" | "draft",
  ): Promise<{ doc: unknown; version: number } | undefined>;
}
