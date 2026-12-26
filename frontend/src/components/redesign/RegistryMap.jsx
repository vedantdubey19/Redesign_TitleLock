import React, { useRef, useEffect, useState } from 'react';
import maplibregl from 'maplibre-gl';
const CENTER = [77.504, 28.4744];
const GLOBE_CENTER = [72, 20];
const GLOBE_ZOOM = 1.65;
const GLOBE_SKY = {
  'sky-color': '#bfd7ea',
  'sky-horizon-blend': 0.45,
  'horizon-color': '#eaf1f6',
  'horizon-fog-blend': 0.25,
  'fog-color': '#e7eef4',
  'fog-ground-blend': 0.04,
  'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.65, 5, 0.35, 8.5, 0]
};
const STYLE = "/map-data/liberty.json";
const STYLE_FALLBACK = "/map-assets/styles/liberty";
const getOrigin = () => (typeof window !== 'undefined' ? window.location.origin : '');
const makeEmpty = () => {
  const origin = getOrigin();
  return {
    version: 8,
    projection: { type: 'globe' },
    sky: GLOBE_SKY,
    sources: {
      ne2_boot: {
        type: 'raster',
        tiles: [`${origin}/map-data/cache/natural_earth/ne2sr/{z}/{x}/{y}.png`],
        tileSize: 256,
        maxzoom: 2
      }
    },
    layers: [
      { id: 'base', type: 'background', paint: { 'background-color': '#93c1dc' } },
      { id: 'natural_earth_boot', type: 'raster', source: 'ne2_boot', paint: { 'raster-opacity': 0.92 } }
    ]
  };
};
const isReduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const statusColor = status => /^(VERIFIED|CLEAR)$/.test(status || "") ? '#f0ce8d' : /FROZEN|DISPUTED|HIGH_RISK/.test(status || "") ? '#e48375' : '#d8a65d';
function tileXY(lng, lat, z) {
  const n = 1 << z;
  const x = Math.max(0, Math.min(n - 1, Math.floor(((lng + 180) / 360) * n)));
  const rad = Math.max(-85, Math.min(85, lat)) * (Math.PI / 180);
  const y = Math.max(0, Math.min(n - 1, Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n)));
  return [x, y];
}
function prefetchCorridor(lng, lat) {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
  const seen = new Set();
  const add = (z, x, y) => {
    const n = 1 << z;
    if (x < 0 || y < 0 || x >= n || y >= n) return;
    const url = `https://tiles.openfreemap.org/planet/20261220_080001_pt/${z}/${x}/${y}.pbf`;
    if (seen.has(url)) return;
    seen.add(url);
    fetch(url, { mode: 'cors' }).catch(() => {});
  };
  for (const z of [3, 5, 7, 9, 11, 13]) {
    const [x, y] = tileXY(lng, lat, z);
    add(z, x, y);
  }
  const [x14, y14] = tileXY(lng, lat, 14);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      add(14, x14 + dx, y14 + dy);
    }
  }
}
function recolor(rawStyle) {
  const origin = getOrigin();
  const style = structuredClone(rawStyle);
  style.projection = { type: 'globe' };
  style.sky = GLOBE_SKY;
  style.sprite = `${origin}/map-data/cache/sprites/ofm_f384/ofm`;
  style.glyphs = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  style.sources = style.sources || {};
  style.sources.ne2_boot = {
    type: 'raster',
    tiles: [`${origin}/map-data/cache/natural_earth/ne2sr/{z}/{x}/{y}.png`],
    tileSize: 256,
    maxzoom: 2
  };
  style.sources.ne2_shaded = {
    type: 'raster',
    tiles: ['https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png'],
    tileSize: 256,
    maxzoom: 6
  };
  if (style.sources.openmaptiles) {
    style.sources.openmaptiles = {
      type: 'vector',
      tiles: ['https://tiles.openfreemap.org/planet/20261220_080001_pt/{z}/{x}/{y}.pbf'],
      minzoom: 0,
      maxzoom: 14,
      bounds: [-180, -85.05113, 180, 85.05113],
      attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'
    };
  }
  for (const layer of style.layers || []) {
    const id = (layer.id+' '+(layer['source-layer']||'')).toLowerCase();
    const p = layer.paint ||= {};
    if(layer.type==='background') p['background-color']=['interpolate',['linear'],['zoom'],3,'#98c5df',5,'#e5e4dc'];
    if(layer.type==='raster' && id.includes('natural_earth')) p['raster-opacity']=['interpolate',['linear'],['zoom'],0,0.9,4.5,0.6,6.5,0.1];
    if(layer.type==='fill'){
      p['fill-color'] = /water/.test(id)?['interpolate',['linear'],['zoom'],1,'#84b7d6',6,'#a4cce1',10,'#bfdae3']:/park|forest|wood|grass|landcover/.test(id)?'#c8d7c0':/building/.test(id)?'#aead9d':/landuse|landcover/.test(id)?'#deddd2':'#e2e1da';
    }
    if(layer.type==='line' && /road|transport|bridge|tunnel|highway|motorway/.test(id)) p['line-color']=/motorway|trunk|primary/.test(id)?'#c1ad89':'#c9c8bc';
    if(layer.type==='line' && /boundary/.test(id)) p['line-color']=['interpolate',['linear'],['zoom'],3,'#7f8e88',6,'#a5afa9'];
    if(layer.type==='symbol'){
      p['text-color']='#4b514c';p['text-halo-color']='#efeee7';p['text-halo-width']=1.3;
    }
    if(layer.type==='fill-extrusion') {
      p['fill-extrusion-color']='#b3a17c';
    }
  }
  const bootIdx = (style.layers || []).findIndex(l => l.id === 'background');
  if (bootIdx >= 0) {
    style.layers.splice(bootIdx + 1, 0, {
      id: 'natural_earth_boot',
      type: 'raster',
      source: 'ne2_boot',
      maxzoom: 4,
      paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.92, 3.2, 0.85, 4, 0] }
    });
  }
  const foot=style.layers.find(l=>l.type==='fill'&&l.source&&/building/.test(l['source-layer']||''));
  const native=style.layers.some(l=>l.type==='fill-extrusion'&&/building/.test(l['source-layer']||l.id));
  if(foot&&!native) {
    const idx=style.layers.findIndex(l=>l.type==='symbol');
    style.layers.splice(idx<0?style.layers.length:idx,0,{id:'tl-buildings',type:'fill-extrusion',source:foot.source,'source-layer':foot['source-layer'],minzoom:13,paint:{'fill-extrusion-color':'#bea987','fill-extrusion-height':['coalesce',['to-number',['get','render_height']],['to-number',['get','height']],8],'fill-extrusion-base':['coalesce',['to-number',['get','render_min_height']],0],'fill-extrusion-opacity':0.85}});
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
export function RegistryMap({parcels, selected, onSelect, onReady, onStatus, view3d, satellite, buildings, showParcels, resetSignal, retrySignal, skipIntro=false, userLocation=null, onLocationFound, onLocationUnavailable}){
  const host=useRef(null), mapRef=useRef(null), styleRef=useRef(null), current=useRef({}), initialFit=useRef(false);
  const introDone=useRef(Boolean(skipIntro)), introCancelled=useRef(false), isFlyingRef=useRef(false), userMarkerRef=useRef(null), prevView3d=useRef(view3d), fallbackFitNeeded=useRef(false), styleReadyRef=useRef(false);
  const [loaded,setLoaded]=useState(false);
  current.current={parcels,selected,onSelect,onReady,onStatus,view3d,buildings,showParcels,satellite,onLocationFound,onLocationUnavailable};
  const data=()=>collection(current.current.showParcels ? current.current.parcels:[],current.current.selected?.ulpin);
  function fit(map,items,animated=true,customDuration){
    const bounds=new maplibregl.LngLatBounds();
    for(const p of items) for(const point of p.boundary||[]) if(Number.isFinite(point[0])&&Number.isFinite(point[1]))bounds.extend(point);
    const duration=animated&&!isReduce()?(customDuration??800):0;
    if(bounds.isEmpty())map.flyTo({center:CENTER,zoom:14,pitch:current.current.view3d?48:0,bearing:-15,curve:1.15,duration,essential:true});
    else map.fitBounds(bounds,{padding:{top:120,left:window.innerWidth>900?350:40,right:70,bottom:100},maxZoom:15.8,pitch:current.current.view3d?48:0,bearing:-15,duration});
  }
  function upsertUserMarker(map,lngLat){
    if(!map||!lngLat)return;
    if(!userMarkerRef.current){
      const el=document.createElement('div');
      el.className='tl-user-marker';
      el.setAttribute('aria-label','Your current device location');
      const dot=document.createElement('span');
      dot.className='tl-user-marker-dot';
      el.appendChild(dot);
      userMarkerRef.current=new maplibregl.Marker({element:el,anchor:'center'}).setLngLat(lngLat).addTo(map);
    }else{
      userMarkerRef.current.setLngLat(lngLat);
    }
  }
  function flyToDevice(map,lng,lat,accuracy){
    if(isReduce()){
      upsertUserMarker(map,[lng,lat]);
      map.jumpTo({center:[lng,lat],zoom:15.2,pitch:current.current.view3d?48:0,bearing:-14});
      current.current.onLocationFound?.({lng,lat,accuracy});
      return;
    }
    isFlyingRef.current=true;
    apply(map);
    map.flyTo({
      center:[lng,lat],
      zoom:14.8,
      pitch:0,
      bearing:0,
      curve:1.08,
      duration:2050,
      essential:true
    });
    map.once('moveend',()=>{
      isFlyingRef.current=false;
      if(!mapRef.current)return;
      upsertUserMarker(map,[lng,lat]);
      apply(map);
      if(!introCancelled.current&&!current.current.selected){
        current.current.onLocationFound?.({lng,lat,accuracy});
        if(current.current.view3d){
          map.easeTo({pitch:48,bearing:-14,zoom:15.2,duration:550,essential:true});
        }
      }
    });
  }
  function apply(map){
    if(map.getSource('tl-parcels'))map.getSource('tl-parcels').setData(data());
    if(!map.isStyleLoaded() && !map.getSource('tl-parcels'))return;
    addParcels(map,data());
    const show3d=!isFlyingRef.current&&current.current.buildings&&current.current.view3d;
    for(const l of map.getStyle().layers||[])if(l.type==='fill-extrusion')map.setLayoutProperty(l.id,'visibility',show3d?'visible':'none');
    if(!map.getSource('tl-satellite')){
      map.addSource('tl-satellite',{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:19,attribution:'Imagery © Esri'});
      map.addLayer({id:'tl-satellite',type:'raster',source:'tl-satellite',layout:{visibility:current.current.satellite?'visible':'none'}},'tl-parcel-fill');
    }
    map.setLayoutProperty('tl-satellite','visibility',current.current.satellite?'visible':'none');
  }
  useEffect(()=>{
    if(!host.current)return;
    let map;
    const startGlobe=!skipIntro&&!isReduce();
    const origin=getOrigin();
    try {
      map=new maplibregl.Map({
        container:host.current,
        style:makeEmpty(),
        center:startGlobe?GLOBE_CENTER:CENTER,
        zoom:startGlobe?GLOBE_ZOOM:14.5,
        pitch:startGlobe?0:(current.current.view3d?48:0),
        bearing:startGlobe?0:-15,
        minZoom:1.2,
        maxPitch:65,
        maxZoom:19,
        fadeDuration:100,
        maxTileCacheSize:512,
        transformRequest:(url)=>{
          if(origin&&url.startsWith('https://tiles.openfreemap.org/planet/20261220_080001_pt/')){
            const m=url.match(/\/planet\/20261220_080001_pt\/([01])\/(\d+)\/(\d+)\.pbf$/);
            if(m)return{url:`${origin}/map-data/cache/planet/20261220_080001_pt/${m[1]}/${m[2]}/${m[3]}.pbf`};
          }
          if(origin&&url.startsWith('https://tiles.openfreemap.org/natural_earth/ne2sr/')){
            const m=url.match(/\/natural_earth\/ne2sr\/([012])\/(\d+)\/(\d+)\.png$/);
            if(m)return{url:`${origin}/map-data/cache/natural_earth/ne2sr/${m[1]}/${m[2]}/${m[3]}.png`};
          }
          if(origin&&url.startsWith('https://tiles.openfreemap.org/fonts/')){
            const m=url.match(/\/fonts\/(Noto%20Sans%20(?:Bold|Italic|Regular))\/(0-255|256-511|2304-2559)\.pbf$/);
            if(m)return{url:`${origin}/map-data/cache/fonts/${m[1]}/${m[2]}.pbf`};
          }
          return{url};
        },
        attributionControl:false
      });
    }
    catch {current.current.onStatus('unavailable');return;}
    mapRef.current=map;
    map.addControl(new maplibregl.ScaleControl({unit:'metric',maxWidth:100}),'bottom-right');
    const cancelIntro=e=>{if(e?.originalEvent){introCancelled.current=true;if(isFlyingRef.current){isFlyingRef.current=false;apply(map);}}};
    map.on('dragstart',cancelIntro);
    map.on('wheel',cancelIntro);
    map.on('touchstart',cancelIntro);
    map.on('load',()=>{setLoaded(true);apply(map);current.current.onReady(map);});
    map.on('style.load',()=>{try{map.setProjection?.({type:'globe'});}catch{}apply(map);});
    map.on('idle',()=>{if(!map.getSource('tl-parcels'))apply(map);});
    map.on('error',e=>{if(e?.sourceId==='openmaptiles'||String(e?.error?.message||'').includes('map-assets'))current.current.onStatus('limited');});
    map.on('click',e=>{if(!map.getLayer('tl-parcel-fill'))return;const f=map.queryRenderedFeatures(e.point,{layers:['tl-parcel-fill']})[0];if(f){const found=current.current.parcels.find(p=>p.ulpin===f.properties.ulpin);if(found)current.current.onSelect(found);}});
    map.on('mousemove',e=>{if(map.getLayer('tl-parcel-fill'))map.getCanvas().style.cursor=map.queryRenderedFeatures(e.point,{layers:['tl-parcel-fill']}).length?'pointer':'';});
    return()=>{userMarkerRef.current?.remove();userMarkerRef.current=null;map.remove();mapRef.current=null;};
  },[]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!loaded)return;
    const controller=new AbortController();let alive=true;
    current.current.onStatus('loading');
    const timeout=setTimeout(()=>controller.abort(),12000);
    (async()=>{try{
      let style=styleRef.current;
      if(!style){
        let res=await fetch(STYLE,{signal:controller.signal});
        if(!res.ok||!res.headers.get('content-type')?.includes('json'))res=await fetch(STYLE_FALLBACK,{signal:controller.signal});
        if(!res.ok||!res.headers.get('content-type')?.includes('json'))res=await fetch('https://tiles.openfreemap.org/styles/liberty',{signal:controller.signal});
        if(!res.ok)throw Error('Map provider unavailable');
        style=await res.json();styleRef.current=style;
      }
      if(!alive)return;
      map.setStyle(recolor(structuredClone(style)));
      current.current.onStatus('ready');
      if(!skipIntro&&!introDone.current&&!introCancelled.current&&!current.current.selected&&!isReduce()){
        map.easeTo({center:[GLOBE_CENTER[0]+8,GLOBE_CENTER[1]+2],zoom:GLOBE_ZOOM,duration:4200,easing:t=>1-Math.pow(1-t,2)});
      }
    }catch{if(alive)current.current.onStatus('limited');}finally{clearTimeout(timeout);styleReadyRef.current=true;}})();
    return()=>{alive=false;controller.abort();clearTimeout(timeout);};
  },[loaded,retrySignal]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!loaded||introDone.current||skipIntro)return;
    let alive=true;
    const mountedAt=performance.now();
    const timers=new Set();
    const scheduleTimer=(fn,ms)=>{const id=setTimeout(()=>{timers.delete(id);fn();},ms);timers.add(id);return id;};
    const minHold=isReduce()?0:850;
    const runWhenRevealed=fn=>{
      const elapsed=performance.now()-mountedAt;
      const wait=Math.max(0,minHold-elapsed);
      const waitStyle=()=>{
        if(!alive)return;
        if(styleReadyRef.current||performance.now()-mountedAt>=1800)fn();
        else scheduleTimer(waitStyle,100);
      };
      if(wait>0)scheduleTimer(waitStyle,wait);
      else waitStyle();
    };
    if(typeof navigator==='undefined'||!navigator.geolocation){
      runWhenRevealed(()=>{
        if(!alive||introCancelled.current||introDone.current||current.current.selected)return;
        introDone.current=true;
        if(current.current.parcels.length)fit(map,current.current.parcels,true,2600);
        else{fallbackFitNeeded.current=true;fit(map,[],true,2600);}
        current.current.onLocationUnavailable?.();
      });
      return()=>{alive=false;timers.forEach(clearTimeout);};
    }
    navigator.geolocation.getCurrentPosition(
      pos=>{
        const coords=[pos.coords.longitude,pos.coords.latitude];
        prefetchCorridor(coords[0],coords[1]);
        runWhenRevealed(()=>{
          if(!alive||introCancelled.current||introDone.current||current.current.selected)return;
          introDone.current=true;
          flyToDevice(map,coords[0],coords[1],pos.coords.accuracy);
        });
      },
      ()=>{
        prefetchCorridor(CENTER[0],CENTER[1]);
        runWhenRevealed(()=>{
          if(!alive||introCancelled.current||introDone.current||current.current.selected)return;
          introDone.current=true;
          isFlyingRef.current=true;
          apply(map);
          if(current.current.parcels.length)fit(map,current.current.parcels,true,2100);
          else{fallbackFitNeeded.current=true;fit(map,[],true,2100);}
          map.once('moveend',()=>{isFlyingRef.current=false;if(mapRef.current){apply(map);current.current.onLocationUnavailable?.();}});
        });
      },
      {enableHighAccuracy:true,timeout:4500,maximumAge:60000}
    );
    return()=>{alive=false;timers.forEach(clearTimeout);};
  },[loaded,skipIntro]);
  useEffect(()=>{
    const map=mapRef.current;
    if(map&&loaded&&userLocation&&Number.isFinite(userLocation.lng)&&Number.isFinite(userLocation.lat)){
      upsertUserMarker(map,[userLocation.lng,userLocation.lat]);
    }
  },[loaded,userLocation?.lng,userLocation?.lat]);
  useEffect(()=>{const map=mapRef.current;if(!map||!loaded)return;
    apply(map);
    if(skipIntro&&parcels.length&&!initialFit.current&&!selected){initialFit.current=true;fit(map,parcels,false);}
    else if(fallbackFitNeeded.current&&parcels.length&&!selected){fallbackFitNeeded.current=false;fit(map,parcels,true,1200);}
  },[parcels,selected,loaded,buildings,showParcels,satellite,view3d,skipIntro]);
  useEffect(()=>{
    if(prevView3d.current===view3d)return;
    prevView3d.current=view3d;
    const map=mapRef.current;
    if(map&&loaded)map.easeTo({pitch:view3d?48:0,duration:isReduce()?0:450});
  },[view3d,loaded]);
  useEffect(()=>{const map=mapRef.current;if(!map||!loaded||!selected?.boundary?.length)return;
    introCancelled.current=true;
    const bounds=new maplibregl.LngLatBounds();selected.boundary.forEach(p=>bounds.extend(p));
    map.fitBounds(bounds,{padding:{top:100,left:window.innerWidth>900?360:24,right:window.innerWidth>900?350:24,bottom:100},maxZoom:17.3,duration:isReduce()?0:750,pitch:view3d?48:0});
  },[selected?.ulpin,loaded]);
  useEffect(()=>{if(resetSignal&&mapRef.current&&loaded)fit(mapRef.current,current.current.parcels);},[resetSignal]);
  return <div className="tl-map-host" ref={host} aria-label="Interactive land parcel map"/>;
}
