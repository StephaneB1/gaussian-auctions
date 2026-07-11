import express, { type ErrorRequestHandler, type Express } from "express";
import cookieParser from "cookie-parser";
import { attachUser } from "./auth/middleware.js";
import { config } from "./config.js";
import { repo } from "./db/index.js";
import { log } from "./log.js";
import { createLotsRouter } from "./lots.js";
import { rolloverMiddleware } from "./middleware/rollover.js";
import { devRouter } from "./routes/dev.js";
import { apiRouter, internalRouter } from "./routes/index.js";
import { mountSitemap } from "./sitemap.js";
import { mountStatic } from "./static.js";

export function createApp(): Express {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json({ limit: "32kb" }));
  app.use(cookieParser());
  app.use(attachUser);

  // Health check — must NOT trigger rollover (App Runner pings it constantly).
  app.get("/healthz", (_req, res) => {
    res.json({ ok: true, brand: config.brandName });
  });

  // Lot images, gated: only lots already auctioned (active or finished) are
  // served — queued lots 404 until their day. S3-backed in production.
  app.use("/lots", createLotsRouter(repo));

  // Backup rollover trigger (secret-guarded, from the GH cron).
  app.use("/internal", internalRouter);

  // Dev-only simulation endpoints (never mounted in production).
  if (!config.isProd) {
    app.use("/internal/dev", devRouter);
    log.info("dev simulation routes enabled at /internal/dev");
  }

  // Lazy rollover runs before every API request so reads see the fresh auction.
  app.use("/api", rolloverMiddleware, apiRouter);

  // Crawler files — must be registered before the SPA catch-all in mountStatic.
  mountSitemap(app);

  // Static SPA + OG injection.
  mountStatic(app);

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    log.error("unhandled error", err);
    if (res.headersSent) return;
    res.status(500).json({ error: "internal server error" });
  };
  app.use(errorHandler);

  return app;
}
