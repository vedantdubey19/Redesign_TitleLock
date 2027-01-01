import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowRightLeft, ChevronRight, FileCheck2, Lock, MapPin, Search, ShieldAlert } from "lucide-react";
import { useLiveParcels, useLiveResource, workspaceService } from "../../services/liveData.js";
import { formatCurrencyINR } from "../../lib/utils.js";
import { PetitionStatus } from "./Queue.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { findParcels, recentParcels, rememberParcel } from "./parcelSearch.js";

function ParcelExplorer() {
  const { user } = useAuth();
  const { data: parcels, loading, error } = useLiveParcels();
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const searching = Boolean(query.trim());
  const matches = findParcels(parcels, query, recentParcels(user.id));

  return (
    <section className="reg-panel reg-explorer">
      <div className="reg-panel-title">
        <h2>Parcel Explorer</h2>
        <Link to="/registrar/parcels">Open explorer <ArrowRight size={15} /></Link>
      </div>
      <form className="reg-search" onSubmit={event => {
        event.preventDefault();
        if (searching && matches.length === 1) rememberParcel(user.id, matches[0].ulpin);
        navigate("/registrar/parcels?q=" + encodeURIComponent(query.trim()));
      }}>
        <Search size={17} />
        <input type="search" value={query} aria-label="Search parcels" placeholder="ULPIN, locality or owner"
          onChange={event => setQuery(event.target.value)} />
      </form>
      {loading && <p>Loading parcels…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && !matches.length && <p>{searching ? "No matching parcels." : "Search for a property to see it here."}</p>}
      {!searching && matches.length > 0 && <p>Recent searches</p>}
      {matches.slice(0, 4).map(parcel => (
        <Link className="reg-line" key={parcel.ulpin} to={"/registrar/parcels/" + parcel.ulpin}
          onClick={() => rememberParcel(user.id, parcel.ulpin)}>
          <MapPin size={17} />
          <span><strong>{parcel.locality}</strong><small>{parcel.ulpin}</small></span>
          <ChevronRight size={17} />
        </Link>
      ))}
      {searching && matches.length > 4 && <Link className="reg-more" to={"/registrar/parcels?q=" + encodeURIComponent(query)}>
        View all {matches.length} matches <ArrowRight size={15} />
      </Link>}
    </section>
  );
}

export function RegistrarDashboard() {
  const { data, loading, error } = useLiveResource(workspaceService.registrar);
  if (loading) return <p role="status">Loading dashboard…</p>;
  if (error) return <p role="alert">{error}</p>;
  const pending = data.pending_transfers;
  const ready = pending.filter(item => ["AWAITING_REGISTRAR", "READY_TO_COMMIT"].includes(item.status));
  const reviews = pending.filter(item => item.risk_score >= 50);
  const priority = [...ready, ...pending.filter(item => !ready.includes(item))].slice(0, 4);

  return (
    <>
      <div className="reg-heading">
        <h1>Dashboard</h1>
        <Link className="tl-btn-primary" to="/registrar/transfers"><ArrowRightLeft size={17} />Transfer Petitions</Link>
      </div>
      <div className="reg-stats">
        <Link className="reg-stat reg-feature" to="/registrar/transfers?filter=PENDING">
          <span>Pending transfers <ArrowRight size={18} /></span>
          <strong>{pending.length}</strong>
          <div className="reg-meter" aria-hidden="true">
            <i style={{ width: (pending.length ? ready.length / pending.length * 100 : 0) + "%" }} />
          </div>
          <small>{ready.length} ready for registrar action</small>
        </Link>
        <Link className="reg-stat reg-risk" to="/registrar/transfers?filter=HIGH_RISK">
          <span><ShieldAlert size={19} />High risk <ArrowRight size={17} /></span>
          <strong>{reviews.length}</strong>
          <small>Pending petitions scored 50 or higher</small>
        </Link>
        <Link className="reg-stat reg-small" to="/registrar/succession">
          <FileCheck2 size={20} /><span>Succession cases</span><strong>{data.pending_successions.length}</strong>
        </Link>
        <Link className="reg-stat reg-small" to="/registrar/frozen-parcels">
          <Lock size={19} /><span>Frozen parcels</span><strong>{data.frozen_parcels.length}</strong>
        </Link>
      </div>
      <div className="reg-board">
        <section className="reg-panel">
          <div className="reg-panel-title">
            <h2>Pending petitions</h2>
            <Link to="/registrar/transfers?filter=PENDING">View all <ArrowRight size={15} /></Link>
          </div>
          {priority.map(item => (
            <Link className="reg-line reg-petition" key={item.request_id} to={"/registrar/transfers/" + item.request_id}>
              <span><strong>{item.request_id}</strong><small>{item.ulpin}</small></span>
              <span className="reg-price">{item.agreed_price_inr ? formatCurrencyINR(item.agreed_price_inr) : "—"}</span>
              <PetitionStatus status={item.status} />
              <ChevronRight size={17} />
            </Link>
          ))}
          {!priority.length && <p>No pending petitions.</p>}
          <div className="reg-dashboard-links">
            <Link className="reg-more" to="/registrar/risk-review">Risk Reviews <ArrowRight size={15} /></Link>
            <Link className="reg-more" to="/registrar/audit">Immutable Audit Log <ArrowRight size={15} /></Link>
          </div>
        </section>
        <ParcelExplorer />
      </div>
    </>
  );
}
