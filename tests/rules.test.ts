import { test } from "node:test";
import assert from "node:assert/strict";
import raw from "../orders.json" with { type: "json" };
import { addWorkingDays, timing, transition, changeSchema } from "../server/rules.ts";
import { dashboard } from "../server/queue.ts";
import { steps, type Order } from "../shared/orders.ts";

const today = "2027-01-11";
const orders = raw.map((row) => ({ ...row, version: 0 })) as Order[];
const sample = orders[2]!;
test("exclude receipt, skip weekends, count public holidays on weekdays", () => {
  assert.equal(addWorkingDays("2027-01-08", 1), today);
  assert.equal(addWorkingDays("2027-01-09", 1), today);
  assert.equal(addWorkingDays("2026-12-24", 10), "2027-01-07");
  assert.equal(addWorkingDays("2026-12-31", 1), "2027-01-01");
});
test("at risk is inclusive through two working days; delivery wins", () => {
  const status = (receivedOn: string) => timing({ ...sample, receivedOn }, today).status;
  assert.equal(status("2027-01-05"), "Late");
  assert.equal(status("2027-01-06"), "At risk");
  assert.equal(status("2027-01-08"), "At risk");
  assert.equal(status("2027-01-11"), "On track");
  assert.equal(timing(orders[4]!, today).status, "Delivered");
  assert.equal(timing(orders[8]!, today).status, "Late");
  assert.equal(timing(orders[10]!, today).status, "On track");
});
test("every active stage can pause and resume in place, never skipping a step", () => {
  let row = sample;
  const move = (action: string) =>
    transition(
      row,
      changeSchema.parse({
        action,
        version: row.version,
        actor: "Dev",
        ...(action === "hold" && { reason: "Missing scan" }),
      }),
      today,
    );
  for (const stage of steps) {
    assert.equal(row.stage, stage);
    if (stage === "DELIVERED") break;
    assert.throws(() => move("resume"));
    row = move("hold");
    assert.equal(row.heldFrom, stage);
    assert.throws(() => move("advance"));
    assert.throws(() => move("hold"));
    row = move("resume");
    assert.equal(row.stage, stage);
    assert.equal(row.holdReason, null);
    row = move("advance");
  }
  for (const action of ["advance", "hold", "resume"]) assert.throws(() => move(action));
});
test("top ten excludes deliveries, respects early need and breaks ties deterministically", () => {
  const { orders: rows } = dashboard([...orders].reverse(), today);
  const queue = rows.filter((o) => o.priority).sort((a, b) => a.priority!.rank - b.priority!.rank);
  assert.equal(queue.length, 10);
  assert.equal(queue[0]!.reference, "PT-1009");
  assert.equal(
    queue.some((o) => o.stage === "DELIVERED"),
    false,
  );
  assert.deepEqual(
    queue.slice(5, 8).map((o) => o.reference),
    ["PT-1003", "PT-1007", "PT-1008"],
  );
  assert.equal(queue[8]!.reference, "PT-1011");
  assert.deepEqual(queue[6]!.sameAs, ["PT-1008"]);
  assert.equal(dashboard([sample], today).orders[0]!.priority?.rank, 1);
});
