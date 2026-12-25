import { NextRequest, NextResponse } from 'next/server';
const backend = process.env.TITLELOCK_API_URL || 'http://127.0.0.1:5000';
const allowed = ['ulpin','survey_number','title_number','locality','district','state','registration_office','area_sqm','land_use','title_status','ownership_type','centroid','boundary'] as const;
function safePublicRecord(value: unknown) {
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(allowed.filter(key => key in record).map(key => [key, record[key]]));
}
type Context = { params: Promise<{ parcel?: string[] }> };
async function forward(request: NextRequest, context: Context) {
  const { parcel = [] } = await context.params;
  const path = '/api/properties' + (parcel.length ? '/' + parcel.map(encodeURIComponent).join('/') : '');
  const auth = request.headers.get('authorization');
  try {
    // The original API delivers an enriched record. Limit anonymous responses
    // at the Next gateway rather than merely hiding private data in the UI.
    const publicRead = request.method === 'GET' && parcel.length <= 1;
    if (publicRead && auth) {
      const session = await fetch(backend+'/api/auth/me',{headers:{authorization:auth},cache:'no-store'});
      if (!session.ok) return NextResponse.json({error:'Invalid or expired session'},{status:401});
    }
    const headers = new Headers(request.headers);
    headers.delete('host');headers.delete('content-length');headers.delete('connection');
    const response = await fetch(backend+path+request.nextUrl.search,{
      method:request.method,headers,cache:'no-store',
      ...(request.method === 'GET' || request.method === 'HEAD' ? {} : {body:await request.arrayBuffer()})
    });
    if (publicRead && !auth && response.ok) {
      const data = await response.json();
      return NextResponse.json(Array.isArray(data)?data.map(safePublicRecord):safePublicRecord(data),{status:response.status});
    }
    const resHeaders = new Headers(response.headers);
    resHeaders.delete('content-encoding');resHeaders.delete('content-length');
    resHeaders.set('cache-control','no-store');
    return new Response(response.body,{status:response.status,headers:resHeaders});
  } catch {
    return NextResponse.json({error:'Registry backend unavailable. Start the Flask API and retry.'},{status:503});
  }
}
export const GET = forward;
export const POST = forward;
