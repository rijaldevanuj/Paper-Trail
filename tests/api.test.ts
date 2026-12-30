import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Dashboard, Summary } from "../shared/orders.ts";
import { createApp } from "../server/api.ts";
import { openDatabase } from "../server/database.ts";

async function setup(t: import("node:test").TestContext, trackerOnly = false) {
  const store = openDatabase(":memory:");
  const server = createApp(store, trackerOnly).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    store.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const call = (path: string, body?: unknown) =>
    fetch(
      "http://127.0.0.1:" + address.port + "/api/" + path,
      body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
    );
  return { call, store };
}

test("the full sample has 11 open, 4 late, 4 at risk and 2 holds", async (t) => {
  const { call } = await setup(t);
  const { orders, today } = (await (await call("orders")).json()) as Dashboard;
  assert.equal(today, "2027-01-11");
  assert.equal(orders.length, 12);
  assert.equal(orders.filter((o: Summary) => o.stage !== "DELIVERED").length, 11);
  assert.equal(orders.filter((o: Summary) => o.status === "At risk").length, 4);
  assert.equal(orders.filter((o: Summary) => o.status === "Late").length, 4);
  assert.equal(orders.filter((o: Summary) => o.stage === "ON_HOLD").length, 2);
});

test("customer lookup normalizes both fields, restricts the response and hides mismatches", async (t) => {
  const { call } = await setup(t);
  const res = await call("track", { reference: " pt-1003 ", email: " MEI.tanaka@example.COM " });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal((await res.json()).reference, "PT-1003");
  const held = await call("track", { reference: "PT-1004", email: "lucas.pereira@example.com" });
  assert.deepEqual(await held.json(), {
    reference: "PT-1004",
    service: "POLICE_CERT",
    stage: "ON_HOLD",
    progress: "RECEIVED",
    updatedOn: "2027-01-06",
  });
  const wrong = await call("track", { reference: "PT-1003", email: "other@example.com" });
  const unknown = await call("track", { reference: "PT-9999", email: "mei.tanaka@example.com" });
  assert.equal(wrong.status, 404);
  assert.equal(unknown.status, 404);
  assert.equal(await wrong.text(), await unknown.text());
});

test("the API rejects forged targets, blank names and reasons, stale updates and invalid transitions", async (t) => {
  const { call, store } = await setup(t);
  const path = "orders/PT-1003/changes";
  const input = { actor: " Dev ", version: 0, action: "advance" };
  for (const extra of [
    { stage: "DELIVERED" },
    { action: "skip" },
    { actor: " " },
    { action: "hold", reason: " " },
    { action: "hold" },
    { version: "0" },
    { heldFrom: "ISSUED" },
    { version: -1 },
  ]) {
    assert.equal((await call(path, { ...input, ...extra })).status, 400);
  }
  assert.equal((await call("orders/PT-1005/changes", input)).status, 409);
  assert.equal((await call("orders/PT-1009/changes", input)).status, 409);
  assert.equal((await call("orders/PT-0000/changes", input)).status, 404);
  assert.equal((await call(path, { ...input, action: "resume" })).status, 409);
  assert.equal(store.history("PT-1003").length, 0);
  const attempts = await Promise.all([call(path, input), call(path, input)]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
  const [event] = await (await call("orders/PT-1003/history")).json();
  assert.equal(event.actor, "Dev");
  assert.equal(event.fromStage, "RECEIVED");
  assert.equal(event.toStage, "DOCS_CHECKED");
  assert.equal(event.businessDate, "2027-01-11");
  assert.ok(Number.isFinite(Date.parse(event.changedAt)));
  assert.equal(store.history("PT-1003").length, 1);
});

test("seed is idempotent, hold survives restart, failed audit insert rolls back the stage", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "papertrail-"));
  const file = join(dir, "test.sqlite");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const first = openDatabase(file);
  first.change("PT-1002", { version: 0, action: "hold", actor: "Dee", reason: "Confirm ID" });
  first.close();
  const db = openDatabase(file);
  t.after(() => db.close());
  assert.equal(db.all().length, 12);
  assert.equal(db.find("PT-1002")!.stage, "ON_HOLD");
  const unhold = (ref: string, version: number) =>
    db.change(ref, { version, action: "resume", actor: "Ali" });
  assert.equal(unhold("PT-1002", 1).stage, "DOCS_CHECKED");
  assert.equal(db.history("PT-1002")[1]!.reason, "Confirm ID");
  assert.equal(unhold("PT-1009", 0).stage, "DOCS_CHECKED");
  const fault = new DatabaseSync(file);
  fault.exec(
    "CREATE TRIGGER fail BEFORE INSERT ON history BEGIN SELECT RAISE(ABORT,'audit failed'); END;",
  );
  fault.close();
  assert.throws(() => unhold("PT-1004", 0), /audit failed/);
  assert.equal(db.find("PT-1004")!.stage, "ON_HOLD");
  assert.equal(db.history("PT-1004").length, 0);
});

test("customer-only mode cannot list, audit or change orders, even on a direct call", async (t) => {
  const { call, store } = await setup(t, true);
  const ref = "PT-1003";
  const row = store.find(ref)!;
  assert.equal((await call("track", { reference: ref, email: row.email })).status, 200);
  assert.equal((await call("orders")).status, 404);
  assert.equal((await call("orders/" + ref + "/history")).status, 404);
  assert.equal(
    (
      await call("orders/" + ref + "/changes", {
        actor: "Tester",
        version: row.version,
        action: "advance",
      })
    ).status,
    404,
  );
  assert.equal(store.find(ref)!.version, row.version);
  assert.equal(store.history(ref).length, 0);
});

test("advance, hold and resume through HTTP produce an ordered audit without leaking the blocker", async (t) => {
  const { call, store } = await setup(t);
  const ref = "PT-1003";
  const path = "orders/" + ref + "/changes";
  const actor = "Demo";
  const reason = "Confirm identity";
  const hold = { action: "hold", actor, reason, version: 0 };
  assert.equal((await call(path, hold)).status, 200);
  assert.equal((await call(path, { ...hold, version: 1 })).status, 409);
  const customer = await (await call("track", { reference: ref, email: store.find(ref)!.email })).json();
  assert.equal(customer.stage, "ON_HOLD");
  assert.equal(JSON.stringify(customer).includes(reason), false);
  assert.equal((await call(path, { action: "resume", actor, version: 1 })).status, 200);
  assert.equal((await call(path, { action: "advance", actor, version: 2 })).status, 200);
  const history = store.history(ref);
  assert.deepEqual(
    history.map((x) => x.toStage),
    ["DOCS_CHECKED", "RECEIVED", "ON_HOLD"],
  );
  assert.deepEqual(
    history.map((x) => x.reason),
    [null, reason, reason],
  );
  assert.ok(history.every((x) => x.actor === actor));
});
