import React, { useState, useMemo } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { findParcels, recentParcels, rememberParcel } from "./parcelSearch.js";
import { useLiveParcels } from "../../services/liveData.js";
import { StatusChip } from "../../components/StatusChip.jsx";
import { formatArea, formatCurrencyINR, formatDate } from "../../lib/utils.js";
import {
  Search,
  Filter,
  ArrowLeft,
  Building2,
  Users,
  ShieldAlert,
  AlertTriangle,
  GitFork,
  History,
  Lock
} from "lucide-react";

export function ParcelRegister() {
  const { ulpin: paramUlpin } = useParams();
  const { token, user } = useAuth();
  const { data: parcels, loading, error } = useLiveParcels(token);

  const [params, setParams] = useSearchParams();
  const filterQuery = params.get("q") || "";
  const [statusFilter, setStatusFilter] = useState("ALL");

  // If paramUlpin is provided, show detailed RoR view for that parcel
  const detailedParcel = useMemo(() => {
    if (!paramUlpin) return null;
    return parcels.find((p) => p.ulpin.toLowerCase() === paramUlpin.toLowerCase());
  }, [paramUlpin, parcels]);

  const searching = Boolean(filterQuery.trim());
  const filtered = findParcels(parcels, filterQuery, recentParcels(user.id)).filter(p =>
    statusFilter === "ALL" || (p.title_status || "").toUpperCase().includes(statusFilter)
  );

  if (loading) return <div className="text-xs text-[#667085]">Loading live parcel register...</div>;
  if (error) return <div className="text-xs text-[#B42318]">{error}</div>;

  if (detailedParcel) {
    const isHistoryGap = detailedParcel.ulpin === "UP-NOI-0010-HISTORY-GAP";
    const isPartitioned = detailedParcel.ulpin === "UP-NOI-0011-PARTITION";
    const isFrozen = detailedParcel.title_status === "FROZEN";

    return (
      <div className="space-y-6 text-left animate-fade-slide-up">
        <div className="flex items-center justify-between border-b border-[#EAECF0] pb-4">
          <Link
            to="/registrar/parcels"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B3A67] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to All Parcels</span>
          </Link>
          <span className="font-mono text-xs text-[#667085]">
            RoR Document: {detailedParcel.ulpin}
          </span>
        </div>

        {/* Detailed Parcel Hero */}
        <div className="rounded-xl border border-[#D0D5DD] bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EAECF0] pb-4">
            <div>
          <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-mono text-xl font-bold text-[#0B3A67]">
                  {detailedParcel.ulpin}
                </h1>
                <StatusChip status={detailedParcel.title_status} isPublic={false} />
              </div>
              <p className="mt-1 text-xs text-[#475467]">
                {detailedParcel.locality}, {detailedParcel.district} · Sub-Registry: {detailedParcel.registration_office}
              </p>
            </div>

            <div className="rounded-lg bg-[#ECFDF3] border border-[#A6F4C5] p-3 text-right">
              <span className="text-[10px] font-bold text-[#027A48] uppercase">Title Health</span>
              <div className="font-mono text-xl font-bold text-[#027A48]">
                {detailedParcel.title_health_score || 95} / 100
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-[#667085] block">Survey Number:</span>
              <span className="font-mono font-bold text-[#101828]">{detailedParcel.survey_number}</span>
            </div>
            <div>
              <span className="text-[#667085] block">Registered Area:</span>
              <span className="font-mono font-bold text-[#101828]">{formatArea(detailedParcel.area_sqm)}</span>
            </div>
            <div>
              <span className="text-[#667085] block">Land Classification:</span>
              <span className="font-semibold text-[#101828]">{detailedParcel.land_use}</span>
            </div>
            <div>
              <span className="text-[#667085] block">Tenure Structure:</span>
              <span className="font-semibold text-[#101828]">{detailedParcel.ownership_type}</span>
            </div>
          </div>
        </div>

        {/* Co-Owners & Encumbrances */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#D0D5DD] bg-white p-5 shadow-sm space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#667085] border-b border-[#EAECF0] pb-2">
              Registered Titleholders
            </h2>
            <div className="space-y-2 text-xs">
              {(detailedParcel.owners || []).map((o, idx) => (
                <div key={idx} className="p-3 bg-[#F8FAFC] rounded-lg border border-[#EAECF0] flex justify-between">
                  <div>
                    <span className="font-bold text-[#101828]">{o.name}</span>
                    <span className="text-[10px] text-[#667085] block font-mono">{o.user_id}</span>
                  </div>
                  <span className="font-mono font-bold text-[#0B3A67]">{o.share_percent}% Share</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#D0D5DD] bg-white p-5 shadow-sm space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#667085] border-b border-[#EAECF0] pb-2">
              Encumbrances & Injunctions
            </h2>
            {(detailedParcel.encumbrances || []).length === 0 ? (
              <p className="text-xs text-[#027A48] bg-[#ECFDF3] p-3 rounded-lg border border-[#A6F4C5]">
                Clean Cadastral Standing: No encumbrances or charges registered.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {detailedParcel.encumbrances.map((e, idx) => (
                  <div key={idx} className="p-3 bg-[#F8FAFC] rounded-lg border border-[#EAECF0] space-y-1">
                    <div className="flex justify-between font-bold text-[#101828]">
                      <span>{e.type}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#FEF6EE] text-[#B54708]">{e.status}</span>
                    </div>
                    <div className="text-[#475467]">Holder: {e.holder}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* SCN-12: Partition Split Graph */}
        {isPartitioned && (
          <div className="rounded-xl border border-[#B9D5F4] bg-[#F0F7FF] p-5 shadow-sm space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-sm text-[#0B3A67]">
              <GitFork className="h-4 w-4" />
              <span>Cadastral Partition Split Ledger (SCN-12)</span>
            </div>
            <p className="text-[#344054]">
              Civil Court Partition Decree 1950 split this parent parcel into 2 independent cadastral titles:
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 bg-white rounded-lg border border-[#B9D5F4]">
                <span className="font-mono font-bold text-[#0B3A67]">UP-NOI-0011-A</span>
                <p className="text-[#667085] text-[11px]">Area: 750.0 m² · North Cadastre</p>
              </div>
              <div className="p-3 bg-white rounded-lg border border-[#B9D5F4]">
                <span className="font-mono font-bold text-[#0B3A67]">UP-NOI-0011-B</span>
                <p className="text-[#667085] text-[11px]">Area: 750.0 m² · South Cadastre</p>
              </div>
            </div>
          </div>
        )}

        {/* Chain of custody timeline */}
        <div className="rounded-xl border border-[#D0D5DD] bg-white p-5 shadow-sm space-y-3 text-xs">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#667085] border-b border-[#EAECF0] pb-2">
            Historical Deed Chain of Custody
          </h2>
          <div className="space-y-2">
            {(detailedParcel.history || []).map((h, idx) => (
              <React.Fragment key={idx}>
                <div className="p-3 bg-[#F8FAFC] rounded-lg border border-[#EAECF0] flex justify-between">
                  <div>
                  <span className="font-bold text-[#101828]">{(h.type || h.event_type)?.replace(/_/g, " ")}</span>
                    <p className="text-[11px] text-[#667085]">{h.from_owner} → {h.to_owner}</p>
                  </div>
                  <span className="font-mono text-[#344054]">{formatDate(h.date)}</span>
                </div>

                {/* SCN-11 History gap warning */}
                {isHistoryGap && idx === 0 && (
                  <div className="p-3 rounded-lg border border-[#FECDCA] bg-[#FEF3F2] text-[#B42318] text-xs">
                    <span className="font-bold">HISTORICAL GAP (1978 - 1994) [SCN-11]: </span>
                    Missing Journal No. 412 in district archives.
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="reg-heading">
        <h1>Parcel Explorer</h1>
        <span>{filtered.length} {searching ? "match" : "recent search"}{filtered.length !== 1 && "es"}</span>
      </div>
      <section className="reg-panel reg-list">
        <div className="reg-tools">
          <label className="reg-search">
            <Search size={17} />
            <input type="search" aria-label="Search parcels" value={filterQuery}
              onKeyDown={event => {
                if (event.key === "Enter" && searching && filtered.length === 1) rememberParcel(user.id, filtered[0].ulpin);
              }}
              onChange={event => setParams({ q: event.target.value }, { replace: true })}
              placeholder="ULPIN, survey number, locality or owner" />
          </label>
          <label className="reg-select">
            <Filter size={16} />
            <select value={statusFilter} aria-label="Title status" onChange={event => setStatusFilter(event.target.value)}>
              <option value="ALL">All statuses</option>
              <option value="VERIFIED">Verified</option>
              <option value="REVIEW">Under review</option>
              <option value="FROZEN">Frozen</option>
              <option value="SUCCESSION">Succession</option>
            </select>
          </label>
        </div>
        {!filtered.length && <p>{searching || statusFilter !== "ALL" ? "No matching parcels." : "Search for a property to see it here."}</p>}
        {filtered.length > 0 && <table className="reg-table reg-parcels">
          <thead><tr><th>ULPIN</th><th>Locality / Survey</th><th>Owner</th><th>Area</th><th>Title status</th><th>Health</th></tr></thead>
          <tbody>{filtered.map(p => (
            <tr key={p.ulpin}>
              <td><Link to={"/registrar/parcels/" + p.ulpin} onClick={() => rememberParcel(user.id, p.ulpin)}>{p.ulpin}</Link></td>
              <td>{p.locality}<small>{p.survey_number}</small></td>
              <td>{p.owners.map(o => o.name).join(", ") || "—"}</td>
              <td>{formatArea(p.area_sqm)}</td>
              <td><StatusChip status={p.title_status} isPublic={false} size="xs" /></td>
              <td>{p.title_health_score}/100</td>
            </tr>
          ))}</tbody>
        </table>}
      </section>
    </>
  );
}

export default ParcelRegister;
