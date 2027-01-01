import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowUpDown, ChevronRight, KeyRound, Plus, Search, X } from "lucide-react";
import { transferService, useLiveResource, useLiveTransfers, workspaceService } from "../../services/liveData.js";
import { formatArea, formatCurrencyINR } from "../../lib/utils.js";

const closed = ["COMMITTED", "COMPLETED", "SETTLED", "REJECTED", "EXPIRED"];
const filters = [
  ["ALL", "All", () => true],
  ["PENDING", "Pending", t => !closed.includes(t.status)],
  ["HIGH_RISK", "High risk", t => t.risk_score >= 50 && !closed.includes(t.status)],
  ["COMMITTED", "Completed", t => ["COMMITTED", "COMPLETED", "SETTLED"].includes(t.status)],
  ["REJECTED", "Closed", t => ["REJECTED", "EXPIRED"].includes(t.status)],
];

const labels = {
  AWAITING_REGISTRAR: "Registrar review",
  AWAITING_OWNER_APPROVALS: "Owner approvals",
  PENDING_OWNER_CONSENT: "Owner consent",
  HIGH_RISK_BLOCKED: "High risk",
  BLOCKED_FROZEN_PARCEL: "Frozen parcel",
  BLOCKED_SUCCESSION_PENDING: "Succession pending",
  BLOCKED_KEY_RECOVERY: "Key recovery",
  READY_TO_COMMIT: "Ready to seal",
};

export function PetitionStatus({ status }) {
  const tone = status.includes("BLOCKED") || status === "REJECTED" ? "red"
    : ["COMMITTED", "COMPLETED", "SETTLED"].includes(status) ? "green"
    : status === "EXPIRED" ? "grey"
    : ["AWAITING_REGISTRAR", "READY_TO_COMMIT"].includes(status) ? "ready" : "orange";
  const label = labels[status] || status.toLowerCase().replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
  return <span className={"reg-status " + tone}>{label}</span>;
}

function NewPetition({ onClose }) {
  const dialog = useRef(null);
  const confirmation = useRef(null);
  const navigate = useNavigate();
  const { data: parcels, loading, error, refresh } = useLiveResource(workspaceService.eligibleParcels);
  const [ulpin, setUlpin] = useState("");
  const [pendingParcel, setPendingParcel] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = parcels?.find(parcel => parcel.ulpin === ulpin);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function selectParcel(event) {
    const parcel = parcels.find(item => item.ulpin === event.target.value);
    setMessage("");
    if (!parcel) {
      setUlpin("");
      return;
    }
    setPendingParcel(parcel);
    confirmation.current.showModal();
  }

  async function createPetition(event) {
    event.preventDefault();
    if (busy || !selected) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const petition = await transferService.create({
        parcel_id: selected.ulpin,
        buyer_aadhaar: form.get("buyer_aadhaar").replaceAll(" ", ""),
        agreed_price_inr: Number(form.get("price")),
      });
      navigate("/registrar/transfers/" + petition.transfer_id);
    } catch (err) {
      setMessage(err.message);
      if (err.status === 409) {
        setUlpin("");
        refresh();
      }
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="reg-new" aria-labelledby="new-petition-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="reg-panel-title">
        <h2 id="new-petition-title">New transfer petition</h2>
        <button type="button" aria-label="Close" onClick={onClose} disabled={busy}><X size={20} /></button>
      </div>
      <form onSubmit={createPetition}>
        <label>Parcel
          <select required value={ulpin} disabled={busy || !parcels?.length} onChange={selectParcel}>
            <option value="">{loading ? "Loading parcels…" : "Select a parcel"}</option>
            {parcels?.map(p => <option key={p.ulpin} value={p.ulpin}>{p.locality} · {p.ulpin}</option>)}
          </select>
        </label>
        {parcels?.length === 0 && <p>No parcels are available for a new petition.</p>}
        {selected && <div className="reg-parcel-summary">
          <strong>{selected.owners.map(o => o.name).join(", ")}</strong>
          <span>{selected.survey_number} · {formatArea(selected.area_sqm)}</span>
        </div>}
        <label>Buyer Aadhaar number
          <input name="buyer_aadhaar" type="text" inputMode="numeric" autoComplete="off"
            required pattern="[0-9]{4} ?[0-9]{4} ?[0-9]{4}" maxLength={14}
            title="Enter a 12-digit demo Aadhaar number" placeholder="12-digit demo Aadhaar number"
            disabled={busy} />
        </label>
        <label>Sale value (₹)
          <input name="price" type="number" min="1" max="999999999999" step="1" required
            placeholder="Amount in rupees" disabled={busy} />
        </label>
        {(error || message) && <p role="alert">{error || message}</p>}
        <div className="reg-decisions">
          <button type="button" className="tl-btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="tl-btn-primary" disabled={busy || !selected}>{busy ? "Creating…" : "Create petition"}</button>
        </div>
      </form>
      <dialog ref={confirmation} className="reg-new reg-confirm" aria-labelledby="confirm-parcel-title"
        onCancel={event => event.stopPropagation()} onClose={() => setPendingParcel(null)}>
        <div className="reg-panel-title">
          <h2 id="confirm-parcel-title">Confirm property</h2>
        </div>
        {pendingParcel && <dl>
          <dt>Locality</dt><dd>{pendingParcel.locality}</dd>
          <dt>Parcel ID</dt><dd>{pendingParcel.ulpin}</dd>
          <dt>Survey no.</dt><dd>{pendingParcel.survey_number}</dd>
          <dt>Area</dt><dd>{formatArea(pendingParcel.area_sqm)}</dd>
          <dt>Owners</dt><dd>{pendingParcel.owners.map(owner => owner.name).join(", ")}</dd>
        </dl>}
        <div className="reg-decisions">
          <button type="button" className="tl-btn-secondary" onClick={() => confirmation.current.close()}>Cancel</button>
          <button type="button" className="tl-btn-primary" disabled={!pendingParcel} onClick={() => {
            setUlpin(pendingParcel.ulpin);
            confirmation.current.close();
          }}>Confirm property</button>
        </div>
      </dialog>
    </dialog>
  );
}

export function Queue() {
  const { data: transfers, loading, error } = useLiveTransfers();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("id");
  const [creating, setCreating] = useState(false);
  const active = filters.find(([id]) => id === params.get("filter")) || filters[0];
  const visible = transfers.filter(active[2]).filter(t =>
    [t.request_id, t.ulpin, t.buyer_name, ...t.owner_names].join(" ").toLowerCase().includes(query.trim().toLowerCase())
  );
  if (sort === "risk") visible.sort((a, b) => b.risk_score - a.risk_score);
  if (sort === "price") visible.sort((a, b) => b.agreed_price_inr - a.agreed_price_inr);

  return (
    <>
      <div className="reg-heading">
        <h1>Transfer Petitions</h1>
        <button className="tl-btn-primary" onClick={() => setCreating(true)}><Plus size={18} />New petition</button>
      </div>
      {creating && <NewPetition onClose={() => setCreating(false)} />}
      <div className="tl-registry-toolbar">
        <div className="tl-status-pills" aria-label="Filter petitions">
          {filters.map(([id, label, match]) => (
            <button className={"tl-filter-pill" + (active[0] === id ? " is-active" : "")}
              key={id} aria-pressed={active[0] === id} onClick={() => setParams({ filter: id })}>
              {label} <span>{transfers.filter(match).length}</span>
            </button>
          ))}
        </div>
        <div className="tl-toolbar-right">
          <label className="tl-toolbar-search">
            <Search size={17} />
            <input type="search" aria-label="Search petitions" placeholder="Petition ID, ULPIN or name"
              value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <label className="tl-buyer-picker"><ArrowUpDown size={16} />
            <select aria-label="Sort petitions" value={sort} onChange={event => setSort(event.target.value)}>
              <option value="id">Petition ID</option>
              <option value="risk">Highest risk</option>
              <option value="price">Highest value</option>
            </select>
          </label>
        </div>
      </div>
      <section className="tl-tx-board reg-list">
        {loading && <p role="status">Loading petitions…</p>}
        {error && <p role="alert">{error}</p>}
        {!loading && !error && !visible.length && <p>No matching petitions.</p>}
        {visible.length > 0 && <table className="reg-table reg-transfers">
          <thead><tr>
            <th>Petition / ULPIN</th><th>Seller / Buyer</th><th>Value</th><th>Risk</th><th>Status</th><th>Actions</th>
          </tr></thead>
          <tbody>{visible.map(t => {
            const url = "/registrar/transfers/" + t.request_id;
            return <tr key={t.request_id}>
              <td><Link className="tl-tx-id-link" to={url}>{t.request_id}</Link><small>{t.ulpin}</small></td>
              <td>{t.owner_names.join(", ") || "—"}<small>To {t.buyer_name || "—"}</small></td>
              <td>{t.agreed_price_inr ? formatCurrencyINR(t.agreed_price_inr) : "—"}</td>
              <td className={t.risk_score >= 50 ? "reg-high" : ""}>{t.risk_score}/100</td>
              <td><PetitionStatus status={t.status} /></td>
              <td><div className="reg-actions">
                {!closed.includes(t.status) && <Link to={url + "/verify"} aria-label={"Verify token for " + t.request_id} title="Verify token"><KeyRound size={17} /></Link>}
                <Link to={url}>Review <ChevronRight size={15} /></Link>
              </div></td>
            </tr>;
          })}</tbody>
        </table>}
      </section>
    </>
  );
}

export default Queue;
