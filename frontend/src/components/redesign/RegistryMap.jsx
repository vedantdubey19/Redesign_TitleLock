import React, { useRef, useEffect, useState } from 'react';
import maplibregl from 'maplibre-gl';
const CENTER = [77.504, 28.4744];
const GLOBE_CENTER = [78.5, 22.5];
const GLOBE_ZOOM = 2.2;
const GLOBE_SKY = {
  'sky-color': '#cfe3f5',
  'horizon-color': '#eef3f7',
  'fog-color': '#f5f3ef',
  'sky-horizon-blend': 0.6,
  'horizon-fog-blend': 0.6,
  'fog-ground-blend': 0.2,
  'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 10, 0]
};
const isReduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const statusColor = status => /^(VERIFIED|CLEAR)$/.test(status || "") ? '#f0ce8d' : /FROZEN|DISPUTED|HIGH_RISK/.test(status || "") ? '#e48375' : '#d8a65d';
const getOrigin = () => (typeof window !== 'undefined' ? window.location.origin : '');
const roadWidth = (a, b) => [
  'interpolate', ['exponential', 1.5], ['zoom'],
  10, ['match', ['get', 'class'], ['motorway', 'trunk'], a * 0.4, ['primary', 'secondary'], b * 0.5, 0.3],
  17, ['match', ['get', 'class'], ['motorway', 'trunk'], a * 5, ['primary', 'secondary'], b * 5, ['tertiary', 'minor'], 8, 4]
];
function buildGlobeLightStyle(satelliteOn, buildingsOn, view3dOn) {
  const origin = getOrigin();
  return {
    version: 8,
    projection: { type: 'globe' },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sky: GLOBE_SKY,
    sources: {
      ne2_boot: {
        type: 'raster',
        tiles: [`${origin}/map-data/cache/natural_earth/ne2sr/{z}/{x}/{y}.png`],
        tileSize: 256,
        maxzoom: 2
      },
      omt: {
        type: 'vector',
        tiles: ['https://tiles.openfreemap.org/planet/20261220_080001_pt/{z}/{x}/{y}.pbf'],
        minzoom: 0,
        maxzoom: 14,
        bounds: [-180, -85.05113, 180, 85.05113],
        attribution: '© OpenStreetMap contributors · OpenFreeMap'
      },
      'tl-satellite': {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 18,
        attribution: 'Imagery © Esri'
      }
    },
    layers: [
      { id: 'st-bg', type: 'background', paint: { 'background-color': ['interpolate', ['linear'], ['zoom'], 3, '#aadaff', 5.5, '#f5f3ef'] } },
      { id: 'ne2-boot', type: 'raster', source: 'ne2_boot', maxzoom: 5.5, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.92, 3.5, 0.75, 5, 0] } },
      { id: 'st-green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'farmland']]], paint: { 'fill-color': '#d8ead2', 'fill-opacity': 0.8 } },
      { id: 'st-park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': '#c8e6c4', 'fill-opacity': 0.9 } },
      { id: 'st-water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#aadaff' } },
      { id: 'st-boundary', type: 'line', source: 'omt', 'source-layer': 'boundary', maxzoom: 7, filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#d4cfc5', 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.7, 6, 1.2], 'line-opacity': 0.75 } },
      { id: 'st-casing', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#d6d3cd', 'line-width': roadWidth(5.5, 4.5), 'line-gap-width': 0 } },
      { id: 'st-road', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#fbd277', ['primary', 'secondary'], '#ffffff', '#ffffff'], 'line-width': roadWidth(4.5, 3.5) } },
      { id: 'st-rail', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': '#b0aeb8', 'line-width': 1.2, 'line-dasharray': [3, 2] } },
      { id: 'tl-satellite', type: 'raster', source: 'tl-satellite', layout: { visibility: satelliteOn ? 'visible' : 'none' } },
      { id: 'tl-buildings', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13, layout: { visibility: buildingsOn && view3dOn ? 'visible' : 'none' }, paint: { 'fill-extrusion-color': '#e8e5df', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.85 } },
      { id: 'lbl-road', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 12.5, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]], layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 10, 17, 13], 'text-letter-spacing': 0.04, 'text-max-angle': 30 }, paint: { 'text-color': '#4d5156', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } },
      { id: 'lbl-place', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 10, filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter', 'village', 'town', 'city']]], layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': ['match', ['get', 'class'], ['city', 'town'], 15, 11.5], 'text-transform': 'uppercase', 'text-letter-spacing': 0.12 }, paint: { 'text-color': '#5f6368', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 } },
      { id: 'lbl-metro', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 12.5, filter: ['in', ['get', 'class'], ['literal', ['railway']]], layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 0.8] }, paint: { 'text-color': '#1a73e8', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 } }
    ]
  };
}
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
  const host=useRef(null), mapRef=useRef(null), current=useRef({}), initialFit=useRef(false);
  const introDone=useRef(Boolean(skipIntro)), introCancelled=useRef(false), isFlyingRef=useRef(false), userMarkerRef=useRef(null), prevView3d=useRef(view3d), fallbackFitNeeded=useRef(false);
  const [loaded,setLoaded]=useState(false);
  current.current={parcels,selected,onSelect,onReady,onStatus,view3d,buildings,showParcels,satellite,onLocationFound,onLocationUnavailable};
  const data=()=>collection(current.current.showParcels ? current.current.parcels:[],current.current.selected?.ulpin);
  function fit(map,items,animated=true,customDuration){
    const bounds=new maplibregl.LngLatBounds();
    for(const p of items) for(const point of p.boundary||[]) if(Number.isFinite(point[0])&&Number.isFinite(point[1]))bounds.extend(point);
    const duration=animated&&!isReduce()?(customDuration??800):0;
    const pitch=current.current.view3d?50:0;
    if(bounds.isEmpty()){
      map.flyTo({center:CENTER,zoom:14,pitch,bearing:0,curve:1.6,duration,essential:true});
      return;
    }
    const padding={top:120,left:window.innerWidth>900?350:40,right:70,bottom:100};
    if(customDuration&&duration>0&&map.cameraForBounds){
      const cam=map.cameraForBounds(bounds,{padding,maxZoom:15.8});
      if(cam){map.flyTo({...cam,pitch,bearing:0,curve:1.6,duration,essential:true});return;}
    }
    map.fitBounds(bounds,{padding,maxZoom:15.8,pitch,bearing:0,duration});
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
      map.jumpTo({center:[lng,lat],zoom:15,pitch:current.current.view3d?50:0,bearing:0});
      current.current.onLocationFound?.({lng,lat,accuracy});
      return;
    }
    upsertUserMarker(map,[lng,lat]);
    isFlyingRef.current=true;
    apply(map);
    map.flyTo({
      center:[lng,lat],
      zoom:15,
      pitch:current.current.view3d?50:0,
      bearing:0,
      curve:1.6,
      duration:5000,
      essential:true
    });
    map.once('moveend',()=>{
      isFlyingRef.current=false;
      if(!mapRef.current)return;
      apply(map);
      if(!introCancelled.current&&!current.current.selected){
        current.current.onLocationFound?.({lng,lat,accuracy});
      }
    });
  }
  function apply(map){
    if(map.getSource('tl-parcels'))map.getSource('tl-parcels').setData(data());
    if(!map.isStyleLoaded() && !map.getSource('tl-parcels'))return;
    addParcels(map,data());
    const show3d=!isFlyingRef.current&&current.current.buildings&&current.current.view3d;
    if(map.getLayer('tl-buildings'))map.setLayoutProperty('tl-buildings','visibility',show3d?'visible':'none');
    if(map.getLayer('tl-satellite'))map.setLayoutProperty('tl-satellite','visibility',current.current.satellite?'visible':'none');
  }
  useEffect(()=>{
    if(!host.current)return;
    let map;
    const startGlobe=!skipIntro&&!isReduce();
    const origin=getOrigin();
    try {
      map=new maplibregl.Map({
        container:host.current,
        style:buildGlobeLightStyle(current.current.satellite,current.current.buildings,current.current.view3d),
        center:startGlobe?GLOBE_CENTER:CENTER,
        zoom:startGlobe?GLOBE_ZOOM:14.5,
        pitch:startGlobe?0:(current.current.view3d?50:0),
        bearing:0,
        maxPitch:70,
        maxZoom:19,
        fadeDuration:100,
        maxTileCacheSize:512,
        transformRequest:(url)=>{
          if(origin&&url.startsWith('https://tiles.openfreemap.org/planet/20261220_080001_pt/')){
            const m=url.match(/\/planet\/20261220_080001_pt\/([01])\/(\d+)\/(\d+)\.pbf$/);
            if(m)return{url:`${origin}/map-data/cache/planet/20261220_080001_pt/${m[1]}/${m[2]}/${m[3]}.pbf`};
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
    map.on('load',()=>{setLoaded(true);apply(map);current.current.onStatus('ready');current.current.onReady(map);});
    map.on('style.load',()=>{try{map.setProjection?.({type:'globe'});map.setSky?.(GLOBE_SKY);}catch{}apply(map);});
    map.on('idle',()=>{if(!map.getSource('tl-parcels'))apply(map);});
    map.on('error',e=>{if(e?.sourceId==='omt')current.current.onStatus('limited');});
    map.on('click',e=>{if(!map.getLayer('tl-parcel-fill'))return;const f=map.queryRenderedFeatures(e.point,{layers:['tl-parcel-fill']})[0];if(f){const found=current.current.parcels.find(p=>p.ulpin===f.properties.ulpin);if(found)current.current.onSelect(found);}});
    map.on('mousemove',e=>{if(map.getLayer('tl-parcel-fill'))map.getCanvas().style.cursor=map.queryRenderedFeatures(e.point,{layers:['tl-parcel-fill']}).length?'pointer':'';});
    return()=>{userMarkerRef.current?.remove();userMarkerRef.current=null;map.remove();mapRef.current=null;};
  },[]);
  useEffect(()=>{
    if(!retrySignal||!mapRef.current||!loaded)return;
    mapRef.current.setStyle(buildGlobeLightStyle(current.current.satellite,current.current.buildings,current.current.view3d));
    current.current.onStatus('ready');
  },[retrySignal,loaded]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!loaded||introDone.current||skipIntro)return;
    let alive=true;
    const mountedAt=performance.now();
    const timers=new Set();
    const scheduleTimer=(fn,ms)=>{const id=setTimeout(()=>{timers.delete(id);fn();},ms);timers.add(id);return id;};
    const minHold=isReduce()?0:500;
    const runWhenRevealed=fn=>{
      const wait=Math.max(0,minHold-(performance.now()-mountedAt));
      if(wait>0)scheduleTimer(()=>{if(alive)fn();},wait);
      else fn();
    };
    if(typeof navigator==='undefined'||!navigator.geolocation){
      runWhenRevealed(()=>{
        if(!alive||introCancelled.current||introDone.current||current.current.selected)return;
        introDone.current=true;
        isFlyingRef.current=true;
        apply(map);
        if(current.current.parcels.length)fit(map,current.current.parcels,true,4500);
        else{fallbackFitNeeded.current=true;fit(map,[],true,4500);}
        map.once('moveend',()=>{isFlyingRef.current=false;if(mapRef.current){apply(map);current.current.onLocationUnavailable?.();}});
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
          if(current.current.parcels.length)fit(map,current.current.parcels,true,4500);
          else{fallbackFitNeeded.current=true;fit(map,[],true,4500);}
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
    if(map&&loaded)map.easeTo({pitch:view3d?50:0,duration:isReduce()?0:600});
  },[view3d,loaded]);
  useEffect(()=>{const map=mapRef.current;if(!map||!loaded||!selected?.boundary?.length)return;
    introCancelled.current=true;
    isFlyingRef.current=false;
    const bounds=new maplibregl.LngLatBounds();selected.boundary.forEach(p=>bounds.extend(p));
    map.fitBounds(bounds,{padding:{top:100,left:window.innerWidth>900?360:24,right:window.innerWidth>900?350:24,bottom:100},maxZoom:17.3,duration:isReduce()?0:750,pitch:view3d?50:0});
  },[selected?.ulpin,loaded]);
  useEffect(()=>{if(resetSignal&&mapRef.current&&loaded)fit(mapRef.current,current.current.parcels);},[resetSignal]);
  return <div className="tl-map-host" ref={host} aria-label="Interactive land parcel map"/>;
}
