import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { CalendarDays, ChevronDown, LayoutGrid, PackageSearch } from "lucide-react";
import { formatDate, type Dashboard } from "../shared/orders";
import { request, message } from "./api";
import { Operations } from "./Operations";
import { Customer } from "./Customer";
import { NameDialog } from "./Dialog";
import "@fontsource-variable/inter";
import "./style.css";
import "./detail.css";
import "./responsive.css";

function Staff() {
  const [data, setData] = useState<Dashboard>();
  const [error, setError] = useState("");
  const [actor, setActor] = useState(() => localStorage.getItem("operator") ?? "");
  const [edit, setEdit] = useState(false);
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  function refresh() {
    setRevision((v) => v + 1);
  }

  useEffect(() => {
    let current = true;
    setError("");
    request<Dashboard>("orders")
      .then((result) => {
        if (current) setData(result);
      })
      .catch((err) => {
        if (current) setError(message(err));
      });
    return () => {
      current = false;
    };
  }, [revision]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  function identify(name: string) {
    setActor(name);
    localStorage.setItem("operator", name);
    setEdit(false);
  }
  const initials = actor
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
  return (
    <>
      <Header>
        {data && (
          <div className="today">
            <CalendarDays size={17} />
            {formatDate(data.today, true)}
          </div>
        )}
        <button
          className="profile"
          title="Set operator name"
          aria-label={actor ? "Change operator name: " + actor : "Set operator name"}
          onClick={() => setEdit(true)}
        >
          <span className="avatar">{initials || "OP"}</span>
          <ChevronDown size={16} />
        </button>
      </Header>
      {error && (
        <div role="alert" className="wrap error">
          {error} <button onClick={refresh}>Retry</button>
        </div>
      )}
      {!data && !error && (
        <main className="wrap" role="status">
          Loading orders…
        </main>
      )}
      {data && (
        <Operations data={data} actor={actor} identify={identify} refresh={refresh} notify={setNotice} />
      )}
      {edit && <NameDialog actor={actor} save={identify} close={() => setEdit(false)} />}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </>
  );
}

function Header({ children }: { children?: React.ReactNode }) {
  const tracking = location.pathname === "/track";
  return (
    <header className="top">
      <div className="wrap bar">
        <a className="brand" href={tracking ? "/track" : "/"}>
          <img src="/mark.svg" alt="" />
          PaperTrail
        </a>
        {!document.body.dataset.trackerOnly && (
          <nav aria-label="Main">
            <a href="/" aria-current={!tracking ? "page" : undefined}>
              <LayoutGrid size={18} />
              Operations
            </a>
            <a href="/track" aria-current={tracking ? "page" : undefined}>
              <PackageSearch size={19} />
              Customer tracking
            </a>
          </nav>
        )}
        <div className="utility">{children}</div>
      </div>
    </header>
  );
}

const tracking = location.pathname === "/track";
document.title = "PaperTrail · " + (tracking ? "Track your order" : "Orders");
createRoot(document.getElementById("root")!).render(
  tracking ? (
    <>
      <Header />
      <Customer />
    </>
  ) : (
    <Staff />
  ),
);
