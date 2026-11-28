import { AgentLoomError, type ErrorCode } from "@agentloom/schema";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { errorResponseBody } from "./error-response.js";
import { SERVER_VERSION } from "./version.js";

export type AppEnv = { Variables: { requestId: string } };

export interface CreateAppOptions {
  version?: string;
}

const STATUS: Partial<Record<ErrorCode, ContentfulStatusCode>> = {
  NOT_FOUND: 404,
  API_KEY_INVALID: 401,
  API_SCOPE_DENIED: 403,
  API_RATE_LIMITED: 429,
  WORKFLOW_INVALID: 400,
};

/** The HTTP app (routes only; no listening). Tests call `app.request()` directly. */
export function createApp(opts: CreateAppOptions = {}): Hono<AppEnv> {
  const version = opts.version ?? SERVER_VERSION;
  const app = new Hono<AppEnv>();

  app.use(async (c, next) => {
    const requestId = crypto.randomUUID();
    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);
    await next();
  });

  // Docker HEALTHCHECK and uptime monitors (public-api.md §3). No auth, no secrets.
  app.get("/api/v1/health", (c) => c.json({ ok: true, version }));

  app.notFound((c) =>
    c.json(
      errorResponseBody(
        new AgentLoomError({
          code: "NOT_FOUND",
          message: `No route for ${c.req.method} ${c.req.path}`,
        }),
        c.get("requestId"),
      ),
      404,
    ),
  );

  app.onError((err, c) => {
    const status = err instanceof AgentLoomError ? (STATUS[err.code] ?? 500) : 500;
    return c.json(errorResponseBody(err, c.get("requestId")), status);
  });

  return app;
}
