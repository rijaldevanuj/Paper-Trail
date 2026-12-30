# PaperTrail

A local order tracker for an operations desk. React and TypeScript render the two views, Express validates changes, and SQLite persists orders and history. No cloud service, database install, API key or account is required.

## Run and test

Use **Node.js 24.12+ on the 24.x line** with npm. From the repository root:

```sh
npm ci
npm run check
npm run dev
```

Open **http://127.0.0.1:5173/**. The second command runs TypeScript and the automated tests. The third builds the UI, starts the API and creates `data/papertrail.sqlite` from `orders.json`. Restart it to rebuild after source edits. Repeated starts preserve edits; stop the server and move the database out of `data/` for a fresh demo. Tests use independent temporary or in-memory databases.

### Try it

- **Morning triage:** On a fresh import there are 12 references, 11 open, four late, four at risk and two on hold. The counts overlap. Click a total to filter, or combine the stage and status menus. Try **Late + On hold**: only **PT-1009** matches.
- **Update:** Open **PT-1003**. Type a staff name, then put the order on hold with a reason. Reopen to see the history. Resume, then advance. Each is a distinct change. The name is editable in the drawer or via the initials at the top right. Only the operator name is remembered locally.
- **Tracking:** Open **/track**. Try **PT-1003** and **mei.tanaka@example.com**. Try a mismatched email, then the correct one. While held, the tracker shows a pause at the saved step, not the internal reason.
- **Independent customer server:** Run `npm run tracker` for **http://127.0.0.1:5174/track**. This uses the same database but does not register the list, history or change endpoints. The default port is a staff demo with a switch between views. Keep that port private: the typed name identifies an edit but does not authenticate anyone.

## Assumptions and data decisions

- **Business calendar:** Change `TODAY` only in `server/rules.ts`. It defaults to Monday, 11 January 2027. Service targets and the five-stage sequence live in `shared/orders.ts`. Start counting the day after receipt, count Monday–Friday, ignore holidays and use UTC date arithmetic. Saturday receipt therefore starts counting on Monday.
- **Timing and stage are independent.** Only open orders can be late or at risk. A past service due date is late; today through the second following working day, inclusive, is at risk. A hold does not stop the clock. Delivery is final and removes an order from the queue. Customer need changes priority, never the service due date or timing label.
- **One order per reference.** Trim and lowercase email on intake and lookup. Never merge PT-1007 and PT-1008. A possible match means equal normalized email, service, receipt date and need-by date. Warn the operator and retain both, including separate audit trails.
- **Imported holds:** PT-1009 lacks a reason. Keep the null, flag it for follow-up, and allow resuming at the saved stage. Never invent a reason or a pre-import actor. New holds require a nonblank reason. Resuming clears the current reason but retains it in history.
- **History:** The seed is a snapshot, not a set of invented past events. Every accepted action records the actor, previous and resulting stage, any reason, simulated business day and real UTC timestamp. The order version gives a stable sequence even with a frozen date.
- **Customer privacy:** Reference and email must match the same order. A generic failure covers both mismatches. The tracking response contains only reference, service, current stage, progress and last update. It omits customer contact details, staff identities, internal notes, hold reason, queue rank and timing labels. Dates are targets, not guaranteed delivery dates.

## Which ten at 9 am? (Part 2)

“Today’s top 10” takes the first ten undelivered orders, or fewer if fewer are open. Sort by the earlier of the service due date and the customer's need-by date. On a tie, prefer more steps left, then the oldest stage start, then the reference. A held order uses its previous stage for this comparison. Staff can see each deciding date and what to check. The list recalculates after changes.

PT-1011 is due on 22 January, but the customer needs it on the 14th. It should not wait behind every order due on the 15th. Holds stay visible because a call may unblock one.

A case waiting on an outside authority may consume a slot even if nobody can move it. Before changing the ranking, I'd ask: “What counts as working an order, which holds can you unblock this morning, and which deadlines have the highest cost if missed?”

## How the code fits together

| Start here | Responsibility |
| --- | --- |
| `server/rules.ts` | Business-day calculator, Zod input checks, transitions and the customer response allow-list. |
| `server/database.ts` | Strict SQLite tables, repeatable import, transactions and audit history. |
| `server/queue.ts` | Possible matches, top ten, tie-breaks and the reason displayed beside each pick. |
| `server/api.ts` | HTTP handlers and error mapping. The browser requests an action, not a target stage. |
| `src/Operations.tsx`, `src/Dialog.tsx`, `src/Customer.tsx` | Staff list, update drawer with timeline, and customer lookup. |

**One piece to review:** `transition()` in `server/rules.ts` never trusts a target stage from the browser. It rejects stale versions and terminal orders, saves the stage on hold, and allows only a return to that stage. The database starts `BEGIN IMMEDIATE` before it reads, then saves the change and its history together. A second writer cannot use an old screen to advance twice. A test deliberately fails the audit insert and confirms that the order did not move.

### API examples

- `GET /api/orders` returns the business date and staff dashboard. `GET /api/orders/PT-1003/history` lists newest changes first.
- `POST /api/orders/PT-1003/changes` accepts JSON such as `{"action":"hold","version":0,"actor":"Sam","reason":"Confirm ID"}`. Send `advance` or `resume` without a reason, using the latest version. Invalid payloads return 400, missing orders 404, and invalid transitions or stale versions 409.
- `POST /api/track` accepts `{"reference":"PT-1003","email":"mei.tanaka@example.com"}`. It never takes these details in the URL.

## Learning a tool: Node’s built-in SQLite driver

**Candidate note:** confirm this is new to you or replace this section with a tool you personally learned. The notes below document the project exercise, not a claim about your experience.

The experiment uses `node:sqlite` directly. Start with the in-memory database in `tests/api.test.ts`, then follow the test that closes a file-backed connection and opens it again. The in-memory setup isolates each test; reopening the file is what proves persistence and repeatable seeding.

The subtle point is that rejecting an old version cannot undo a partially completed write. The test installs a trigger that fails the history insert after the order update. Without a transaction, the person reopening the drawer would see a changed order with no matching history. With the transaction, both assertions at the end pass. To try this safely, run the file-backed test in a disposable branch and make the two writes independent there.

## AI assistance and verification

ChatGPT generated the initial code, tests, documentation and captioned demo from the brief. The AI-assisted checks included a fresh install, a type check, a production build, rule tests, direct HTTP calls, a real file restart, an audit failure, two simultaneous writes, desktop and narrow viewport checks, and a hold → customer lookup → resume → advance walkthrough.

One change during review: the first UI supplied a fictional operator by default. That would have made the audit look complete without anyone entering their name. The revised UI starts blank and the API rejects whitespace. A second change was adding a tracker-only server so simply hiding a staff link is not the privacy boundary.

**Personal verification and time:** [Add the checks and changes you made yourself, your new-tool experience above, and the approximate time you actually spent before submitting. The AI-assisted build and verification session took roughly half an hour; do not count that as your own coding time.]

## Limits and next steps

- This is a local exercise for fictional records. Before any public use, isolate staff access with authentication and authorization, add rate limits and stronger customer verification, and review data retention. Do not expose the staff demo publicly.
- The app fetches the full small list and filters it in React. Another operator's changes appear after refresh; a version conflict also triggers a refresh. At larger scale, add server-side filters and pagination plus an update notification.
- Ranking estimates work by counting steps. It cannot tell how long an external wait will last. There is no automatic duplicate merge, notification delivery, or edit of a missing legacy hold reason.
- `npm run build` type-checks and produces the static UI. `npm start` serves an existing build. `npm test` runs only the tests. `PAPERTRAIL_DB` selects an alternate SQLite path.
