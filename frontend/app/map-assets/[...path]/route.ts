import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const upstream = 'https://tiles.openfreemap.org';
type Context = { params: Promise<{path:string[]}> };
export async function GET(request:NextRequest,{params}:Context){
  const {path:segments}=await params;
  const resource='/'+segments.map(encodeURIComponent).join('/');
  // This is a fixed first-party gateway for public OpenFreeMap tiles,
  // not an arbitrary URL proxy. Only the required resource namespaces exist.
  if (!/^\/(styles\/liberty|planet(?:\/[^?]+)?|fonts\/[^?]+|sprites\/[^?]+|natural_earth\/[^?]+)$/.test(resource) || segments.some(s=>s==='..'||s==='.'||s.includes('/')||s.includes('\\')||s.includes('\0'))) return NextResponse.json({error:'Unknown map asset'},{status:404});
  try{
    if (resource==='/styles/liberty'||resource==='/planet'){
      const name=resource==='/planet'?'planet.json':'liberty.json';
      const text=await readFile(path.join(process.cwd(),'public','map-data',name),'utf8');
      const host=request.headers.get('host') || request.nextUrl.host;
      const protocol=request.headers.get('x-forwarded-proto')==='https'?'https:':request.nextUrl.protocol;
      const data=JSON.parse(text.replaceAll(upstream,protocol+'//'+host+'/map-assets'));
      return NextResponse.json(data,{headers:{'cache-control':'public, max-age=300'}});
    }
    // A small, real regional tile cache makes the default demo viewport usable
    // on slow connections. Other places and zoom levels load from upstream.
    try {
      const cached=await readFile(path.join(process.cwd(),'public','map-data','cache',...segments));
      const suffix=segments.at(-1)||'';
      const type=suffix.endsWith('.png')?'image/png':suffix.endsWith('.json')?'application/json':'application/x-protobuf';
      return new Response(new Uint8Array(cached),{headers:{'content-type':type,'cache-control':'public, max-age=86400'}});
    } catch { /* no local copy: fetch the exact public asset */ }
    // Use the upstream public tiles and immutable snapshot URLs. The browser
    // can fetch them via the same origin without third-party CORS failures.
    const response=await fetch(upstream+resource,{signal:AbortSignal.timeout(20000),next:{revalidate:86400}});
    const headers=new Headers();
    headers.set('content-type',response.headers.get('content-type')||'application/octet-stream');
    headers.set('cache-control',response.ok?'public, max-age=86400':'no-store');
    return new Response(response.body,{status:response.status,headers});
  }catch{
    return NextResponse.json({error:'Map provider unavailable'},{status:503});
  }
}
