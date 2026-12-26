import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowDownUp, ArrowRight, Search, SearchX, Map as MapIcon } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { transferService, normalizeTransfer } from "../../services/liveData.js";
import { formatArea, formatCurrencyINR, formatDate } from "../../lib/utils.js";

const IN_PROGRESS_STATUSES = [
  "PENDING_OWNER_CONSENT",
  "AWAITING_OWNER_APPROVALS",
  "AWAITING_REGISTRAR",
  "SUBMITTED_TO_REGISTRAR",
  "READY_TO_COMMIT",
  "BOUNDARY_REVIEW",
];

const BLOCKED_STATUSES = [
  "HIGH_RISK_BLOCKED",
  "BLOCKED_SUCCESSION_PENDING",
  "BLOCKED_FROZEN_PARCEL",
  "BLOCKED_KEY_RECOVERY",
  "REJECTED",
  "FAILED",
];

const COMPLETED_STATUSES = ["COMMITTED", "SETTLED", "COMPLETED"];
const EXPIRED_STATUSES = ["EXPIRED"];

const filters = [
  { key: "ALL", label: "All" },
  { key: "IN_PROGRESS", label: "In progress", statuses: IN_PROGRESS_STATUSES },
  { key: "BLOCKED", label: "Blocked", statuses: BLOCKED_STATUSES },
  { key: "COMPLETED", label: "Completed", statuses: COMPLETED_STATUSES },
  { key: "EXPIRED", label: "Expired", statuses: EXPIRED_STATUSES },
];

function transferStatusTone(status) {
  if (COMPLETED_STATUSES.includes(status)) return "ok";
  if (BLOCKED_STATUSES.includes(status)) return "danger";
  if (EXPIRED_STATUSES.includes(status)) return "muted";
  return "warn";
}

function formatLabel(value) {
  return (value || "Unknown")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function Transfers() {
  const { token } = useAuth();
  const [transfers, setTransfers] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [filterKey, setFilterKey] = useState("ALL");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    transferService
      .list(token)
      .then((items) => {
        if (active) setTransfers((items || []).map(normalizeTransfer));
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const activeFilter = filters.find((f) => f.key === filterKey) || filters[0];

  const matchingByFilter = (option) =>
    option.statuses
      ? transfers.filter(({ status }) => option.statuses.includes(status))
      : transfers;

  const visibleTransfers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matchingByFilter(activeFilter).filter((t) => {
      if (!q) return true;
      const hay = [
        t.request_id,
        t.ulpin,
        t.parcel_id,
        t.type,
        t.buyer_name,
        ...(t.owner_names || []),
        t.status,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [transfers, activeFilter, query]);

  const stats = useMemo(() => {
    const inProgress = transfers.filter((t) => IN_PROGRESS_STATUSES.includes(t.status)).length;
    const blocked = transfers.filter((t) => BLOCKED_STATUSES.includes(t.status)).length;
    const totalValue = transfers.reduce((sum, t) => sum + Number(t.agreed_price_inr || t.transaction_value_inr || 0), 0);
    return { inProgress, blocked, totalValue };
  }, [transfers]);

  const EmptyIcon = transfers.length ? SearchX : ArrowDownUp;

  return (
    <div className="space-y-5 text-left">
      {/* Clean Architectural Header */}
      <header className="tl-prop-header">
        <div>
          <h1>Transactions</h1>
          <p>Conveyance petitions, multi-owner approvals, and registration settlements.</p>
        </div>
        <div className="tl-prop-header-actions">
          <Link to="/" className="tl-btn-secondary">
            <MapIcon size={15} />
            <span>Map view</span>
          </Link>
          <Link to="/citizen/my-properties" className="tl-btn-primary">
            <span>My properties</span>
            <ArrowRight size={15} />
          </Link>
        </div>
      </header>

      {/* Compact Ledger Summary */}
      <section className="tl-ledger-strip" aria-label="Transactions summary">
        <div>
          <small>Total petitions</small>
          <strong>{loading ? "—" : transfers.length}</strong>
        </div>
        <div>
          <small>In review / approval</small>
          <strong>{loading ? "—" : stats.inProgress}</strong>
        </div>
        <div>
          <small>Blocked / held</small>
          <strong>{loading ? "—" : stats.blocked}</strong>
        </div>
        <div>
          <small>Aggregate consideration</small>
          <strong>{loading ? "—" : formatCurrencyINR(stats.totalValue)}</strong>
        </div>
      </section>

      {/* Toolbar: Segmented Filter + Search */}
      <section className="tl-registry-toolbar">
        <div className="tl-status-pills" role="group" aria-label="Filter transfers">
          {filters.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={filterKey === option.key}
              onClick={() => setFilterKey(option.key)}
              className={`tl-filter-pill ${filterKey === option.key ? "is-active" : ""}`}
            >
              {option.label}
              {!loading && !error && (
                <span className="ml-1.5 opacity-70 font-normal">
                  {matchingByFilter(option).length}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="tl-toolbar-right">
          <div className="tl-toolbar-search">
            <Search size={14} />
            <input
              aria-label="Search transactions"
              placeholder="Petition ID, ULPIN, party…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
      </section>

      {/* Conveyance Ledger Board */}
      <section className="tl-tx-board" aria-label="Transfer activity" aria-busy={loading}>
        {loading ? (
          <div className="tl-tx-message">
            <span className="tl-pulse-dot" /> Loading conveyance petitions…
          </div>
        ) : error ? (
          <div className="tl-tx-message text-[#b42318]" role="alert">
            {error}
          </div>
        ) : visibleTransfers.length ? (
          <>
            <div className="tl-tx-head" aria-hidden="true">
              <span>Petition</span>
              <span>Parcel &amp; parties</span>
              <span>Consideration</span>
              <span>Quorum</span>
              <span>Status</span>
              <span className="text-right">Action</span>
            </div>
            <motion.ul
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2 }}
              className="tl-tx-list"
            >
              {visibleTransfers.map((transfer) => {
                const ulpin = transfer.ulpin || transfer.parcel_id;
                const sellers = (transfer.owner_names || []).join(", ") || "Registry";
                const buyer = transfer.buyer_name || "—";
                const value = Number(transfer.agreed_price_inr ?? transfer.transaction_value_inr ?? 0);
                const dateLabel = formatDate(transfer.created_at || transfer.transaction_date);
                const ownerApprovals = transfer.authorization?.owner_approvals || [];
                const requiredOwners = transfer.authorization?.required_owner_approvals ?? (ownerApprovals.length || 1);
                const approvedOwners = ownerApprovals.filter((a) => a.status === "APPROVED").length;
                const tone = transferStatusTone(transfer.status);

                return (
                  <li key={transfer.request_id} className="tl-tx-row">
                    <div className="tl-tx-cell-id">
                      <Link className="tl-tx-id-link" to={`/citizen/transfers/${transfer.request_id}`}>
                        {transfer.request_id}
                      </Link>
                      <small>{formatLabel(transfer.type || "Property transfer")}</small>
                    </div>

                    <div className="tl-tx-cell-parcel">
                      <div className="tl-tx-parcel-top">
                        <Link to={`/parcel/${encodeURIComponent(ulpin)}`} className="tl-tx-ulpin">
                          {ulpin}
                        </Link>
                        {transfer.claimed_area_sqm ? (
                          <span className="tl-tx-area">{formatArea(transfer.claimed_area_sqm)}</span>
                        ) : null}
                      </div>
                      <p>
                        {sellers} <span aria-hidden="true">→</span> {buyer}
                      </p>
                    </div>

                    <div className="tl-tx-cell-value">
                      <strong>{value > 0 ? formatCurrencyINR(value) : "Non-monetary"}</strong>
                      <small>{dateLabel}</small>
                    </div>

                    <div className="tl-tx-cell-quorum">
                      <strong>
                        {approvedOwners}/{requiredOwners} owners
                      </strong>
                      <small>
                        Registrar: {formatLabel(transfer.authorization?.registrar_status || "Pending")}
                      </small>
                    </div>

                    <div className="tl-tx-cell-status">
                      <span className={`tl-status-inline is-${tone}`}>
                        <i />
                        {formatLabel(transfer.status)}
                      </span>
                    </div>

                    <div className="tl-tx-cell-action">
                      <Link className="tl-tx-inspect" to={`/citizen/transfers/${transfer.request_id}`}>
                        <span>Inspect</span>
                        <ArrowRight size={14} />
                      </Link>
                    </div>
                  </li>
                );
              })}
            </motion.ul>
          </>
        ) : (
          <div className="tl-empty-portfolio border-0">
            <EmptyIcon size={28} />
            <h3>{transfers.length ? "No petitions match these filters" : "No transfers yet"}</h3>
            <p>
              {transfers.length
                ? "Adjust the status tab or search term to view other conveyance petitions."
                : "Property transfers linked to your parcels will appear here."}
            </p>
            {transfers.length ? (
              <button
                type="button"
                className="tl-btn-secondary"
                onClick={() => {
                  setFilterKey("ALL");
                  setQuery("");
                }}
              >
                Reset filters
              </button>
            ) : (
              <Link className="tl-btn-primary" to="/">
                <MapIcon size={15} /> Open map
              </Link>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export default Transfers;
