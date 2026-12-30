// Safe for the React bundle. No sample rows or server imports belong here.
export const services = {
  POLICE_CERT: { name: "Police certificate", days: 10 },
  APOSTILLE: { name: "Apostille", days: 7 },
  FINGERPRINT: { name: "Fingerprinting", days: 3 },
} as const;

export const steps = ["RECEIVED", "DOCS_CHECKED", "SUBMITTED", "ISSUED", "DELIVERED"] as const;
export type Service = keyof typeof services;
export type Step = (typeof steps)[number];
export type Stage = Step | "ON_HOLD";
export type Status = "Late" | "At risk" | "On track" | "Delivered";
export const stageNames: Record<Stage, string> = {
  RECEIVED: "Received",
  DOCS_CHECKED: "Documents checked",
  SUBMITTED: "Submitted",
  ISSUED: "Issued",
  DELIVERED: "Delivered",
  ON_HOLD: "On hold",
};

export interface Order {
  reference: string;
  customerName: string;
  email: string;
  service: Service;
  receivedOn: string;
  stage: Stage;
  stageSince: string;
  neededBy: string | null;
  heldFrom: Step | null;
  holdReason: string | null;
  version: number;
}

export interface Summary extends Order {
  dueOn: string;
  status: Status;
  sameAs: string[];
  priority: { rank: number; reason: string } | null;
}
export interface Dashboard {
  today: string;
  orders: Summary[];
}

export interface HistoryEntry {
  fromStage: Stage;
  toStage: Stage;
  actor: string;
  reason: string | null;
  changedAt: string;
  businessDate: string;
}
export interface Tracking {
  reference: string;
  service: Service;
  stage: Stage;
  progress: Step;
  updatedOn: string;
}
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function nextStep(stage: Stage) {
  if (stage === "ON_HOLD") return undefined;
  return steps[steps.indexOf(stage) + 1];
}

export function formatDate(day: string, long = false) {
  return new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: long ? "long" : "short",
    year: "numeric",
    weekday: long ? "long" : undefined,
    timeZone: "UTC",
  });
}
