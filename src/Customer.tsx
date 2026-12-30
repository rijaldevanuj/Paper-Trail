import { useState, type FormEvent } from "react";
import { Check, CirclePause, LockKeyhole, Mail, PackageSearch, Hash } from "lucide-react";
import { formatDate, services, steps, type Step, type Tracking } from "../shared/orders";
import { request, message } from "./api";

const copy: Record<Step, [string, string]> = {
  RECEIVED: ["Order received", "We have your order. We’ll check your documents next."],
  DOCS_CHECKED: [
    "Documents checked",
    "We’ve checked your documents and are preparing your request for submission.",
  ],
  SUBMITTED: [
    "Request submitted",
    "Your request has been sent for processing. We’re waiting for your document to be issued.",
  ],
  ISSUED: ["Document issued", "Your document is ready. We’re arranging delivery."],
  DELIVERED: ["Delivered", "Your document has been delivered. Your order is complete."],
};

function Result({ result, clear }: { result: Tracking; clear: () => void }) {
  const index = steps.indexOf(result.progress);
  const held = result.stage === "ON_HOLD";
  return (
    <section className="tracking sheet" aria-live="polite">
      <div className="result-head">
        <span>{result.reference}</span>
        {services[result.service].name}
      </div>
      <h1>{held ? "Your order is on hold" : copy[result.progress][0]}</h1>
      <p>
        {held
          ? "Processing is paused. Please check your email for any instructions or contact our team with your order reference."
          : copy[result.progress][1]}
      </p>
      <ol className="progress">
        {steps.map((stage, i) => {
          const done = i < index || result.stage === "DELIVERED";
          return (
            <li
              key={stage}
              className={done ? "done" : i === index ? (held ? "paused" : "here") : ""}
              aria-current={i === index ? "step" : undefined}
            >
              <span>
                {done ? <Check size={16} /> : i === index && held ? <CirclePause size={18} /> : i + 1}
              </span>
              {copy[stage][0]}
              {held && i === index && " · On hold"}
            </li>
          );
        })}
      </ol>
      <p className="updated">Last updated {formatDate(result.updatedOn)}</p>
      <button className="secondary full" onClick={clear}>
        Track another order
      </button>
    </section>
  );
}

export function Customer() {
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<Tracking>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function track(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      setResult(await request<Tracking>("track", { reference, email }));
      setReference("");
      setEmail("");
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="tracking-wrap">
      {result ? (
        <Result result={result} clear={() => setResult(undefined)} />
      ) : (
        <section className="tracking sheet">
          <div className="lookup-icon">
            <PackageSearch size={27} />
          </div>
          <h1>Track your order</h1>
          <p>Enter the reference and email address from your order confirmation.</p>
          <form onSubmit={track}>
            <label className="field">
              Order reference
              <span className="input-wrap">
                <Hash size={18} />
                <input
                  value={reference}
                  required
                  maxLength={40}
                  placeholder="PT-1001"
                  autoCapitalize="characters"
                  onChange={(e) => setReference(e.target.value)}
                />
              </span>
            </label>
            <label className="field">
              Email address
              <span className="input-wrap">
                <Mail size={18} />
                <input
                  type="email"
                  value={email}
                  required
                  maxLength={254}
                  autoComplete="email"
                  placeholder="you@example.com"
                  onChange={(e) => setEmail(e.target.value)}
                />
              </span>
            </label>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button className="primary full" disabled={busy}>
              {busy ? "Checking…" : "Track order"}
            </button>
          </form>
          <p className="privacy">
            <LockKeyhole size={15} />
            Both details must match your order.
          </p>
        </section>
      )}
    </main>
  );
}
