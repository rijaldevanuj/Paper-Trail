import { mkdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import express from "express";
import { createApp } from "./api.ts";
import { openDatabase } from "./database.ts";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: process.env.PORT ?? "5173" },
    host: { type: "string", default: "127.0.0.1" },
    strictPort: { type: "boolean" },
    tracker: { type: "boolean" },
  },
});
mkdirSync("data", { recursive: true });
const store = openDatabase(process.env.PAPERTRAIL_DB ?? "data/papertrail.sqlite");
const app = createApp(store, values.tracker);

// Only serve built assets. Never make the seed, SQLite file or server source public.
const html = readFileSync("dist/index.html", "utf8");
const page = values.tracker ? html.replace("<body>", '<body data-tracker-only="true">') : html;
if (values.tracker) app.get(["/", "/index.html"], (_req, res) => res.redirect("/track"));
app.get("/track", (_req, res) => res.type("html").send(page));
app.use(express.static("dist"));
app.listen(Number(values.port), values.host, () => {
  console.log(`PaperTrail is running on http://${values.host}:${values.port}`);
});
