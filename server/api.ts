import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import type { Store } from "./database.ts";
import { dashboard } from "./queue.ts";
import { TODAY, Problem, customerView } from "./rules.ts";
import { normalizeEmail } from "../shared/orders.ts";

export function createApp(store: Store, trackerOnly = false) {
  const app = express();
  app.disable("x-powered-by");
  app.use("/api", (_, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "8kb" }));

  // No staff API is mounted on a customer-only server.
  if (!trackerOnly) {
    app.get("/api/orders", (_req, res) => {
      res.json(dashboard(store.all(), TODAY));
    });

    app.get("/api/orders/:reference/history", (req, res) => {
      if (!store.find(req.params.reference)) throw new Problem(404, "Order not found.");
      res.json(store.history(req.params.reference));
    });

    app.post("/api/orders/:reference/changes", (req, res) => {
      const order = store.change(req.params.reference, req.body);
      res.json({ reference: order.reference, version: order.version, stage: order.stage });
    });
  }

  app.post("/api/track", (req, res) => {
    const lookup = z
      .object({ reference: z.string().trim().toUpperCase().max(40), email: z.string().trim().max(254) })
      .strict()
      .safeParse(req.body);
    if (lookup.success) {
      const order = store.find(lookup.data.reference);
      if (order && normalizeEmail(lookup.data.email) === order.email) {
        res.json(customerView(order));
        return;
      }
    }
    // The same response for either mismatch; never identify which field was right.
    throw new Problem(404, "No matching order. Check the reference and email and try again.");
  });

  app.use("/api", () => {
    throw new Problem(404, "Unknown API route.");
  });
  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof Problem) res.status(error.status).json({ error: error.message });
    else if (error instanceof z.ZodError || error.status === 400 || error.status === 413) {
      res.status(400).json({ error: "Check the action, your name, version and any required reason." });
    } else {
      console.error(error);
      res.status(500).json({ error: "Unable to complete that request. Refresh and try again." });
    }
  };
  app.use(onError);
  return app;
}
