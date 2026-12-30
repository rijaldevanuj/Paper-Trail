import { z } from "zod";
import {
  nextStep,
  services,
  type Step,
  type Order,
  type Status,
  type Tracking,
} from "../shared/orders.ts";

export const TODAY = "2027-01-11"; // Only simulated business clock. History also records real UTC time.

export function addWorkingDays(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  for (let left = days; left > 0; ) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) left--;
  }
  return date.toISOString().slice(0, 10);
}

export function timing(order: Order, today: string) {
  const dueOn = addWorkingDays(order.receivedOn, services[order.service].days);
  let status: Status = "On track";
  if (order.stage === "DELIVERED") status = "Delivered";
  else if (dueOn < today) status = "Late";
  else if (dueOn <= addWorkingDays(today, 2)) status = "At risk";
  return { dueOn, status };
}

export class Problem extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const identity = {
  actor: z.string().trim().min(1, "Enter your name.").max(80),
  version: z.number().int().nonnegative().safe(),
};
export const changeSchema = z.discriminatedUnion("action", [
  z.object({ ...identity, action: z.literal("advance") }).strict(),
  z
    .object({
      ...identity,
      action: z.literal("hold"),
      reason: z.string().trim().min(1, "Enter a reason for the hold.").max(500),
    })
    .strict(),
  z.object({ ...identity, action: z.literal("resume") }).strict(),
]);

export function transition(order: Order, input: z.infer<typeof changeSchema>, today: string): Order {
  if (order.version !== input.version)
    throw new Problem(409, "This order changed. Review the latest stage and try again.");
  if (order.stage === "DELIVERED") throw new Problem(409, "Delivered orders are final.");

  const updated = { ...order, version: order.version + 1, stageSince: today };
  if (order.stage === "ON_HOLD") {
    if (input.action !== "resume" || !order.heldFrom || order.heldFrom === "DELIVERED")
      throw new Problem(409, "A held order must return to its previous stage.");
    return { ...updated, stage: order.heldFrom, heldFrom: null, holdReason: null };
  }
  if (input.action === "hold") {
    return { ...updated, stage: "ON_HOLD", heldFrom: order.stage, holdReason: input.reason };
  }
  if (input.action !== "advance") throw new Problem(409, "This order is not on hold.");
  const next = nextStep(order.stage);
  if (!next) throw new Problem(409, "No further stage is available.");
  return { ...updated, stage: next };
}

// Explicit allow-list. Never serialize the internal order for a customer.
export function customerView(order: Order): Tracking {
  return {
    reference: order.reference,
    service: order.service,
    stage: order.stage,
    progress: order.heldFrom ?? (order.stage as Step),
    updatedOn: order.stageSince,
  };
}
