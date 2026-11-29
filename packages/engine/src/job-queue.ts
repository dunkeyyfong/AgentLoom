/** A job handed to one worker until `leaseUntil` (execution-engine §11). */
export interface LeasedJob {
  id: string;
  runId: string;
  /** How many times the job was leased, this time included. */
  attempts: number;
}

/**
 * Run queue (ADR-0003: SQLite by default, BullMQ adapter later). A lease that expires without
 * `complete`/`fail` (the worker died) makes the job leasable again, so the run resumes.
 */
export interface JobQueue {
  enqueue(runId: string, opts?: { runAfter?: number }): Promise<string>;
  /** Oldest due job, or undefined when nothing is due. */
  lease(workerId: string, leaseMs: number): Promise<LeasedJob | undefined>;
  /** Renews a lease this worker holds; false when it lost the lease. */
  extend(jobId: string, workerId: string, leaseMs: number): Promise<boolean>;
  complete(jobId: string): Promise<void>;
  /** Gives the job up; with `retryAt` it is queued again for that time. */
  fail(jobId: string, opts?: { retryAt?: number }): Promise<void>;
  /** Cancels the run's jobs that are not done yet. */
  cancelRun(runId: string): Promise<void>;
}
