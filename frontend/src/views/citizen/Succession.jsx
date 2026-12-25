import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, FileText } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { successionService, useLiveResource } from "../../services/liveData.js";
import { formatDate } from "../../lib/utils.js";

const statuses = {
  EVIDENCE_REQUIRED: "Evidence required",
  VERIFIED: "Evidence verified",
  SUCCESSOR_ACTIVATED: "Successor activated",
};

export function Succession() {
  const { token } = useAuth();
  const { data: cases, loading, error } = useLiveResource(successionService.list, token);
  const [selectedId, setSelectedId] = useState(null);
  const activeCase = cases?.find(({ case_id }) => case_id === selectedId) ?? cases?.[0];
  const parcelId = activeCase?.parcel_id || activeCase?.ulpin;

  return (
    <div className="space-y-6">
      <header className="tl-page-intro">
        <div>
          <h1>Succession & heirs</h1>
          <p>Follow inheritance cases and successor activation for registered properties.</p>
        </div>
      </header>
      <section className="tl-deal-board" aria-label="Succession cases" aria-busy={loading}>
        {loading ? <p className="tl-deal-message" role="status">Loading succession cases…</p>
          : error ? <p className="tl-deal-message text-[#B42318]" role="alert">{error}</p>
          : !activeCase ? (
            <div className="tl-deal-empty">
              <span className="tl-deal-icon"><FileText size={26} /></span>
              <h3>No succession cases</h3>
              <p>Cases linked to your identity will appear here.</p>
            </div>
          ) : (
            <>
              <div className="tl-deal-toolbar">
                <h2>Succession cases</h2>
                <div className="tl-deal-filters" role="group" aria-label="Select a case">
                  {cases.map(({ case_id }) => (
                    <button key={case_id} type="button" aria-pressed={activeCase.case_id === case_id} onClick={() => setSelectedId(case_id)}>
                      {case_id}
                    </button>
                  ))}
                </div>
              </div>
              <div className="tl-deal-message space-y-4">
                <span className="tl-deal-status">{statuses[activeCase.status] || activeCase.status}</span>
                <dl className="grid gap-4 sm:grid-cols-2">
                  <div><dt className="font-semibold">Parcel</dt><dd>{parcelId || "Unavailable"}</dd></div>
                  <div><dt className="font-semibold">Nominee</dt><dd>{activeCase.nominee || activeCase.successor_name || "Unavailable"}</dd></div>
                  {activeCase.created_at && <div><dt className="font-semibold">Opened</dt><dd>{formatDate(activeCase.created_at)}</dd></div>}
                  {activeCase.evidence_reference && <div><dt className="font-semibold">Evidence reference</dt><dd className="break-all">{activeCase.evidence_reference}</dd></div>}
                </dl>
                {parcelId && <Link className="tl-outline-action" to={`/citizen/properties/${encodeURIComponent(parcelId)}`}>View property <ArrowRight size={16} /></Link>}
              </div>
            </>
          )}
      </section>
    </div>
  );
}

export default Succession;
