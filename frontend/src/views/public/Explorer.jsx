import React, {useState,useEffect,useMemo,useCallback} from 'react';
import { Link, useNavigate,useParams,useSearchParams } from 'react-router-dom';
import { AnimatePresence,motion } from 'framer-motion';
import { Home,FileText,ArrowRightLeft,Map as MapIcon,Search,SlidersHorizontal,ChevronDown,ChevronLeft,ChevronRight,PanelLeftClose,PanelLeftOpen,UserRound,ArrowUpRight,Layers,Plus,Minus,Compass,LocateFixed,RotateCcw,Sun,Moon,ShieldCheck,X,MapPin,Info,Building2,RefreshCw,Check,HelpCircle,ArrowRight,ScanLine } from 'lucide-react';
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
  const [is3d,set3d]=useState(true),[light,setLight]=useState(false),[satellite,setSatellite]=useState(false),[buildings,setBuildings]=useState(true),[showParcels,setShowParcels]=useState(true);
  const [panels,setPanels]=useState(true),[navOpen,setNavOpen]=useState(true),[filtersOpen,setFiltersOpen]=useState(true),[layersOpen,setLayersOpen]=useState(false),[officialOpen,setOfficialOpen]=useState(false);
  const [verification,setVerification]=useState(null),[verifyBusy,setVerifyBusy]=useState(false);
  const [selected,setSelected]=useState(null),[map,setMap]=useState(null),[mapStatus,setMapStatus]=useState('loading'),[reset,setReset]=useState(0),[notice,setNotice]=useState('');
  const maxArea=Math.max(100,...parcels.map(p=>Number(p.area_sqm)||0));
  const types=useMemo(()=>[...new Set(parcels.map(p=>p.land_use).filter(Boolean))].sort(),[parcels]);
  const filtered=useMemo(()=>parcels.filter(p=>[p.ulpin,p.survey_number,p.locality,p.district,p.state,p.registration_office].join(' ').toLowerCase().includes(query.toLowerCase().trim())&&(status==='All'||statusGroup(p)===status)&&(landUse==='All'||p.land_use===landUse)&&(area===null||Number(p.area_sqm||0)<=area)),[parcels,query,status,landUse,area]);
  const target=ulpin||params.get('ulpin');
  useEffect(()=>{if(target&&parcels.length){const p=parcels.find(p=>p.ulpin?.toLowerCase()===target.toLowerCase());if(p)setSelected(p);}},[target,parcels]);
  useEffect(()=>{document.body.classList.add('public-map-page');return()=>document.body.classList.remove('public-map-page');},[]);
  const select=useCallback(p=>{setSelected(p);setParams({ulpin:p.ulpin},{replace:true});},[setParams]);
  const close=useCallback(()=>{setSelected(null);if(ulpin)nav('/',{replace:true});else setParams({},{replace:true});},[ulpin,nav,setParams]);
  useEffect(()=>{const listener=e=>{if(e.key==='Escape'){close();setLayersOpen(false);setOfficialOpen(false);}};window.addEventListener('keydown',listener);return()=>window.removeEventListener('keydown',listener)},[close]);
  useEffect(()=>{setVerification(null);setVerifyBusy(false)},[selected?.ulpin]);
  async function verifyParcel(){
    const id=selected?.ulpin;if(!id)return;setVerifyBusy(true);
    try {const v=await parcelService.verification(id,'');setVerification({ulpin:id,status:v.blockchain_record,mst:v.mst_verification,id:v.verification_id});}
    catch(e){setVerification({ulpin:id,error:e.message||'Verification unavailable'});}
    finally{setVerifyBusy(false);}
  }
  const locate=()=>{if(!navigator.geolocation){setNotice('Location is not available on this device.');return;}navigator.geolocation.getCurrentPosition(p=>{map?.flyTo({center:[p.coords.longitude,p.coords.latitude],zoom:14});setNotice('Map centered on your location.');},()=>setNotice('Location permission was unavailable.'));};
  const controls=[{icon:Layers,label:'Map layers',action:()=>setLayersOpen(v=>!v),active:layersOpen},{icon:LocateFixed,label:'My location',action:locate},{icon:RotateCcw,label:'Reset view',action:()=>setReset(v=>v+1)},{icon:Compass,label:'Reset north',action:()=>map?.easeTo({bearing:0,duration:400})},{label:is3d?'Switch to 2D':'Switch to 3D',text:is3d?'2D':'3D',action:()=>set3d(v=>!v)},{icon:Plus,label:'Zoom in',action:()=>map?.zoomIn()},{icon:Minus,label:'Zoom out',action:()=>map?.zoomOut()}];
  function clearFilters(){setQuery('');setStatus('All');setLandUse('All');setArea(null);}
  return <main className={'tl-explorer'+(light?' tl-map-light':'')}>
    <div className="tl-map-backdrop"/>
    <RegistryMap parcels={filtered} selected={selected} onSelect={select} onReady={setMap} onStatus={setMapStatus} view3d={is3d} light={light} satellite={satellite} buildings={buildings} showParcels={showParcels} resetSignal={reset} retrySignal={mapRetry}/>
    {mapStatus==='unavailable'&&<div className="tl-map-unavailable"><span>Interactive map unavailable on this device.</span><small>Search registry records using the explorer.</small></div>}
    <div className="tl-map-vignette"/>
    <motion.header className="tl-map-top" initial={{opacity:0,y:-10}} animate={{opacity:1,y:0}}>
      <div className="tl-top-tools tl-glass">
        <button className="tl-top-active" onClick={()=>{setPanels(true);setFiltersOpen(true)}}><MapIcon size={16}/> <span>Explore</span></button>
        <Link to="/how-it-works"><HelpCircle size={16}/><span>Guide</span></Link>
        <button onClick={()=>{setPanels(true);setFiltersOpen(true);if(selected)verifyParcel();else setNotice("Select a parcel to check its blockchain record.");}}><ShieldCheck size={16}/><span>Verification</span></button>
        <button onClick={()=>setLight(v=>!v)} title="Switch map theme" aria-label="Switch map theme">{light?<Moon size={17}/>:<Sun size={17}/>}</button>
        <button onClick={()=>setPanels(v=>!v)} title={panels?'Hide panels':'Show panels'}>{panels?<PanelLeftClose size={16}/>:<PanelLeftOpen size={16}/>}<span>{panels?'Hide panels':'Show panels'}</span></button>
      </div>
      <div className="tl-map-account">
        <button className="tl-glass tl-official" onClick={()=>setOfficialOpen(v=>!v)}>Officials <ChevronDown size={14}/></button>
        <Link className="tl-gold-button" to={isCitizen?'/citizen/dashboard':'/citizen/login'}><UserRound size={16}/><span>{isCitizen?'Citizen dashboard':'Citizen login'}</span><ArrowUpRight size={15}/></Link>
        <AnimatePresence>{officialOpen&&<motion.div className="tl-glass tl-official-menu" {...buttonMotion}>
          <Link to="/auth/registrar">Registrar portal <ArrowRight size={14}/></Link><Link to="/auth/auditor">Auditor portal <ArrowRight size={14}/></Link><Link to="/auth/bank">Bank portal <ArrowRight size={14}/></Link>
        </motion.div>}</AnimatePresence>
      </div>
    </motion.header>
    <AnimatePresence>{panels&&<motion.div className="tl-left-stack" {...buttonMotion}>
      <section className="tl-glass tl-map-nav">
        <div className="tl-map-brand-row">
          <Link to="/"><Brand subtitle="LAND RECORDS & TITLES"/></Link>
          {isCitizen && <button className="tl-icon-btn" onClick={()=>setNavOpen(v=>!v)} aria-expanded={navOpen} aria-label={navOpen?'Collapse navigation':'Expand navigation'}>{navOpen?<ChevronLeft size={18}/>:<ChevronRight size={18}/>}</button>}
        </div>
        {isCitizen && <AnimatePresence initial={false}>{navOpen&&<motion.nav initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}} className="tl-map-links">
          <Link to="/" className="tl-nav-active"><Home size={18}/>Dashboard</Link>
          <Link to="/citizen/my-properties"><FileText size={18}/>My Properties<ChevronRight size={13}/></Link>
          <Link to="/citizen/transfers"><ArrowRightLeft size={18}/>Transactions<ChevronRight size={13}/></Link>
          <Link to="/explore"><MapIcon size={18}/>Parcel Explorer</Link>
        </motion.nav>}</AnimatePresence>}
      </section>
      <section className="tl-glass tl-explore-card">
        <div className="tl-explore-eyebrow"><MapPin size={14}/> <span>GAUTAM BUDDHA NAGAR, UP</span></div>
        <h1>Explore land.<br/><span>Verify titles.</span></h1>
        <p className="tl-muted">Search cadastral records and discover the status of registered parcels.</p>
        <form className="tl-map-search" onSubmit={e=>{e.preventDefault();if(filtered.length===1)select(filtered[0]);}}>
          <Search size={18}/><input aria-label="Search land parcels" value={query} onChange={e=>setQuery(e.target.value)} placeholder="ULPIN, survey number, locality"/>{query&&<button type="button" onClick={()=>setQuery('')} aria-label="Clear search"><X size={15}/></button>}
        </form>
        <div className="tl-filter-heading"><button onClick={()=>setFiltersOpen(v=>!v)}><SlidersHorizontal size={15}/> Filters <ChevronDown size={14} className={filtersOpen?'':'tl-rotate'}/></button><button className="tl-reset-text" onClick={clearFilters}>Reset</button></div>
        {filtersOpen&&<div className="tl-filters">
          <span className="tl-label">TITLE STATUS</span><div className="tl-chip-group">{['All','Verified','Under review','Restricted'].map(s=><button key={s} className={'tl-chip '+(status===s?'selected':'')} onClick={()=>setStatus(s)}>{s!=='All'&&<i style={{background:s==='Verified'?'#e9c58c':s==='Restricted'?'#e48375':'#d8a65d'}}/>}{s}</button>)}</div>
          {types.length>0&&<><label className="tl-label" htmlFor="tl-land-use">LAND USE</label><select id="tl-land-use" className="tl-select" value={landUse} onChange={e=>setLandUse(e.target.value)}><option value="All">All land uses</option>{types.map(t=><option key={t}>{t}</option>)}</select></>}
          {parcels.length>0&&<><div className="tl-range-label"><span className="tl-label">MAX. LAND AREA</span><span>{area===null?'Any':area.toLocaleString()+' m²'}</span></div><input className="tl-range" type="range" min={0} max={maxArea} step={1} value={area??maxArea} onChange={e=>setArea(+e.target.value===maxArea?null:+e.target.value)} aria-label="Maximum land area"/></>}
        </div>}
        <div className="tl-result-heading"><span>{loading?'Loading records…':error?'Registry unavailable':filtered.length+' parcels found'}</span>{error?<button onClick={()=>setRetry(v=>v+1)}><RefreshCw size={14}/> Retry</button>:<span className="tl-live-dot"><i/>{data?'Registry connected':'Registry'}</span>}</div>
        {error&&<p className="tl-muted" role="alert">Check the Flask API connection and retry.</p>}
        <div className="tl-results">{filtered.slice(0,100).map(p=><button key={p.ulpin} onClick={()=>select(p)} className={'tl-result '+(selected?.ulpin===p.ulpin?'selected':'')}><span className="tl-parcel-icon" style={{color:statusColor(p.title_status)}}><MapPin size={16}/></span><span><strong>{p.ulpin}</strong><small>{p.locality||p.registration_office||p.district||'Cadastral record'} · {p.area_sqm??'—'} m²</small></span><ChevronRight size={15}/></button>)}</div>
        {!loading&&!error&&filtered.length===0&&<p className="tl-muted">No matching registered parcels.</p>}
      </section>
    </motion.div>}</AnimatePresence>
    <AnimatePresence>{panels&&selected&&<motion.aside className="tl-glass tl-detail" initial={{opacity:0,x:24}} animate={{opacity:1,x:0}} exit={{opacity:0,x:24}}>
      <div className="tl-detail-top"><span className="tl-detail-status" style={{color:statusColor(selected.title_status)}}><ShieldCheck size={15}/>{selected.title_status||'Status unavailable'}</span><button className="tl-icon-btn" onClick={close} aria-label="Close parcel details"><X size={20}/></button></div>
      <h2>{selected.ulpin}</h2><p className="tl-muted">{[selected.locality,selected.district,selected.state].filter(Boolean).join(', ')||selected.registration_office}</p>
      <div className="tl-area"><span>Registered area</span><strong>{selected.area_sqm??'—'} <small>m²</small></strong></div>
      <dl>{[['Survey number',selected.survey_number],['Title number',selected.title_number],['Land use',selected.land_use],['Tenure',selected.ownership_type],['Registry office',selected.registration_office]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="tl-muted tl-detail-note"><Info size={15}/> Public records exclude private ownership and credential details.</p>
      <button className="tl-verify-button" onClick={verifyParcel} disabled={verifyBusy}><ScanLine size={16}/>{verifyBusy?'Checking registry…':'Check blockchain record'}</button>
      {verification?.ulpin===selected.ulpin&&<div className="tl-verification-result" role="status">{verification.error||<><strong>{verification.status?.replaceAll('_',' ')||'Unavailable'}</strong><small>MST: {verification.mst?.replaceAll('_',' ')||'Unavailable'}</small><small>{verification.id}</small></>}</div>}
      <Link className="tl-gold-button tl-full-button" to={'/citizen/properties/'+encodeURIComponent(selected.ulpin)}>Authorized record access <ArrowRight size={16}/></Link>
    </motion.aside>}</AnimatePresence>
    {layersOpen&&<motion.div className="tl-glass tl-layer-menu" {...buttonMotion}><strong>Map layers</strong>{[['3D buildings',buildings,setBuildings],['Parcel boundaries',showParcels,setShowParcels],['Satellite imagery',satellite,setSatellite]].map(([label,value,set])=><label key={label}>{label}<input type="checkbox" checked={value} onChange={e=>set(e.target.checked)}/></label>)}</motion.div>}
    <div className="tl-map-tools tl-glass" aria-label="Map controls">{controls.map(c=><button key={c.label} aria-label={c.label} title={c.label} disabled={!map&& !['Map layers'].includes(c.label)} className={c.active?'selected':''} onClick={c.action}>{c.icon?<c.icon size={19}/>:c.text}</button>)}</div>
    {panels&&<div className="tl-map-bottom tl-glass"><span><i className="tl-legend-dot gold"/> Verified</span><span><i className="tl-legend-dot amber"/> Review</span><span><i className="tl-legend-dot rose"/> Restricted</span><span className="tl-bottom-count">{loading?'Loading':parcels.length+' registry parcels'} · Demo records</span></div>}
    <div className="tl-attribution">© OpenStreetMap · OpenFreeMap {satellite?'· Esri':''}</div>
    {(mapStatus==='limited'||notice)&&<div className="tl-map-message tl-glass" role="status">{notice||'Basemap unavailable. Parcel boundaries are shown where available.'}<button onClick={()=>{setNotice('');setMapRetry(v=>v+1)}}>{notice?'Dismiss':'Retry'}</button></div>}
  </main>;
}
export default ExplorerPage;
