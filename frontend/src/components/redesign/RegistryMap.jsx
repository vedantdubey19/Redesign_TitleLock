import React, { useRef, useEffect, useState } from 'react';
import maplibregl from 'maplibre-gl';
const CENTER = [77.504, 28.4744];
const STYLE = "/map-assets/styles/liberty";
const EMPTY = {version:8, sources:{}, layers:[{id:'base', type:'background', paint:{'background-color':'#161616'}}]};
const isReduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const statusColor = status => /^(VERIFIED|CLEAR)$/.test(status || "") ? '#f0ce8d' : /FROZEN|DISPUTED|HIGH_RISK/.test(status || "") ? '#e48375' : '#d8a65d';
function recolor(style, light) {
  for (const layer of style.layers || []) {
    const id = (layer.id+' '+(layer['source-layer']||'')).toLowerCase();
    const p = layer.paint ||= {};
    if(layer.type==='background') p['background-color']=light?'#e5e4dc':'#171717';
    if(layer.type==='fill'){
      p['fill-color'] = /water/.test(id)?(light?'#bfdae3':'#182a35'):/park|forest|wood|grass|landcover/.test(id)?(light?'#c8d7c0':'#212121'):/building/.test(id)?(light?'#aead9d':'#8b7857'):/landuse|landcover/.test(id)?(light?'#deddd2':'#222222'):(light?'#e2e1da':'#242424');
    }
    if(layer.type==='line' && /road|transport|bridge|tunnel|highway|motorway/.test(id)) p['line-color']=/motorway|trunk|primary/.test(id)?(light?'#c1ad89':'#9b8865'):(light?'#c9c8bc':'#494949');
    if(layer.type==='line' && /boundary/.test(id)) p['line-color']=light?'#a5afa9':'#575757';
    if(layer.type==='symbol'){
      p['text-color']=light?'#4b514c':'#d0c9b8';p['text-halo-color']=light?'#efeee7':'#191919';p['text-halo-width']=1.3;
    }
    if(layer.type==='fill-extrusion') {
      p['fill-extrusion-color']=light?'#b3a17c':'#e6c88e';
    }
  }
  const foot=style.layers.find(l=>l.type==='fill'&&l.source&&/building/.test(l['source-layer']||''));
  const native=style.layers.some(l=>l.type==='fill-extrusion'&&/building/.test(l['source-layer']||l.id));
  if(foot&&!native) {
    const idx=style.layers.findIndex(l=>l.type==='symbol');
    style.layers.splice(idx<0?style.layers.length:idx,0,{id:'tl-buildings',type:'fill-extrusion',source:foot.source,'source-layer':foot['source-layer'],minzoom:13,paint:{'fill-extrusion-color':light?'#bea987':'#e9cc93','fill-extrusion-height':['coalesce',['to-number',['get','render_height']],['to-number',['get','height']],8],'fill-extrusion-base':['coalesce',['to-number',['get','render_min_height']],0],'fill-extrusion-opacity':0.85}});
  }
  return style;
}
function collection(parcels, selected){
  return {type:'FeatureCollection',features:parcels.filter(p=>Array.isArray(p.boundary)&&p.boundary.length>=3&&p.boundary.every(a=>Array.isArray(a)&&Number.isFinite(a[0])&&Number.isFinite(a[1]))).map(p=>{
    const ring=p.boundary.map(a=>[a[0],a[1]]);if(ring[0][0]!==ring.at(-1)[0]||ring[0][1]!==ring.at(-1)[1])ring.push(ring[0]);
    return {type:'Feature',properties:{ulpin:p.ulpin,color:statusColor(p.title_status),selected:Number(selected===p.ulpin)},geometry:{type:'Polygon',coordinates:[ring]}};
  })};
}
function addParcels(map,data){
  const source=map.getSource('tl-parcels');
  if(source){source.setData(data);return;}
  map.addSource('tl-parcels',{type:'geojson',data});
  map.addLayer({id:'tl-parcel-fill',type:'fill',source:'tl-parcels',paint:{'fill-color':['get','color'],'fill-opacity':['case',['==',['get','selected'],1],0.65,0.24]}});
  map.addLayer({id:'tl-parcel-outline',type:'line',source:'tl-parcels',paint:{'line-color':['case',['==',['get','selected'],1],'#fff2b9',['get','color']],'line-width':['case',['==',['get','selected'],1],4,2],'line-opacity':0.95}});
}
export function RegistryMap({parcels, selected, onSelect, onReady, onStatus, view3d, light, satellite, buildings, showParcels, resetSignal, retrySignal}){
  const host=useRef(null), mapRef=useRef(null), styleRef=useRef(null), current=useRef({}), initialFit=useRef(false);
  const [loaded,setLoaded]=useState(false);
  current.current={parcels,selected,onSelect,onReady,onStatus,view3d,buildings,showParcels,satellite};
  const data=()=>collection(current.current.showParcels ? current.current.parcels:[],current.current.selected?.ulpin);
  function fit(map,items,animated=true){
    const bounds=new maplibregl.LngLatBounds();
    for(const p of items) for(const point of p.boundary||[]) if(Number.isFinite(point[0])&&Number.isFinite(point[1]))bounds.extend(point);
    const duration=animated&&!isReduce()?800:0;
    if(bounds.isEmpty())map.easeTo({center:CENTER,zoom:14,pitch:current.current.view3d?48:0,bearing:-15,duration});
    else map.fitBounds(bounds,{padding:{top:120,left:window.innerWidth>900?350:40,right:70,bottom:100},maxZoom:15.8,pitch:current.current.view3d?48:0,bearing:-15,duration});
  }
  function apply(map){
    if(map.getSource('tl-parcels'))map.getSource('tl-parcels').setData(data());
    if(!map.isStyleLoaded() && !map.getSource('tl-parcels'))return;
    addParcels(map,data());
    for(const l of map.getStyle().layers||[])if(l.type==='fill-extrusion')map.setLayoutProperty(l.id,'visibility',current.current.buildings&&current.current.view3d?'visible':'none');
    if(!map.getSource('tl-satellite')){
      map.addSource('tl-satellite',{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:19,attribution:'Imagery © Esri'});
      map.addLayer({id:'tl-satellite',type:'raster',source:'tl-satellite',layout:{visibility:current.current.satellite?'visible':'none'}},'tl-parcel-fill');
    }
    map.setLayoutProperty('tl-satellite','visibility',current.current.satellite?'visible':'none');
  }
  useEffect(()=>{
    if(!host.current)return;
    let map;
    try {map=new maplibregl.Map({container:host.current,style:EMPTY,center:CENTER,zoom:14.5,pitch:current.current.view3d?48:0,bearing:-15,maxPitch:65,maxZoom:19,attributionControl:false});}
    catch {current.current.onStatus('unavailable');return;}
    mapRef.current=map;
    map.addControl(new maplibregl.ScaleControl({unit:'metric',maxWidth:100}),'bottom-right');
    map.on('load',()=>{setLoaded(true);apply(map);current.current.onReady(map);});
    map.on('style.load',()=>{apply(map);});
    map.on('idle',()=>{if(!map.getSource('tl-parcels'))apply(map);});
    map.on('error',e=>{if(e?.sourceId==='openmaptiles'||String(e?.error?.message||'').includes('map-assets'))current.current.onStatus('limited');});
    map.on('click',e=>{if(!map.getLayer('tl-parcel-fill'))return;const f=map.queryRenderedFeatures(e.point,{layers:['tl-parcel-fill']})[0];if(f){const found=current.current.parcels.find(p=>p.ulpin===f.properties.ulpin);if(found)current.current.onSelect(found);}});
    map.on('mousemove',e=>{if(map.getLayer('tl-parcel-fill'))map.getCanvas().style.cursor=map.queryRenderedFeatures(e.point,{layers:['tl-parcel-fill']}).length?'pointer':'';});
    return()=>{map.remove();mapRef.current=null;};
  },[]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!loaded)return;
    const controller=new AbortController();let alive=true;
    current.current.onStatus('loading');
    const timeout=setTimeout(()=>controller.abort(),12000);
    (async()=>{try{
      let style=styleRef.current;
      if(!style){let res=await fetch(STYLE,{signal:controller.signal});if(!res.ok||!res.headers.get('content-type')?.includes('json'))res=await fetch('https://tiles.openfreemap.org/styles/liberty',{signal:controller.signal});if(!res.ok)throw Error('Map provider unavailable');style=await res.json();styleRef.current=style;}
      if(!alive)return;
      map.setStyle(recolor(structuredClone(style),light));
      current.current.onStatus('ready');
    }catch{if(alive)current.current.onStatus('limited');}finally{clearTimeout(timeout);}})();
    return()=>{alive=false;controller.abort();clearTimeout(timeout);};
  },[loaded,light,retrySignal]);
  useEffect(()=>{const map=mapRef.current;if(!map||!loaded)return;
    apply(map);
    if(parcels.length&&!initialFit.current){initialFit.current=true;fit(map,parcels,false);}
  },[parcels,selected,loaded,buildings,showParcels,satellite,view3d]);
  useEffect(()=>{const map=mapRef.current;if(map&&loaded)map.easeTo({pitch:view3d?48:0,duration:isReduce()?0:450});},[view3d,loaded]);
  useEffect(()=>{const map=mapRef.current;if(!map||!loaded||!selected?.boundary?.length)return;
    const bounds=new maplibregl.LngLatBounds();selected.boundary.forEach(p=>bounds.extend(p));
    map.fitBounds(bounds,{padding:{top:100,left:window.innerWidth>900?360:24,right:window.innerWidth>900?350:24,bottom:100},maxZoom:17.3,duration:isReduce()?0:750,pitch:view3d?48:0});
  },[selected?.ulpin,loaded]);
  useEffect(()=>{if(resetSignal&&mapRef.current&&loaded)fit(mapRef.current,current.current.parcels);},[resetSignal]);
  return <div className="tl-map-host" ref={host} aria-label="Interactive land parcel map"/>;
}
