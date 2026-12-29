import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Home, FileText, ArrowRightLeft, Map as MapIcon, Search, SlidersHorizontal, ChevronDown, ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen, UserRound, Layers, Plus, Minus, Compass, LocateFixed, RotateCcw, ShieldCheck, X, MapPin, Info, Ellipsis, Building2, RefreshCw, Check, ArrowRight, ScanLine } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useLiveResource, parcelService } from '../../services/liveData.js';
import { Brand } from '../../components/redesign/Brand.jsx';
import { RegistryMap,statusColor } from '../../components/redesign/RegistryMap.jsx';
const statusGroup=p=>/^(VERIFIED|CLEAR)$/.test(p.title_status||'')?'Verified':/DISPUTED|FROZEN|HIGH_RISK/.test(p.title_status||'')?'Restricted':'Under review';
const publicRecord=p=>({ulpin:p.ulpin,survey_number:p.survey_number,title_number:p.title_number,locality:p.locality,district:p.district,state:p.state,registration_office:p.registration_office,area_sqm:p.area_sqm,land_use:p.land_use,title_status:p.title_status,ownership_type:p.ownership_type,boundary:p.boundary,centroid:p.centroid});
const buttonMotion={initial:{opacity:0,y:10},animate:{opacity:1,y:0},exit:{opacity:0,y:8},transition:{duration:0.2}};
export function ExplorerPage(){
  const [retry,setRetry]=useState(0),[mapRetry,setMapRetry]=useState(0);
  const {data,loading,error}=useLiveResource(()=>parcelService.list(''),'', [retry]);
  const parcels=useMemo(()=>(Array.isArray(data)?data:[]).map(publicRecord),[data]);
  const {isCitizen}=useAuth(); const nav=useNavigate();
  const {ulpin}=useParams();const [params,setParams]=useSearchParams();
  const [query,setQuery]=useState(''),[status,setStatus]=useState('All'),[landUse,setLandUse]=useState('All'),[area,setArea]=useState(null);
  const [is3d,set3d]=useState(true),[satellite,setSatellite]=useState(false),[buildings,setBuildings]=useState(true),[showParcels,setShowParcels]=useState(true);
  const [panels,setPanels]=useState(true),[navOpen,setNavOpen]=useState(true),[filtersOpen,setFiltersOpen]=useState(true),[layersOpen,setLayersOpen]=useState(false),[parcelsOpen,setParcelsOpen]=useState(true);
  const [controlsOpen,setControlsOpen]=useState(false);
  const [verification,setVerification]=useState(null),[verifyBusy,setVerifyBusy]=useState(false);
  const [selected,setSelected]=useState(null),[map,setMap]=useState(null),[mapStatus,setMapStatus]=useState('loading'),[reset,setReset]=useState(0),[notice,setNotice]=useState('');
  const [userLocation,setUserLocation]=useState(null);
  const maxArea=Math.max(100,...parcels.map(p=>Number(p.area_sqm)||0));
  const types=useMemo(()=>[...new Set(parcels.map(p=>p.land_use).filter(Boolean))].sort(),[parcels]);
  const filtered=useMemo(()=>parcels.filter(p=>[p.ulpin,p.survey_number,p.locality,p.district,p.state,p.registration_office].join(' ').toLowerCase().includes(query.toLowerCase().trim())&&(status==='All'||statusGroup(p)===status)&&(landUse==='All'||p.land_use===landUse)&&(area===null||Number(p.area_sqm||0)<=area)),[parcels,query,status,landUse,area]);
  const target=ulpin||params.get('ulpin');
  useEffect(()=>{if(target&&parcels.length){const p=parcels.find(p=>p.ulpin?.toLowerCase()===target.toLowerCase());if(p)setSelected(p);}},[target,parcels]);
  useEffect(()=>{document.body.classList.add('public-map-page');return()=>document.body.classList.remove('public-map-page');},[]);
  const select=useCallback(p=>{setSelected(p);setParams({ulpin:p.ulpin},{replace:true});},[setParams]);
  const close=useCallback(()=>{setSelected(null);if(ulpin)nav('/',{replace:true});else setParams({},{replace:true});},[ulpin,nav,setParams]);
  useEffect(()=>{
    function dismiss(event){
      if(event.key!=='Escape')return;
      if(layersOpen)setLayersOpen(false);
      else if(controlsOpen)setControlsOpen(false);
      else close();
    }
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [close, controlsOpen, layersOpen]);
  useEffect(() => { setVerification(null); setVerifyBusy(false) }, [selected?.ulpin]);
  async function verifyParcel() {
    const id = selected?.ulpin; if (!id) return; setVerifyBusy(true);
    try { const v = await parcelService.verification(id, ''); setVerification({ ulpin: id, status: v.blockchain_record, mst: v.mst_verification, id: v.verification_id }); }
    catch (e) { setVerification({ ulpin: id, error: e.message || 'Verification unavailable' }); }
    finally { setVerifyBusy(false); }
  }
  useEffect(() => { if (!notice) return; const id = setTimeout(() => setNotice(''), 5500); return () => clearTimeout(id); }, [notice]);
  const locate = () => {
    if (!navigator.geolocation) { setNotice('Location is not available on this device.'); return; }
    setNotice('Locating your device…');
    navigator.geolocation.getCurrentPosition(p => {
      const coords = { lng: p.coords.longitude, lat: p.coords.latitude, accuracy: p.coords.accuracy };
      setUserLocation(coords);
      map?.flyTo({
        center: [coords.lng, coords.lat],
        zoom: 15,
        pitch: is3d ? 50 : 0,
        bearing: 0,
        curve: 1.4,
        duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2000,
        essential: true
      });
      setNotice('Map centered on your location.');
    }, () => setNotice('Location permission was unavailable.'));
  };
  const controls = [{ icon: Layers, label: 'Map layers', action: () => setLayersOpen(v => !v), active: layersOpen }, { icon: LocateFixed, label: 'My location', action: locate }, { icon: RotateCcw, label: 'Reset view', action: () => setReset(v => v + 1) }, { icon: Compass, label: 'Reset north', action: () => map?.easeTo({ bearing: 0, duration: 400 }) }, { label: is3d ? 'Switch to 2D' : 'Switch to 3D', text: is3d ? '2D' : '3D', action: () => set3d(v => !v) }, { icon: Plus, label: 'Zoom in', action: () => map?.zoomIn() }, { icon: Minus, label: 'Zoom out', action: () => map?.zoomOut() }];
  function clearFilters() { setQuery(''); setStatus('All'); setLandUse('All'); setArea(null); }
  return <main className="tl-explorer tl-map-light">
    <div className="tl-map-backdrop" />
    <RegistryMap parcels={filtered} selected={selected} onSelect={select} onReady={setMap} onStatus={setMapStatus} view3d={is3d} satellite={satellite} buildings={buildings} showParcels={showParcels} resetSignal={reset} retrySignal={mapRetry} skipIntro={Boolean(target)} userLocation={userLocation} onLocationFound={loc => { setUserLocation(loc); setNotice('Zoomed to your current location.'); }} onLocationUnavailable={() => setNotice('Device location unavailable — showing Greater Noida registry parcels.')} />
    {mapStatus === 'unavailable' && <div className="tl-map-unavailable"><span>Interactive map unavailable on this device.</span><small>Search registry records using the explorer.</small></div>}
    <div className="tl-map-vignette" />
    <motion.header className="tl-map-top" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
      <div className="tl-map-account">
        <Link className="tl-glass tl-map-citizen" to={isCitizen ? '/citizen/my-properties' : '/citizen/login'}>
          <UserRound size={16} aria-hidden="true" />
          {isCitizen ? 'My Properties' : 'Citizen Login'}
        </Link>
      </div>
    </motion.header>
    <AnimatePresence>{panels && <motion.div className="tl-left-stack" {...buttonMotion}>
      <section className="tl-glass tl-map-nav">
        <div className="tl-map-brand-row">
          <Link to="/"><Brand subtitle="LAND RECORDS & TITLES" /></Link>
          {isCitizen && <button className="tl-icon-btn" onClick={() => setNavOpen(v => !v)} aria-expanded={navOpen} aria-label={navOpen ? 'Collapse navigation' : 'Expand navigation'}>{navOpen ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}</button>}
        </div>
        {isCitizen && <AnimatePresence initial={false}>{navOpen && <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="tl-map-links">
          <Link to="/" className="tl-nav-active"><Home size={18} />Dashboard</Link>
          <Link to="/citizen/my-properties"><FileText size={18} />My Properties<ChevronRight size={13} /></Link>
          <Link to="/citizen/transfers"><ArrowRightLeft size={18} />Transactions<ChevronRight size={13} /></Link>
        </motion.nav>}</AnimatePresence>}
      </section>
      <section className="tl-glass tl-explore-card">
        <div className="tl-explore-eyebrow"><MapPin size={14} /> <span>GAUTAM BUDDHA NAGAR, UP</span></div>
        <h1>Explore land.<br /><span>Verify titles.</span></h1>
        <p className="tl-muted">Search cadastral records and discover the status of registered parcels.</p>
        <form className="tl-map-search" onSubmit={e => { e.preventDefault(); if (filtered.length === 1) select(filtered[0]); }}>
          <Search size={18} /><input aria-label="Search land parcels" value={query} onChange={e => setQuery(e.target.value)} placeholder="ULPIN, survey number, locality" />{query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={15} /></button>}
        </form>
        <div className="tl-filter-heading"><button onClick={() => setFiltersOpen(v => !v)}><SlidersHorizontal size={15} /> Filters <ChevronDown size={14} className={filtersOpen ? '' : 'tl-rotate'} /></button><button className="tl-reset-text" onClick={clearFilters}>Reset</button></div>
        {filtersOpen && <div className="tl-filters">
          <span className="tl-label">TITLE STATUS</span><div className="tl-chip-group">{['All', 'Verified', 'Under review', 'Restricted'].map(s => <button key={s} className={'tl-chip ' + (status === s ? 'selected' : '')} onClick={() => setStatus(s)}>{s !== 'All' && <i style={{ background: s === 'Verified' ? '#e9c58c' : s === 'Restricted' ? '#e48375' : '#d8a65d' }} />}{s}</button>)}</div>
          {types.length > 0 && <><label className="tl-label" htmlFor="tl-land-use">LAND USE</label><select id="tl-land-use" className="tl-select" value={landUse} onChange={e => setLandUse(e.target.value)}><option value="All">All land uses</option>{types.map(t => <option key={t}>{t}</option>)}</select></>}
          {parcels.length > 0 && <><div className="tl-range-label"><span className="tl-label">MAX. LAND AREA</span><span>{area === null ? 'Any' : area.toLocaleString() + ' m²'}</span></div><input className="tl-range" type="range" min={0} max={maxArea} step={1} value={area ?? maxArea} onChange={e => setArea(+e.target.value === maxArea ? null : +e.target.value)} aria-label="Maximum land area" /></>}
        </div>}
      </section>
    </motion.div>}</AnimatePresence>
    <AnimatePresence>{panels&&!selected&&<motion.aside className="tl-glass tl-right-parcels" aria-label="Registered parcels list" initial={{opacity:0,x:24}} animate={{opacity:1,x:0}} exit={{opacity:0,x:24}}>
      <div className="tl-right-parcels-head">
        <div>
          <span className="tl-right-kicker">CADASTRAL RECORDS</span>
          <div className="tl-result-heading">
            <span>{loading?'Loading records…':error?'Registry unavailable':filtered.length+' parcels found'}</span>
            {error?<button type="button" onClick={()=>setRetry(v=>v+1)}><RefreshCw size={14}/> Retry</button>:<span className="tl-live-dot"><i/>{data?'Connected':'Registry'}</span>}
          </div>
        </div>
        <button type="button" className="tl-icon-btn" onClick={()=>setParcelsOpen(v=>!v)} aria-expanded={parcelsOpen} aria-label={parcelsOpen?'Collapse parcels list':'Expand parcels list'}>
          <ChevronDown size={16} className={parcelsOpen?'':'tl-rotate'}/>
        </button>
      </div>
      {error&&<p className="tl-muted tl-parcels-empty" role="alert">Start the TitleLock API server on port 5000 and retry.</p>}
      <AnimatePresence initial={false}>
        {parcelsOpen&&<motion.div className="tl-right-parcels-body" initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}} transition={{duration:0.2}}>
          <div className="tl-results tl-results-right">
            {filtered.slice(0,100).map(p=>(
              <button key={p.ulpin} onClick={()=>select(p)} className={'tl-result '+(selected?.ulpin===p.ulpin?'selected':'')}>
                <span className="tl-parcel-icon" style={{color:statusColor(p.title_status)}}><MapPin size={16}/></span>
                <span>
                  <strong>{p.ulpin}</strong>
                  <small>{p.locality||p.registration_office||p.district||'Cadastral record'} · {p.area_sqm??'—'} m²</small>
                </span>
                <span className="tl-parcel-badge"><i style={{background:statusColor(p.title_status)}}/>{statusGroup(p)}</span>
                <ChevronRight size={15}/>
              </button>
            ))}
          </div>
          {!loading&&!error&&filtered.length===0&&<p className="tl-muted tl-parcels-empty">No matching registered parcels.</p>}
        </motion.div>}
      </AnimatePresence>
    </motion.aside>}</AnimatePresence>
    <AnimatePresence>{panels && selected && <motion.aside className="tl-glass tl-detail" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }}>
      <div className="tl-detail-top"><span className="tl-detail-status" style={{ color: statusColor(selected.title_status) }}><ShieldCheck size={15} />{selected.title_status || 'Status unavailable'}</span><button className="tl-icon-btn" onClick={close} aria-label="Close parcel details"><X size={20} /></button></div>
      <h2>{selected.ulpin}</h2><p className="tl-muted">{[selected.locality, selected.district, selected.state].filter(Boolean).join(', ') || selected.registration_office}</p>
      <div className="tl-area"><span>Registered area</span><strong>{selected.area_sqm ?? '—'} <small>m²</small></strong></div>
      <dl>{[['Survey number', selected.survey_number], ['Title number', selected.title_number], ['Land use', selected.land_use], ['Tenure', selected.ownership_type], ['Registry office', selected.registration_office]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="tl-muted tl-detail-note"><Info size={15} /> Public records exclude private ownership and credential details.</p>
      <button className="tl-verify-button" onClick={verifyParcel} disabled={verifyBusy}><ScanLine size={16} />{verifyBusy ? 'Checking registry…' : 'Check blockchain record'}</button>
      {verification?.ulpin === selected.ulpin && <div className="tl-verification-result" role="status">{verification.error || <><strong>{verification.status?.replaceAll('_', ' ') || 'Unavailable'}</strong><small>MST: {verification.mst?.replaceAll('_', ' ') || 'Unavailable'}</small><small>{verification.id}</small></>}</div>}
      <Link className="tl-gold-button tl-full-button" to={'/citizen/properties/' + encodeURIComponent(selected.ulpin)}>Authorized record access <ArrowRight size={16} /></Link>
    </motion.aside>}</AnimatePresence>
    <div className="tl-map-control-stack">
      <div className="tl-top-tools tl-glass">
        <button className="tl-top-active" aria-label="Explore" title="Explore" onClick={() => { setPanels(true); setFiltersOpen(true) }}><MapIcon size={16} aria-hidden="true" /></button>
        <button onClick={() => setPanels(v => !v)} aria-label={panels ? 'Hide panels' : 'Show panels'} title={panels ? 'Hide panels' : 'Show panels'}>{panels ? <PanelLeftClose size={16} aria-hidden="true" /> : <PanelLeftOpen size={16} aria-hidden="true" />}</button>
      </div>
      <AnimatePresence initial={false}>
        {controlsOpen && <motion.div className="tl-map-control-slide" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: .22 }}>
          <div id="map-control-options" className="tl-map-tools tl-glass" role="group" aria-label="Map controls">
            {controls.map(c => <button key={c.label} aria-label={c.label} title={c.label} disabled={!map && c.label !== 'Map layers'} className={c.active ? 'selected' : ''} onClick={c.action}>{c.icon ? <c.icon size={19} /> : c.text}</button>)}
          </div>
        </motion.div>}
      </AnimatePresence>
      <button type="button" className="tl-glass tl-map-more" aria-label="Map controls menu" aria-expanded={controlsOpen} aria-controls={controlsOpen ? 'map-control-options' : undefined} onClick={() => {
        setControlsOpen(!controlsOpen);
        if (controlsOpen) setLayersOpen(false);
      }}><Ellipsis size={21} aria-hidden="true" /></button>
      {layersOpen && <motion.div className="tl-glass tl-layer-menu" {...buttonMotion}><strong>Map layers</strong>{[['3D buildings', buildings, setBuildings], ['Parcel boundaries', showParcels, setShowParcels], ['Satellite imagery', satellite, setSatellite]].map(([label, value, set]) => <label key={label}>{label}<input type="checkbox" checked={value} onChange={e => set(e.target.checked)} /></label>)}</motion.div>}
    </div>
    {panels && <div className="tl-map-bottom tl-glass"><span><i className="tl-legend-dot gold" /> Verified</span><span><i className="tl-legend-dot amber" /> Review</span><span><i className="tl-legend-dot rose" /> Restricted</span><span className="tl-bottom-count">{loading ? 'Loading' : parcels.length + ' registry parcels'} · Demo records</span></div>}
    <div className="tl-attribution">© OpenStreetMap · OpenFreeMap {satellite ? '· Esri' : ''}</div>
    {(mapStatus === 'limited' || notice) && <div className="tl-map-message tl-glass" role="status">{notice || 'Basemap unavailable. Parcel boundaries are shown where available.'}<button onClick={() => { setNotice(''); setMapRetry(v => v + 1) }}>{notice ? 'Dismiss' : 'Retry'}</button></div>}
  </main>;
}
export default ExplorerPage;
