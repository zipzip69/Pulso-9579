import { auth } from "./auth";
import { actions } from "./routes/actions";
import { assistant } from "./routes/assistant";
import { connections } from "./routes/connections";
import { googleFinish } from "./services/connectors";
import { startWorker } from "./services/worker";
import type { RouterClient } from "@orpc/server";
import { createApp } from "./__core/app";
import { ping } from "./routes/ping";

// API features are oRPC procedures, one file per feature in ./routes/,
// composed into this router — typed end-to-end via the clients
// (web: src/web/lib/api.ts, mobile: lib/api.ts).
// Keep each routes/ file under 500 lines (`bun run lint` enforces this);
// split into more feature files as they grow.
// Patterns and examples: skills/app/references/api.md
export const router = {
  ping,
  actions,
  assistant,
  connections,
};

export type AppRouter = typeof router;
/** Typed client for the router — used by the web and mobile api clients. */
export type AppRouterClient = RouterClient<AppRouter>;

const app = createApp(router);
// Rare plain-HTTP endpoints (webhooks, streaming, the Better Auth handler)
// register here with full paths, e.g. app.post("/api/webhooks/example", ...)

app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));
app.get("/api/oauth/google/callback", async (c) => {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "no-referrer");
  try {
    await googleFinish(c.req.query("state") ?? "", c.req.query("code") ?? "");
    return c.text("Conexão concluída. Volte ao Pulso e atualize as conexões.", 200);
  } catch {
    return c.text("Não foi possível autorizar. Volte ao Pulso e tente novamente.", 400);
  }
});
startWorker();
export default app;
