import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ArrowRight, KeyRound } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { transferService, useLiveParcels, useLiveTransfers } from "../../services/liveData.js";
import { formatArea, formatCurrencyINR, formatDate } from "../../lib/utils.js";
import { PetitionStatus } from "./Queue.jsx";

export function TransferDesk() {
  const { requestId } = useParams();
  const navigate = useNavigate();
  const transfers = useLiveTransfers();
  const parcels = useLiveParcels();
  if (transfers.loading || parcels.loading) return <p role="status">Loading petition…</p>;
  if (transfers.error || parcels.error) return <p role="alert">{transfers.error || parcels.error}</p>;
  const transfer = requestId ? transfers.data.find(t => t.request_id === requestId) : transfers.data[0];
  const parcel = parcels.data.find(p => p.ulpin === transfer?.ulpin);
  if (!transfer || !parcel) return <Link to="/registrar/transfers">Petition unavailable. Return to queue</Link>;
  return (
    <>
      <Link className="reg-back" to="/registrar/transfers"><ArrowLeft size={16} />Transfer Petitions</Link>
      <div className="reg-heading">
        <h1>{transfer.request_id}</h1>
        <select className="reg-switch" aria-label="Switch petition" value={transfer.request_id}
          onChange={event => navigate("/registrar/transfers/" + event.target.value)}>
          {transfers.data.map(t => <option key={t.request_id} value={t.request_id}>{t.request_id} · {t.ulpin}</option>)}
        </select>
      </div>
      <Petition key={transfer.request_id} transfer={transfer} parcel={parcel}
        refresh={() => { transfers.refresh(); parcels.refresh(); }} />
    </>
  );
}

function Petition({ transfer, parcel, refresh }) {
  const { isRestricted } = useAuth();
  const [reason, setReason] = useState("");
  const [sellToken, setSellToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const auth = transfer.authorization;
  const approvals = auth.owner_approvals || [];
  const count = approvals.filter(a => a.status === "APPROVED").length;
  const missing = count < (auth.required_owner_approvals ?? approvals.length);
  const ready = transfer.status === "READY_TO_COMMIT";
  const highRisk = transfer.risk_score >= 50 || parcel.title_status === "REVIEW_REQUIRED";
  const locked = isRestricted || ["COMMITTED", "COMPLETED", "EXPIRED", "REJECTED", "SETTLED"].includes(transfer.status)
    || ["FROZEN", "DISPUTED", "BOUNDARY_REVIEW", "SUCCESSION_PENDING", "CREDENTIAL_RECOVERY"].includes(parcel.title_status);
  const awaitingBuyer = transfer.status === "BUYER_ACCEPTANCE";
  const withheld = approvals.some(a => a.status === "REJECTED");

  async function decide(reject) {
    setBusy(true);
    setError("");
    try {
      if (reject) {
        await transferService.reject(transfer.request_id);
      } else {
        const result = ready ? transfer : await transferService.approve(transfer.request_id, {
          override_reason: reason.trim() || null,
          sell_token: sellToken.trim() || null,
        });
        if (result.status === "READY_TO_COMMIT") await transferService.submit(transfer.request_id);
      }
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="reg-review">
      <section className="reg-panel">
        <div className="reg-panel-title"><h2>Property</h2><PetitionStatus status={transfer.status} /></div>
        <dl>
          <dt>ULPIN</dt><dd><Link to={"/registrar/parcels/" + parcel.ulpin}>{parcel.ulpin}</Link></dd>
          <dt>Locality</dt><dd>{parcel.locality}</dd>
          <dt>Survey number</dt><dd>{parcel.survey_number}</dd>
          <dt>Registered area</dt><dd>{formatArea(parcel.area_sqm)}</dd>
          <dt>Sale value</dt><dd>{transfer.agreed_price_inr ? formatCurrencyINR(transfer.agreed_price_inr) : "—"}</dd>
          <dt>Petition date</dt><dd>{formatDate(transfer.transaction_date)}</dd>
        </dl>
      </section>
      <section className="reg-panel">
        <div className="reg-panel-title"><h2>Consent</h2><span>{count}/{auth.required_owner_approvals ?? approvals.length} owners</span></div>
        <dl>
          {approvals.map((entry, index) => (
            <React.Fragment key={entry.user_id}>
              <dt>{transfer.owner_names[index] || entry.user_id}</dt><dd>{entry.status.toLowerCase()}</dd>
            </React.Fragment>
          ))}
          <dt>Buyer</dt><dd>{transfer.buyer || "—"}</dd>
          <dt>Buyer acceptance</dt><dd>{auth.buyer_status?.replaceAll("_", " ").toLowerCase() || "—"}</dd>
          <dt>Registrar</dt><dd>{auth.registrar_status?.replaceAll("_", " ").toLowerCase()}</dd>
        </dl>
      </section>
      <section className="reg-panel">
        <div className="reg-panel-title"><h2>Risk assessment</h2><strong className={highRisk ? "reg-high" : ""}>{transfer.risk_score}/100</strong></div>
        <dl>
          <dt>Title status</dt><dd>{parcel.title_status.replaceAll("_", " ").toLowerCase()}</dd>
          <dt>Encumbrances</dt><dd>{parcel.encumbrances?.length || 0}</dd>
        </dl>
        {transfer.risk?.flags?.map(flag => <p className="reg-flag" key={flag.code}><AlertTriangle size={16} />{flag.message}</p>)}
        {transfer.override?.reason && <p>Override: {transfer.override.reason}</p>}
      </section>
      <section className="reg-panel">
        <div className="reg-panel-title"><h2>Decision</h2></div>
        {locked && <p>This petition is closed or restricted.</p>}
        {!locked && awaitingBuyer && <p>Waiting for the buyer to accept the transfer.</p>}
        {!locked && withheld && <p>An owner withheld consent. Approval is blocked.</p>}
        {!locked && !withheld && !awaitingBuyer && !ready && <>
          {missing && <label>Owner sell token
            <input value={sellToken} onChange={event => setSellToken(event.target.value)} placeholder="Paste sell token" />
            <Link className="reg-back" to={"/registrar/transfers/" + transfer.request_id + "/verify"}>
              <KeyRound size={15} />Verify token <ArrowRight size={14} />
            </Link>
          </label>}
          {highRisk && <label>Override reason
            <textarea rows={3} value={reason} onChange={event => setReason(event.target.value)}
              placeholder="Explain why this petition should proceed" />
          </label>}
        </>}
        {error && <p role="alert">{error}</p>}
        {!locked && <div className="reg-decisions">
          <button className="tl-btn-danger" disabled={busy} onClick={() => decide(true)}>Reject</button>
          <button className="tl-btn-primary" onClick={() => decide(false)} disabled={busy || withheld || awaitingBuyer ||
            (!ready && ((highRisk && !reason.trim()) || (missing && !sellToken.trim())))}>
            {ready ? "Seal title" : auth.buyer_status === "ACCEPTED" ? "Approve and seal" : "Approve petition"}
          </button>
        </div>}
      </section>
    </div>
  );
}
