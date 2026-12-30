import { useState } from "react";
import {
  CirclePause,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileBadge,
  Fingerprint,
  Layers,
  ListFilter,
  ListOrdered,
  Search,
  Stamp,
  TriangleAlert,
  X,
  CalendarDays,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import {
  services,
  stageNames,
  formatDate,
  type Service,
  type Summary,
  type Dashboard,
} from "../shared/orders";
import { StageLabel, Status } from "./Labels";
import { OrderDialog } from "./Dialog";

const serviceIcons: Record<Service, LucideIcon> = {
  POLICE_CERT: FileBadge,
  APOSTILLE: Stamp,
  FINGERPRINT: Fingerprint,
};
function Person({ order }: { order: Summary }) {
  const initials = order.customerName
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("");
  const color = order.customerName.charCodeAt(0) % 7;
  return (
    <span className="person">
      <span aria-hidden="true" className={"avatar tone" + color}>
        {initials}
      </span>
      {order.customerName}
    </span>
  );
}

function Select({
  label,
  value,
  set,
  options,
  icon: Icon,
}: {
  label: string;
  value: string;
  set: (choice: string) => void;
  options: Record<string, string>;
  icon: LucideIcon;
}) {
  return (
    <label className={"select" + (value ? " picked" : "")}>
      <Icon size={16} />
      <span>{options[value] ?? "All " + label}</span>
      <ChevronDown size={15} />
      <select
        value={value}
        aria-label={"Filter by " + label}
        onChange={(event) => set(event.target.value)}
      >
        <option value="">All {label}</option>
        {Object.entries(options).map(([id, name]) => (
          <option value={id} key={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

const filters = [
  { key: "Open", label: "Open orders", icon: Layers, color: "blue" },
  { key: "Late", label: "Late", icon: Clock3, color: "red" },
  { key: "At risk", label: "At risk", icon: TriangleAlert, color: "orange" },
  { key: "ON_HOLD", label: "On hold", icon: CirclePause, color: "purple" },
];
function matches(order: Summary, key: string) {
  if (key === "Open") return order.stage !== "DELIVERED";
  if (key === "ON_HOLD") return order.stage === key;
  return order.status === key;
}
type Props = {
  data: Dashboard;
  actor: string;
  identify: (name: string) => void;
  refresh: () => void;
  notify: (text: string) => void;
};

export function Operations({ data, actor, identify, refresh, notify }: Props) {
  const [top, setTop] = useState(false);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState("");
  const [service, setService] = useState("");
  const [sort, setSort] = useState<"ref" | "asc" | "desc">("ref");
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(0);
  const selectedOrder = data.orders.find((row) => row.reference === selected);
  const q = query.trim().toLowerCase();
  const filtered = !!(q || stage || status || service);
  const rows = data.orders.filter(
    (row) =>
      (!top || row.priority) &&
      (!stage || row.stage === stage) &&
      (!status || matches(row, status)) &&
      (!service || row.service === service) &&
      [row.reference, row.customerName, row.email].some((s) => s.toLowerCase().includes(q)),
  );
  if (top) rows.sort((a, b) => a.priority!.rank - b.priority!.rank);
  else if (sort !== "ref")
    rows.sort((a, b) => (sort === "asc" ? 1 : -1) * a.dueOn.localeCompare(b.dueOn));
  const pages = Math.max(1, Math.ceil(rows.length / 10));
  const current = Math.min(page, pages - 1);
  const first = current * 10;

  function reset() {
    setPage(0);
    setQuery("");
    setStage("");
    setStatus("");
    setService("");
    setSort("ref");
  }
  function toggle(key: string) {
    const active = key === "ON_HOLD" ? stage === key : status === key;
    reset();
    setTop(false);
    if (!active) {
      if (key === "ON_HOLD") setStage(key);
      else setStatus(key);
    }
  }
  function goToPage(next: number) {
    setPage(next);
    document.getElementById("orders-table")?.scrollIntoView({ block: "start" });
  }
  return (
    <main className="wrap dashboard">
      <div className="page-title">
        <h1>{top ? "Today’s top 10" : "Order overview"}</h1>
        <button
          className={top ? "secondary" : "primary"}
          onClick={() => {
            reset();
            setTop(!top);
          }}
        >
          {top ? (
            <>
              <Layers size={18} />
              All orders
            </>
          ) : (
            <>
              <ListOrdered size={19} />
              Today’s top 10
            </>
          )}
        </button>
      </div>
      <div className="mobileDate">
        <CalendarDays size={16} />
        {formatDate(data.today, true)}
      </div>
      {!top ? (
        <section className="metrics" aria-label="Order totals">
          {filters.map(({ key, label, icon: Icon, color }) => {
            const n = data.orders.filter((row) => matches(row, key)).length;
            const active = key === "ON_HOLD" ? stage === key : status === key;
            return (
              <button
                key={key}
                className={"stat " + color}
                onClick={() => toggle(key)}
                aria-pressed={active}
              >
                <span>
                  <span className="stat-title">{label}</span>
                  <strong>{n}</strong>
                </span>
                <span className="ring">
                  <svg viewBox="0 0 64 64" aria-hidden="true">
                    <circle cx="32" cy="32" r="28" />
                    <circle
                      cx="32"
                      cy="32"
                      r="28"
                      pathLength="100"
                      strokeDasharray={n ? (n / data.orders.length) * 100 + " 100" : "0 100"}
                    />
                  </svg>
                  <Icon size={23} strokeWidth={2} />
                </span>
              </button>
            );
          })}
        </section>
      ) : (
        <p className="explain">
          The earliest service or customer deadline comes first. Ties go to orders with more steps left,
          then more time in stage. Follow up on holds before moving them.
        </p>
      )}
      <section className="sheet" id="orders-table" aria-label="Order list">
        <div className="tools">
          <div className="search">
            <Search size={18} />
            <input
              type="search"
              aria-label="Search orders"
              placeholder="Search by reference, name or email"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </div>
          {filtered && (
            <button className="clear" onClick={reset}>
              <X size={15} />
              Clear
            </button>
          )}
          <div className="selects">
            <Select
              label="services"
              icon={SlidersHorizontal}
              value={service}
              set={(v) => {
                setService(v);
                setPage(0);
              }}
              options={Object.fromEntries(Object.entries(services).map(([key, s]) => [key, s.name]))}
            />
            <Select
              label="stages"
              icon={Layers}
              value={stage}
              set={(v) => {
                setStage(v);
                setPage(0);
              }}
              options={stageNames}
            />
            <Select
              label="statuses"
              icon={ListFilter}
              value={status}
              set={(v) => {
                setStatus(v);
                setPage(0);
              }}
              options={{
                Open: "Open",
                Late: "Late",
                "At risk": "At risk",
                "On track": "On track",
                Delivered: "Delivered",
              }}
            />
          </div>
        </div>
        <table>
          <thead>
            <tr>
              {top && <th>Rank</th>}
              <th>Order ID</th>
              <th>Customer</th>
              <th className={top ? "rank-service" : ""}>Service</th>
              <th>Stage</th>
              <th
                aria-sort={top || sort === "ref" ? "none" : sort === "asc" ? "ascending" : "descending"}
              >
                {top ? (
                  "Due date"
                ) : (
                  <button
                    className="sort"
                    onClick={() => {
                      setSort(sort === "ref" ? "asc" : sort === "asc" ? "desc" : "ref");
                      setPage(0);
                    }}
                  >
                    Due date{" "}
                    {sort === "ref" ? <ArrowUpDown /> : sort === "asc" ? <ArrowUp /> : <ArrowDown />}
                  </button>
                )}
              </th>
              <th>Status</th>
              {top && <th>Why this order</th>}
              <th aria-label="Details" />
            </tr>
          </thead>
          <tbody>
            {rows.slice(first, first + 10).map((row) => {
              const Icon = serviceIcons[row.service];
              return (
                <tr
                  key={row.reference}
                  className={top ? "ranked" : ""}
                  onClick={() => setSelected(row.reference)}
                >
                  {top && (
                    <td className="rank">
                      <span>{row.priority!.rank}</span>
                    </td>
                  )}
                  <td className="id">
                    <button aria-label={"Open " + row.reference}>{row.reference}</button>
                  </td>
                  <td className="customer">
                    <Person order={row} />
                  </td>
                  <td className="service">
                    <span>
                      <Icon size={17} />
                      {services[row.service].name}
                    </span>
                  </td>
                  <td className="step">
                    <StageLabel stage={row.stage} />
                  </td>
                  <td className="due">{formatDate(row.dueOn)}</td>
                  <td className="status">
                    <Status order={row} />
                  </td>
                  {top && <td className="why">{row.priority!.reason}</td>}
                  <td className="more">
                    <ChevronRight size={17} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && (
          <div className="empty">
            <Search size={26} />
            <h3>{filtered ? "No matching orders" : "No open orders"}</h3>
            {filtered && (
              <button className="secondary" onClick={reset}>
                Clear filters
              </button>
            )}
          </div>
        )}
        <footer className="table-footer">
          <span aria-live="polite">
            {rows.length ? first + 1 + "–" + Math.min(first + 10, rows.length) + " of " : ""}
            {rows.length} {rows.length === 1 ? "order" : "orders"}
          </span>
          {pages > 1 && (
            <div>
              <button
                disabled={!current}
                aria-label="Previous page"
                onClick={() => goToPage(current - 1)}
              >
                <ChevronRight size={15} />
              </button>
              {Array.from({ length: pages }, (_, i) => (
                <button
                  key={i}
                  aria-current={i === current ? "page" : undefined}
                  onClick={() => goToPage(i)}
                >
                  {i + 1}
                </button>
              ))}
              <button
                aria-label="Next page"
                disabled={current === pages - 1}
                onClick={() => goToPage(current + 1)}
              >
                <ChevronRight size={15} />
              </button>
            </div>
          )}
        </footer>
      </section>
      {selectedOrder && (
        <OrderDialog
          key={selected}
          order={selectedOrder}
          actor={actor}
          identify={identify}
          close={() => setSelected("")}
          refresh={refresh}
          notify={notify}
        />
      )}
    </main>
  );
}
