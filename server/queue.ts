import { normalizeEmail, steps, type Order, type Summary } from "../shared/orders.ts";
import { timing } from "./rules.ts";

function deadline(order: Summary) {
  return order.neededBy && order.neededBy < order.dueOn ? order.neededBy : order.dueOn;
}

function workLeft(order: Order) {
  const stage = order.heldFrom ?? order.stage;
  return stage === "ON_HOLD" ? 0 : steps.length - 1 - steps.indexOf(stage);
}

// Rank on the server, before search and filters. Keep the source list in reference order.
export function dashboard(orders: Order[], today: string) {
  const key = (o: Order) =>
    JSON.stringify([normalizeEmail(o.email), o.service, o.receivedOn, o.neededBy]);
  const matches = new Map<string, string[]>();
  for (const order of orders) {
    const group = matches.get(key(order)) ?? [];
    group.push(order.reference);
    matches.set(key(order), group);
  }

  const rows: Summary[] = orders.map((order) => ({
    ...order,
    ...timing(order, today),
    priority: null,
    sameAs: matches.get(key(order))!.filter((ref) => ref !== order.reference),
  }));

  const picks = rows
    .filter((row) => row.stage !== "DELIVERED")
    .sort(
      (a, b) =>
        deadline(a).localeCompare(deadline(b)) ||
        workLeft(b) - workLeft(a) ||
        a.stageSince.localeCompare(b.stageSince) ||
        a.reference.localeCompare(b.reference),
    )
    .slice(0, 10);

  picks.forEach((row, index) => {
    const date = deadline(row);
    let reason = date === row.dueOn ? "Due " : "Needed ";
    reason += new Date(date + "T00:00Z").toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    if (row.stage === "ON_HOLD") reason += row.holdReason ? " · Follow up" : " · Check hold";
    else if (row.sameAs.length) reason += " · Check match";
    else reason += " · " + workLeft(row) + (workLeft(row) === 1 ? " step left" : " steps left");
    row.priority = { rank: index + 1, reason };
  });
  return { today, orders: rows };
}
