import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownUp, ArrowRight, Clock3, CircleCheck, LayoutList, Map, SearchX } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { transferService, normalizeTransfer } from "../../services/liveData.js";
import { formatDate } from "../../lib/utils.js";

const filters = [
  { label: "All deals", icon: LayoutList },
  { label: "Pending", icon: Clock3, statuses: ["PENDING_OWNER_CONSENT", "AWAITING_REGISTRAR", "SUBMITTED_TO_REGISTRAR"] },
  { label: "Completed", icon: CircleCheck, statuses: ["COMMITTED", "SETTLED", "COMPLETED"] },
  { label: "Failed", statuses: ["REJECTED", "FAILED"] },
  { label: "Expired", statuses: ["EXPIRED"] },
];

export function Transfers() {
  const { token } = useAuth();
  const [transfers, setTransfers] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState(filters[0]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    transferService.list(token)
      .then((items) => { if (active) setTransfers((items || []).map(normalizeTransfer)); })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const matching = (option) => option.statuses
    ? transfers.filter(({ status }) => option.statuses.includes(status))
    : transfers;
  const visibleTransfers = matching(filter);
  const EmptyIcon = transfers.length ? SearchX : ArrowDownUp;

  return (
    <div className="space-y-6 text-left">
      <header className="tl-page-intro">
        <div>
          <h1>Transactions</h1>
          <p>Track property transfers from owner consent through registration.</p>
        </div>
        <Link className="tl-outline-action" to="/citizen/my-properties">My properties <ArrowRight size={16} /></Link>
      </header>

      <section className="tl-deal-board" aria-label="Transfer activity" aria-busy={loading}>
        <div className="tl-deal-toolbar">
          <h2>Transfer activity</h2>
          <div className="tl-deal-filters" aria-label="Filter transfers" role="group">
            {filters.map((option) => (
              <button key={option.label} type="button" aria-pressed={filter === option} onClick={() => setFilter(option)}>
                {option.label}
                {!loading && !error && <span>{matching(option).length}</span>}
              </button>
            ))}
          </div>
        </div>

        {loading ? <p className="tl-deal-message" role="status">Loading transfers…</p>
          : error ? <p className="tl-deal-message text-[#B42318]" role="alert">{error}</p>
          : visibleTransfers.length ? (
            <ul className="tl-deal-list">
              {visibleTransfers.map((transfer) => {
                const status = filters.find((option) => option.statuses?.includes(transfer.status));
                const StatusIcon = status?.icon || ArrowDownUp;
                return (
                  <li key={transfer.request_id}>
                    <span className="tl-deal-icon"><StatusIcon size={21} /></span>
                    <div>
                      <Link className="tl-deal-name" to={`/citizen/transfers/${transfer.request_id}`}>{transfer.request_id}</Link>
                      <p>{[transfer.ulpin || transfer.parcel_id, transfer.buyer_name, formatDate(transfer.created_at)].filter(Boolean).join(" · ")}</p>
                    </div>
                    <span className="tl-deal-status">{(transfer.status || "Unknown").replaceAll("_", " ")}</span>
                    <Link className="tl-outline-action" to={`/citizen/transfers/${transfer.request_id}`}>View transfer <ArrowRight size={15} /></Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="tl-deal-empty">
              <span className="tl-deal-icon"><EmptyIcon size={27} /></span>
              <h3>{transfers.length ? "No transfers match this filter" : "No transfers yet"}</h3>
              <p>{transfers.length ? "Choose another status to see more transfer activity." : "Transfers tied to your account will appear here when they’re filed."}</p>
              {transfers.length
                ? <button className="tl-outline-action" type="button" onClick={() => setFilter(filters[0])}>Show all deals</button>
                : <Link className="tl-outline-action" to="/explore"><Map size={16} /> Explore parcels</Link>}
            </div>
          )}
      </section>
    </div>
  );
}

export default Transfers;
