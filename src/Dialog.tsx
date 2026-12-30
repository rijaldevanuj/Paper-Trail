import { useEffect, useState, useRef, type ReactNode, type FormEvent } from "react";
import {
  X,
  CirclePause,
  CirclePlay,
  CircleCheck,
  TriangleAlert,
  History,
  UserRound,
  Check,
  Info,
} from "lucide-react";
import {
  formatDate,
  services,
  nextStep,
  stageNames,
  type HistoryEntry,
  type Summary,
} from "../shared/orders";
import { request, ApiError, message } from "./api";
import { StageLabel, Status } from "./Labels";

function Dialog({
  children,
  title,
  close,
  drawer = false,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      className={drawer ? "drawer" : "prompt"}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-content">
        <div className="dialog-head">
          <h2 id="dialog-title">{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function Actor({ value, set }: { value: string; set: (name: string) => void }) {
  return (
    <label className="field">
      Your name
      <span className="input-wrap">
        <UserRound size={16} />
        <input
          value={value}
          required
          maxLength={80}
          placeholder="Enter your name"
          autoComplete="name"
          onChange={(e) => set(e.target.value)}
        />
      </span>
    </label>
  );
}
export function NameDialog({
  actor,
  save,
  close,
}: {
  actor: string;
  save: (actor: string) => void;
  close: () => void;
}) {
  const [name, setName] = useState(actor);
  return (
    <Dialog title="Operator name" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save(name.trim());
        }}
      >
        <p>New changes will show this name in the order history.</p>
        <Actor value={name} set={setName} />
        <button className="primary full" disabled={!name.trim()}>
          Save name
        </button>
      </form>
    </Dialog>
  );
}

function Timeline({ reference, version }: { reference: string; version: number }) {
  const [entries, setEntries] = useState<HistoryEntry[]>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setError(false);
    request<HistoryEntry[]>("orders/" + reference + "/history")
      .then((data) => {
        if (live) setEntries(data);
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [reference, version, retry]);
  return (
    <section className="history">
      <h3>
        <History size={18} />
        Order history
      </h3>
      {error ? (
        <p role="alert">
          History unavailable.{" "}
          <button className="link" onClick={() => setRetry((v) => v + 1)}>
            Retry
          </button>
        </p>
      ) : !entries ? (
        <p>Loading history…</p>
      ) : entries.length === 0 ? (
        <p>No changes since import.</p>
      ) : (
        <ol>
          {entries.map((entry, i) => (
            <li key={i}>
              <b>
                {stageNames[entry.fromStage]} → {stageNames[entry.toStage]}
              </b>
              {entry.reason && <p>{entry.reason}</p>}
              <small>
                {entry.actor} · {formatDate(entry.businessDate)} (business date)
              </small>
              <small>
                Recorded{" "}
                {new Date(entry.changedAt).toLocaleString("en-GB", {
                  dateStyle: "medium",
                  timeStyle: "medium",
                  timeZone: "UTC",
                })}{" "}
                UTC
              </small>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

interface Props {
  order: Summary;
  actor: string;
  close: () => void;
  identify: (name: string) => void;
  refresh: () => void;
  notify: (message: string) => void;
}
export function OrderDialog({ order, actor, close, identify, refresh, notify }: Props) {
  const [name, setName] = useState(actor);
  const [reason, setReason] = useState("");
  const [hold, setHold] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const next = nextStep(order.stage);
  const held = order.stage === "ON_HOLD";
  const action = held ? "resume" : hold ? "hold" : "advance";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const saved = await request<{ stage: Summary["stage"] }>(
        "orders/" + order.reference + "/changes",
        {
          action,
          version: order.version,
          actor: name.trim(),
          ...(hold && !held ? { reason: reason.trim() } : {}),
        },
      );
      identify(name.trim());
      refresh();
      notify(order.reference + " · " + stageNames[saved.stage]);
      close();
    } catch (err) {
      setError(message(err));
      if (err instanceof ApiError && err.status === 409) {
        setHold(false);
        setReason("");
        refresh();
      }
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={order.reference}
      close={() => {
        if (!busy) close();
      }}
      drawer
    >
      <div className="person-block">
        <strong>{order.customerName}</strong>
        <p>{order.email}</p>
      </div>
      <div className="order-meta">
        <div>
          <small>Service</small>
          {services[order.service].name}
        </div>
        <div>
          <small>Timing</small>
          <Status order={order} />
        </div>
        <div>
          <small>Received</small>
          {formatDate(order.receivedOn)}
        </div>
        <div>
          <small>Service due date</small>
          {formatDate(order.dueOn)}
        </div>
        <div>
          <small>Customer needs it by</small>
          {order.neededBy ? formatDate(order.neededBy) : "Not provided"}
        </div>
        <div>
          <small>In stage since</small>
          {formatDate(order.stageSince)}
        </div>
      </div>
      {order.sameAs.length > 0 && (
        <p className="warning">
          <Info size={17} />
          Possible match: {order.sameAs.join(", ")}. Confirm both bookings before processing.
        </p>
      )}
      <section className="change">
        <div className="current">
          <h3>Current stage</h3>
          <StageLabel stage={order.stage} />
        </div>
        {held && (
          <p className="warning">
            <TriangleAlert size={18} />
            <span>{order.holdReason || "No reason recorded. Confirm the blocker before resuming."}</span>
          </p>
        )}
        {order.stage !== "DELIVERED" ? (
          <form onSubmit={submit} key={order.version}>
            <Actor value={name} set={setName} />
            {hold && (
              <label className="field">
                Reason for hold
                <textarea
                  autoFocus
                  required
                  maxLength={500}
                  placeholder="What’s blocking this order?"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            )}
            <div className="actions">
              {!held && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    setHold(!hold);
                    setError("");
                  }}
                >
                  {hold ? (
                    "Cancel"
                  ) : (
                    <>
                      <CirclePause size={16} />
                      Put on hold
                    </>
                  )}
                </button>
              )}
              <button
                type="submit"
                className="primary"
                disabled={busy || !name.trim() || (hold && !reason.trim())}
              >
                {busy ? (
                  "Saving…"
                ) : held && order.heldFrom ? (
                  <>
                    <CirclePlay size={17} />
                    Resume at {stageNames[order.heldFrom].toLowerCase()}
                  </>
                ) : hold ? (
                  <>
                    <Check size={16} />
                    Confirm hold
                  </>
                ) : (
                  next && (
                    <>
                      <CircleCheck size={16} />
                      Move to {stageNames[next].toLowerCase()}
                    </>
                  )
                )}
              </button>
            </div>
          </form>
        ) : (
          <p>This order is complete.</p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
      <Timeline reference={order.reference} version={order.version} />
    </Dialog>
  );
}
