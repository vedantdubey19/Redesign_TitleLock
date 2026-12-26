import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "../../context/AuthContext.jsx";
import { transferService, useLiveParcels, useLiveTransfers } from "../../services/liveData.js";
import { Property3DPreview } from "../../components/redesign/Property3DPreview.jsx";
import { RegistryMap } from "../../components/redesign/RegistryMap.jsx";
import { formatArea, formatCurrencyINR, formatDate } from "../../lib/utils.js";
import { generateStandardSellToken, getStoredSellTokens, revokeStoredSellToken } from "../../lib/sellTokenEngine.js";
import {
  Building2,
  KeyRound,
  ArrowRight,
  ShieldAlert,
  CheckCircle,
  Copy,
  Check,
  X,
  MapPin,
  Box,
  Map as MapIcon,
  History,
  Users,
  Search,
  Lock,
} from "lucide-react";

const cardContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.045 },
  },
};

const cardItem = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
  },
};

function statusCategory(status) {
  if (/^(VERIFIED|CLEAR|SUCCESSION_COMPLETED|PARTITIONED)$/.test(status || "")) return "VERIFIED";
  if (/FROZEN|DISPUTED|HIGH_RISK/.test(status || "")) return "BLOCKED";
  return "REVIEW";
}

function statusMeta(status) {
  const cat = statusCategory(status);
  const label = (status || "VERIFIED")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
  if (cat === "BLOCKED") return { label, tone: "danger" };
  if (cat === "REVIEW" || /ENCUMBRANCE/.test(status || "")) return { label, tone: "warn" };
  return { label, tone: "ok" };
}

export function MyProperty() {
  const { user, token } = useAuth();
  const { data: parcels, loading: parcelsLoading, error: parcelsError } = useLiveParcels(token);
  const { data: liveTransfers, loading: transfersLoading, error: transfersError } = useLiveTransfers(token);

  const transfers = liveTransfers;
  const [tokens, setTokens] = useState(() => getStoredSellTokens());
  const [activeTokenModal, setActiveTokenModal] = useState(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [propertyQuery, setPropertyQuery] = useState("");
  const [propertyStatus, setPropertyStatus] = useState("ALL");
  const [targetBuyer, setTargetBuyer] = useState("USR-BUY-001");

  const [selectedParcel, setSelectedParcel] = useState(null);
  const [inspectorView, setInspectorView] = useState("3d");
  const [detailTab, setDetailTab] = useState("overview");

  const userParcels = useMemo(() => {
    if (!user) return [];
    return parcels.filter((p) =>
      (p.owners || []).some(
        (o) => (user.id && o.user_id === user.id) || o.name?.toLowerCase() === user.name?.toLowerCase()
      )
    );
  }, [parcels, user]);

  const portfolioStats = useMemo(() => {
    const totalSqm = userParcels.reduce((sum, p) => sum + Number(p.area_sqm || 0), 0);
    const healthScores = userParcels.map((p) => p.title_health_score).filter((n) => typeof n === "number");
    const avgHealth = healthScores.length
      ? Math.round(healthScores.reduce((a, b) => a + b, 0) / healthScores.length)
      : 0;
    const verifiedCount = userParcels.filter((p) => statusCategory(p.title_status) === "VERIFIED").length;
    return { totalSqm, avgHealth, verifiedCount };
  }, [userParcels]);

  const visibleParcels = useMemo(() => {
    return userParcels.filter((parcel) => {
      const fields = [parcel.ulpin, parcel.survey_number, parcel.locality, parcel.district, parcel.land_use];
      const matchesStatus =
        propertyStatus === "ALL" ||
        parcel.title_status === propertyStatus ||
        statusCategory(parcel.title_status) === propertyStatus;
      return matchesStatus && fields.join(" ").toLowerCase().includes(propertyQuery.trim().toLowerCase());
    });
  }, [userParcels, propertyStatus, propertyQuery]);

  const openDetails = (parcel) => {
    setSelectedParcel(parcel);
    setInspectorView("3d");
    setDetailTab("overview");
  };

  const handleGenerateToken = async (parcel, requestId = null) => {
    setErrorMsg("");

    if (parcel.title_status === "FROZEN" || parcel.title_status === "DISPUTED") {
      setErrorMsg(`Token generation prohibited: Parcel ${parcel.ulpin} is subject to a Judicial Court Freeze.`);
      return;
    }
    if (parcel.title_status === "SUCCESSION_PENDING") {
      setErrorMsg(`Token generation prohibited: Legal heir succession proceeding active.`);
      return;
    }
    if (parcel.title_status === "CREDENTIAL_RECOVERY") {
      setErrorMsg(`Token generation prohibited: Parcel is under credential recovery cooling-off period.`);
      return;
    }

    try {
      const generated = await generateStandardSellToken(
        {
          ulpin: parcel.ulpin,
          ownerUserId: user?.id || "USR-OWN-001",
          buyerUserId: targetBuyer,
          transferRequestId:
            requestId || `TR-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
          scope: "FULL_CONVEYANCE",
          ttlHours: 24,
        },
        token
      );

      setTokens(getStoredSellTokens());
      setActiveTokenModal(generated);
    } catch (err) {
      setErrorMsg(err.message || "Failed to generate sell token.");
    }
  };

  const handleApproveTransfer = async (requestId) => {
    try {
      await transferService.approve(requestId, {}, token);
      window.location.reload();
    } catch (err) {
      setErrorMsg(err.message || "The registry could not record this approval.");
    }
  };

  const handleRejectTransfer = () => {
    setErrorMsg("Owner rejection is not supported by the live registry endpoint.");
  };

  const handleCopyToken = (str) => {
    navigator.clipboard.writeText(str);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const selectedRequest = selectedParcel
    ? transfers.find((tr) => tr.ulpin === selectedParcel.ulpin)
    : null;
  const selectedActiveToken = selectedParcel
    ? tokens.find((t) => t.ulpin === selectedParcel.ulpin && !t.revoked)
    : null;
  const selectedBlocked =
    selectedParcel &&
    (selectedParcel.title_status === "FROZEN" ||
      selectedParcel.title_status === "DISPUTED" ||
      selectedParcel.title_status === "SUCCESSION_PENDING" ||
      selectedParcel.title_status === "CREDENTIAL_RECOVERY");

  return (
    <div className="tl-registry-portfolio space-y-5 text-left">
      {/* Clean Architectural Header */}
      <header className="tl-prop-header">
        <div>
          <h1>My properties</h1>
          <p>Registered parcels, interactive 3D survey models, and conveyance tokens.</p>
        </div>
        <div className="tl-prop-header-actions">
          <Link to="/" className="tl-btn-secondary">
            <MapIcon size={15} />
            <span>Map view</span>
          </Link>
          <Link to="/citizen/sell-keys" className="tl-btn-primary">
            <KeyRound size={15} />
            <span>Sell tokens ({tokens.length})</span>
          </Link>
        </div>
      </header>

      {/* Compact Horizontal Ledger Strip */}
      <section className="tl-ledger-strip" aria-label="Portfolio summary">
        <div>
          <small>Parcels</small>
          <strong>{userParcels.length}</strong>
        </div>
        <div>
          <small>Total area</small>
          <strong>{portfolioStats.totalSqm.toLocaleString()} m²</strong>
        </div>
        <div>
          <small>Avg. title health</small>
          <strong>{portfolioStats.avgHealth ? `${portfolioStats.avgHealth}/100` : "—"}</strong>
        </div>
        <div>
          <small>Clean titles</small>
          <strong>{portfolioStats.verifiedCount} of {userParcels.length}</strong>
        </div>
      </section>

      {(parcelsLoading || transfersLoading) && (
        <div className="tl-loading-banner">
          <span className="tl-pulse-dot" /> Loading registered parcels…
        </div>
      )}
      {(parcelsError || transfersError) && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#B42318]">
          {parcelsError || transfersError}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#B42318] flex items-start gap-3">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#D92D20] mt-0.5" />
          <div>
            <span className="font-bold">Action restricted:</span>
            <p className="mt-0.5">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Filter & Buyer Toolbar */}
      <section className="tl-registry-toolbar">
        <div className="tl-status-pills" role="group" aria-label="Filter by title status">
          {[
            ["ALL", "All"],
            ["VERIFIED", "Verified"],
            ["REVIEW", "Needs review"],
            ["BLOCKED", "Restricted"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPropertyStatus(key)}
              className={`tl-filter-pill ${propertyStatus === key ? "is-active" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="tl-toolbar-right">
          <label className="tl-buyer-picker">
            <span>Buyer</span>
            <select
              aria-label="Target Buyer for Sell Token Issuance"
              value={targetBuyer}
              onChange={(e) => setTargetBuyer(e.target.value)}
            >
              <option value="USR-BUY-001">Amit Sharma (USR-BUY-001)</option>
              <option value="USR-OWN-001">Rajesh Kumar (USR-OWN-001)</option>
              <option value="USR-SUC-001">Rohan Nair (USR-SUC-001)</option>
            </select>
          </label>

          <div className="tl-toolbar-search">
            <Search size={14} />
            <input
              aria-label="Search registered properties"
              placeholder="ULPIN, survey, locality…"
              value={propertyQuery}
              onChange={(e) => setPropertyQuery(e.target.value)}
            />
          </div>
        </div>
      </section>

      {/* Empty States */}
      {!parcelsLoading && !parcelsError && userParcels.length === 0 && (
        <div className="tl-empty-portfolio">
          <Box size={28} />
          <h3>No registered properties linked to this account</h3>
          <p>Open the Map Dashboard to browse registered parcels in the district.</p>
          <Link to="/" className="tl-btn-primary">
            <MapIcon size={15} /> Open map
          </Link>
        </div>
      )}

      {!parcelsLoading && !parcelsError && userParcels.length > 0 && !visibleParcels.length && (
        <div className="tl-empty-portfolio">
          <Search size={26} />
          <h3>No parcels match these filters</h3>
          <button
            type="button"
            className="tl-btn-secondary"
            onClick={() => {
              setPropertyStatus("ALL");
              setPropertyQuery("");
            }}
          >
            Reset filters
          </button>
        </div>
      )}

      {/* 3D Property Models Grid */}
      <motion.section
        variants={cardContainer}
        initial="hidden"
        animate="visible"
        className="tl-3d-grid-list"
      >
        {visibleParcels.map((parcel) => {
          const isBlocked =
            parcel.title_status === "FROZEN" ||
            parcel.title_status === "DISPUTED" ||
            parcel.title_status === "SUCCESSION_PENDING" ||
            parcel.title_status === "CREDENTIAL_RECOVERY";
          const activeToken = tokens.find((t) => t.ulpin === parcel.ulpin && !t.revoked);
          const request = transfers.find((tr) => tr.ulpin === parcel.ulpin);
          const health = parcel.title_health_score ?? 0;
          const badge = statusMeta(parcel.title_status);

          return (
            <motion.article
              key={parcel.ulpin}
              variants={cardItem}
              className="tl-3d-property-card"
              onClick={() => openDetails(parcel)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openDetails(parcel);
                }
              }}
              aria-label={`Inspect 3D property model for ${parcel.ulpin}`}
            >
              <div className="tl-3d-card-stage-wrap">
                <Property3DPreview parcel={parcel} />
              </div>

              <div className="tl-3d-card-body">
                <div className="tl-3d-card-top">
                  <span className="tl-ulpin-tag">{parcel.ulpin}</span>
                  <span className={`tl-status-inline is-${badge.tone}`}>
                    <i />
                    {badge.label}
                  </span>
                </div>

                <h3>{parcel.locality}, {parcel.district}</h3>

                <div className="tl-spec-line">
                  <span>{parcel.survey_number}</span>
                  <span>·</span>
                  <span>{formatArea(parcel.area_sqm)}</span>
                  <span>·</span>
                  <span>{parcel.ownership_type === "JOINT" ? "Joint" : "Single"}</span>
                  <span>·</span>
                  <span>Health {health}/100</span>
                </div>

                {activeToken && (
                  <div className="tl-inline-token-bar" onClick={(e) => e.stopPropagation()}>
                    <span>
                      <KeyRound size={12} /> Token <code>{activeToken.key_id}</code>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        revokeStoredSellToken(activeToken.key_id);
                        setTokens(getStoredSellTokens());
                      }}
                    >
                      Revoke
                    </button>
                  </div>
                )}

                {request && (
                  <div className="tl-inline-transfer-bar" onClick={(e) => e.stopPropagation()}>
                    <span>
                      {request.request_id} · {request.status.replaceAll("_", " ").toLowerCase()}
                    </span>
                    <Link to={`/citizen/transfers/${request.request_id}`}>View</Link>
                  </div>
                )}

                <div className="tl-3d-card-actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="tl-card-action-link"
                    onClick={() => openDetails(parcel)}
                  >
                    <span>Inspect record</span>
                    <ArrowRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="tl-card-action-token"
                    disabled={isBlocked}
                    title={isBlocked ? "Token issuance prohibited on blocked parcel" : "Generate 24h Sell Token"}
                    onClick={() => handleGenerateToken(parcel, request?.request_id)}
                  >
                    {isBlocked ? <Lock size={13} /> : <KeyRound size={13} />}
                    <span>{isBlocked ? "Locked" : "Sell token"}</span>
                  </button>
                </div>
              </div>
            </motion.article>
          );
        })}
      </motion.section>

      {/* Property Details Modal */}
      <AnimatePresence>
        {selectedParcel && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="tl-modal-backdrop"
            onClick={() => setSelectedParcel(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.985 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="tl-inspector-modal"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="inspector-ulpin"
            >
              <div className="tl-inspector-head">
                <div>
                  <div className="tl-inspector-badges">
                    <span className={`tl-status-inline is-${statusMeta(selectedParcel.title_status).tone}`}>
                      <i />
                      {statusMeta(selectedParcel.title_status).label}
                    </span>
                    <span className="tl-inspector-office">
                      <MapPin size={12} /> {selectedParcel.registration_office}
                    </span>
                  </div>
                  <h2 id="inspector-ulpin">{selectedParcel.ulpin}</h2>
                  <p>
                    {[selectedParcel.locality, selectedParcel.district, selectedParcel.state]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
                <button
                  type="button"
                  className="tl-inspector-close"
                  aria-label="Close property details"
                  onClick={() => setSelectedParcel(null)}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="tl-inspector-body">
                <div className="tl-inspector-visual">
                  <div className="tl-visual-switcher">
                    <button
                      type="button"
                      className={inspectorView === "3d" ? "is-on" : ""}
                      onClick={() => setInspectorView("3d")}
                    >
                      <Box size={14} /> 3D Model
                    </button>
                    <button
                      type="button"
                      className={inspectorView === "map" ? "is-on" : ""}
                      onClick={() => setInspectorView("map")}
                    >
                      <MapIcon size={14} /> Live Map
                    </button>
                  </div>

                  <div className="tl-inspector-canvas">
                    {inspectorView === "3d" ? (
                      <Property3DPreview parcel={selectedParcel} expanded />
                    ) : (
                      <div className="tl-inspector-map-box">
                        <RegistryMap
                          parcels={[selectedParcel]}
                          selected={selectedParcel}
                          onSelect={() => {}}
                          onReady={() => {}}
                          onStatus={() => {}}
                          view3d
                          satellite={false}
                          buildings
                          showParcels
                          resetSignal={0}
                          retrySignal={0}
                        />
                      </div>
                    )}
                  </div>

                  <div className="tl-inspector-metrics">
                    <div>
                      <span>Area</span>
                      <strong>{formatArea(selectedParcel.area_sqm)}</strong>
                    </div>
                    <div>
                      <span>Title health</span>
                      <strong>{selectedParcel.title_health_score ?? "—"}/100</strong>
                    </div>
                    <div>
                      <span>Survey no.</span>
                      <strong>{selectedParcel.survey_number}</strong>
                    </div>
                  </div>
                </div>

                <div className="tl-inspector-details">
                  <div className="tl-detail-tabs" role="tablist">
                    {[
                      ["overview", "Overview", Building2],
                      ["ownership", "Ownership & liens", Users],
                      ["history", "Chain of title", History],
                    ].map(([tabKey, tabLabel, Icon]) => (
                      <button
                        key={tabKey}
                        type="button"
                        role="tab"
                        aria-selected={detailTab === tabKey}
                        className={detailTab === tabKey ? "is-on" : ""}
                        onClick={() => setDetailTab(tabKey)}
                      >
                        <Icon size={14} />
                        <span>{tabLabel}</span>
                      </button>
                    ))}
                  </div>

                  <div className="tl-detail-scroll">
                    {detailTab === "overview" && (
                      <div className="tl-detail-pane">
                        <dl className="tl-spec-table">
                          <div><dt>ULPIN</dt><dd className="font-mono">{selectedParcel.ulpin}</dd></div>
                          <div><dt>Title number</dt><dd className="font-mono">{selectedParcel.title_number}</dd></div>
                          <div><dt>Survey number</dt><dd className="font-mono">{selectedParcel.survey_number}</dd></div>
                          <div><dt>Land use</dt><dd>{selectedParcel.land_use}</dd></div>
                          <div><dt>Tenure</dt><dd>{selectedParcel.ownership_type}</dd></div>
                          <div><dt>Risk standing</dt><dd>{(selectedParcel.risk_status || "LOW_RISK").replaceAll("_", " ")}</dd></div>
                          <div><dt>Centroid</dt><dd className="font-mono">{selectedParcel.centroid ? `${selectedParcel.centroid.lat.toFixed(4)}, ${selectedParcel.centroid.lng.toFixed(4)}` : "—"}</dd></div>
                        </dl>

                        {selectedParcel.freeze && (
                          <div className="tl-alert-box is-danger">
                            <Lock size={15} />
                            <div>
                              <strong>Active judicial freeze ({selectedParcel.freeze.case_id})</strong>
                              <p>{selectedParcel.freeze.reason?.replaceAll("_", " ")}. Conveyance locked.</p>
                            </div>
                          </div>
                        )}

                        {selectedParcel.overlap_findings?.length > 0 && (
                          <div className="tl-alert-box is-warn">
                            <ShieldAlert size={15} />
                            <div>
                              <strong>Boundary overlap flagged</strong>
                              <p>
                                Overlaps {selectedParcel.overlap_findings[0].with_ulpin} by{" "}
                                {selectedParcel.overlap_findings[0].overlap_sqm} m² (
                                {selectedParcel.overlap_findings[0].overlap_percent_of_parcel}%).
                              </p>
                            </div>
                          </div>
                        )}

                        {selectedActiveToken && (
                          <div className="tl-alert-box is-info">
                            <KeyRound size={15} />
                            <div>
                              <strong>Active sell token: {selectedActiveToken.key_id}</strong>
                              <p>Issued for {selectedActiveToken.buyer_user_id}</p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {detailTab === "ownership" && (
                      <div className="tl-detail-pane">
                        <h4 className="tl-subhead">Titleholders</h4>
                        <div className="tl-owners-list">
                          {(selectedParcel.owners || []).map((owner, idx) => (
                            <div key={`${owner.user_id || owner.name}-${idx}`} className="tl-owner-row">
                              <div>
                                <strong>{owner.name}</strong>
                                <small>{owner.credential_status || "ACTIVE"} · {owner.status || "ACTIVE"}</small>
                              </div>
                              <span className="tl-share-badge">{owner.share_percent}%</span>
                            </div>
                          ))}
                        </div>

                        <h4 className="tl-subhead">Approval policy</h4>
                        <p className="tl-pane-note">
                          Requires {selectedParcel.ownership_policy?.required_approvals || 1} of{" "}
                          {selectedParcel.ownership_policy?.total_owners || 1} owner approval(s) and Sub-Registrar verification.
                        </p>

                        {selectedParcel.nominees?.length > 0 && (
                          <>
                            <h4 className="tl-subhead">Nominees</h4>
                            <div className="tl-owners-list">
                              {selectedParcel.nominees.map((nom, i) => (
                                <div key={i} className="tl-owner-row">
                                  <div>
                                    <strong>{nom.name}</strong>
                                    <small>Priority {nom.priority || 1}</small>
                                  </div>
                                  <span className="tl-share-badge">{nom.status}</span>
                                </div>
                              ))}
                            </div>
                          </>
                        )}

                        <h4 className="tl-subhead">Encumbrances</h4>
                        {selectedParcel.encumbrances?.length ? (
                          <div className="tl-owners-list">
                            {selectedParcel.encumbrances.map((enc) => (
                              <div key={enc.id} className="tl-owner-row">
                                <div>
                                  <strong>{enc.type} — {enc.holder}</strong>
                                  <small>{enc.document_ref} · {formatDate(enc.registered_date)}</small>
                                </div>
                                <span className="tl-share-badge">{formatCurrencyINR(enc.amount_inr)}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="tl-pane-note">No active mortgages or liens recorded.</p>
                        )}

                        {selectedRequest && (
                          <div className="tl-transfer-box">
                            <div>
                              <strong>Petition {selectedRequest.request_id}</strong>
                              <small>
                                {selectedRequest.status.replaceAll("_", " ")} · {formatCurrencyINR(selectedRequest.agreed_price_inr)}
                              </small>
                            </div>
                            <div className="tl-transfer-box-actions">
                              <Link
                                to={`/citizen/transfers/${selectedRequest.request_id}`}
                                className="tl-btn-secondary"
                              >
                                Details
                              </Link>
                              {selectedRequest.status === "PENDING_OWNER_CONSENT" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleApproveTransfer(selectedRequest.request_id)}
                                    className="tl-btn-primary"
                                  >
                                    <CheckCircle size={13} /> Consent
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleRejectTransfer}
                                    className="tl-btn-danger"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {detailTab === "history" && (
                      <div className="tl-detail-pane">
                        <h4 className="tl-subhead">Chain of title</h4>
                        <ol className="tl-timeline-list">
                          {(selectedParcel.history || []).map((evt) => (
                            <li key={evt.event_id}>
                              <span className="tl-timeline-dot" />
                              <div>
                                <div className="tl-timeline-top">
                                  <strong>{evt.type?.replaceAll("_", " ")}</strong>
                                  <small>{evt.date}</small>
                                </div>
                                <p>{evt.from_owner} → {evt.to_owner}</p>
                                <small className="font-mono">
                                  {evt.document_ref} · {evt.verification?.replaceAll("_", " ")}
                                </small>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>

                  <div className="tl-inspector-foot">
                    <Link
                      to={`/citizen/properties/${selectedParcel.ulpin}`}
                      className="tl-btn-secondary"
                    >
                      Record of Rights <ArrowRight size={14} />
                    </Link>
                    <Link to={`/parcel/${selectedParcel.ulpin}`} className="tl-btn-secondary">
                      <MapIcon size={14} /> Map view
                    </Link>
                    <button
                      type="button"
                      disabled={selectedBlocked}
                      onClick={() => handleGenerateToken(selectedParcel, selectedRequest?.request_id)}
                      className="tl-btn-primary"
                    >
                      <KeyRound size={14} />
                      <span>{selectedBlocked ? "Token locked" : "Generate sell token"}</span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Generated Token Modal */}
      {activeTokenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[#e2ddd0] bg-[#fffdf9] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#ece7da] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-[#eff2ec] text-[#1b3b2f] flex items-center justify-center">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#18201d]">
                    Standard Sell Token Issued (HMAC-SHA256)
                  </h3>
                  <p className="text-[11px] text-[#5d6661]">
                    Single-use 24h authorization for {activeTokenModal.buyer_user_id}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveTokenModal(null)}
                className="p-1.5 rounded-lg text-[#5d6661] hover:bg-[#f2eee4]"
                aria-label="Close sell token modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-bold text-[#5d6661] uppercase tracking-wider">
                Cryptographic Token String
              </span>
              <div className="p-3 bg-[#f5f2ea] rounded-lg border border-[#e2ddd0] font-mono text-xs text-[#18201d] break-all select-all">
                {activeTokenModal.token_string || activeTokenModal.key_id}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs bg-[#f5f2ea] p-3.5 rounded-lg border border-[#e2ddd0]">
              <div>
                <span className="text-[#5d6661]">Key ID: </span>
                <span className="font-mono font-bold text-[#18201d]">{activeTokenModal.key_id}</span>
              </div>
              <div>
                <span className="text-[#5d6661]">ULPIN: </span>
                <span className="font-mono font-bold text-[#18201d]">{activeTokenModal.ulpin}</span>
              </div>
              <div>
                <span className="text-[#5d6661]">Buyer: </span>
                <span className="font-bold text-[#18201d]">{activeTokenModal.buyer_user_id}</span>
              </div>
              <div>
                <span className="text-[#5d6661]">Expires: </span>
                <span className="font-mono text-[#1b3b2f]">
                  {new Date(activeTokenModal.expires_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                onClick={() => handleCopyToken(activeTokenModal.token_string || activeTokenModal.key_id)}
                className="tl-btn-secondary"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#1b3b2f]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? "Copied token" : "Copy token"}</span>
              </button>

              <button onClick={() => setActiveTokenModal(null)} className="tl-btn-primary">
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default MyProperty;
