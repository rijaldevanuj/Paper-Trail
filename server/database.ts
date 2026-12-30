import { DatabaseSync } from "node:sqlite";
import seed from "../orders.json" with { type: "json" };
import { normalizeEmail, type Order, type HistoryEntry } from "../shared/orders.ts";
import { Problem, transition, changeSchema, TODAY } from "./rules.ts";

export function openDatabase(path: string) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS orders (
      reference TEXT PRIMARY KEY NOT NULL, customerName TEXT NOT NULL, email TEXT NOT NULL,
      service TEXT NOT NULL CHECK(service IN ('POLICE_CERT', 'APOSTILLE', 'FINGERPRINT')),
      receivedOn TEXT NOT NULL, stage TEXT NOT NULL, stageSince TEXT NOT NULL, neededBy TEXT,
      heldFrom TEXT, holdReason TEXT, version INTEGER NOT NULL DEFAULT 0,
      CHECK (stage IN ('RECEIVED','DOCS_CHECKED','SUBMITTED','ISSUED','DELIVERED','ON_HOLD')),
      CHECK ((stage = 'ON_HOLD' AND heldFrom IS NOT NULL AND heldFrom IN
              ('RECEIVED','DOCS_CHECKED','SUBMITTED','ISSUED'))
          OR (stage <> 'ON_HOLD' AND heldFrom IS NULL AND holdReason IS NULL))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY, reference TEXT NOT NULL REFERENCES orders(reference),
      fromStage TEXT NOT NULL, toStage TEXT NOT NULL, reason TEXT, actor TEXT NOT NULL,
      businessDate TEXT NOT NULL, changedAt TEXT NOT NULL, version INTEGER NOT NULL,
      UNIQUE(reference, version)
    ) STRICT;
  `);

  function transaction<T>(run: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = run();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  const insert = db.prepare(`INSERT INTO orders
    (reference, customerName, email, service, receivedOn, stage, stageSince, neededBy, heldFrom, holdReason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(reference) DO NOTHING`);
  transaction(() => {
    for (const o of seed) {
      insert.run(
        o.reference,
        o.customerName,
        normalizeEmail(o.email),
        o.service,
        o.receivedOn,
        o.stage,
        o.stageSince,
        o.neededBy,
        o.heldFrom,
        o.holdReason,
      );
    }
  });

  function find(reference: string) {
    return db.prepare("SELECT * FROM orders WHERE reference = ?").get(reference) as Order | undefined;
  }

  function history(reference: string) {
    return db
      .prepare(
        `SELECT fromStage, toStage, reason, actor, businessDate, changedAt
      FROM history WHERE reference = ? ORDER BY version DESC`,
      )
      .all(reference) as unknown as HistoryEntry[];
  }

  function change(reference: string, body: unknown) {
    const input = changeSchema.parse(body);
    // Lock before the read. A second writer must see the version this one commits.
    return transaction(() => {
      const before = find(reference);
      if (!before) throw new Problem(404, "Order not found.");
      const after = transition(before, input, TODAY);
      db.prepare(
        `UPDATE orders SET stage=?, stageSince=?, heldFrom=?, holdReason=?, version=?
                  WHERE reference=?`,
      ).run(after.stage, TODAY, after.heldFrom, after.holdReason, after.version, reference);
      db.prepare(
        `INSERT INTO history
        (reference, fromStage, toStage, reason, actor, businessDate, changedAt, version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        reference,
        before.stage,
        after.stage,
        after.holdReason ?? before.holdReason,
        input.actor,
        TODAY,
        new Date().toISOString(),
        after.version,
      );
      return after;
    });
  }

  return {
    all: () => db.prepare("SELECT * FROM orders ORDER BY reference").all() as unknown as Order[],
    find,
    history,
    change,
    close: () => db.close(),
  };
}
export type Store = ReturnType<typeof openDatabase>;
