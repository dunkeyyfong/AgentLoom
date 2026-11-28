import type { CompileError } from "../compile-error.js";

/** Collects every compile error (execution-engine §1: all errors, not fail-fast). */
export class CompileState {
  readonly errors: CompileError[] = [];

  error(err: CompileError): void {
    this.errors.push(err);
  }
}
