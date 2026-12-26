import { NextRequest, NextResponse } from 'next/server';
import { handleDemoApi, safePublicRecord } from '../../_demoRegistry';

const backend = process.env.TITLELOCK_API_URL || 'http://127.0.0.1:5000';

type Context = { params: Promise<{ parcel?: string[] }> };

async function forward(request: NextRequest, context: Context) {
  const { parcel = [] } = await context.params;
  const path = '/api/properties' + (parcel.length ? '/' + parcel.map(encodeURIComponent).join('/') : '');
  const auth = request.headers.get('authorization');
  const bodyBuffer =
    request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();

  try {
    const publicRead = request.method === 'GET' && parcel.length <= 1;
    if (publicRead && auth) {
      const session = await fetch(backend + '/api/auth/me', {
        headers: { authorization: auth },
        cache: 'no-store',
      });
      if (!session.ok) return NextResponse.json({ error: 'Invalid or expired session' }, { status: 401 });
    }
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('content-length');
    headers.delete('connection');
    const response = await fetch(backend + path + request.nextUrl.search, {
      method: request.method,
      headers,
      cache: 'no-store',
      ...(bodyBuffer ? { body: bodyBuffer } : {}),
    });
    if (publicRead && !auth && response.ok) {
      const data = await response.json();
      return NextResponse.json(
        Array.isArray(data) ? data.map(safePublicRecord) : safePublicRecord(data),
        { status: response.status }
      );
    }
    const resHeaders = new Headers(response.headers);
    resHeaders.delete('content-encoding');
    resHeaders.delete('content-length');
    resHeaders.set('cache-control', 'no-store');
    return new Response(response.body, { status: response.status, headers: resHeaders });
  } catch {
    const demoReq = new NextRequest(request.url, {
      method: request.method,
      headers: request.headers,
      ...(bodyBuffer ? { body: bodyBuffer } : {}),
    });
    return handleDemoApi(demoReq, ['properties', ...parcel]);
  }
}

export const GET = forward;
export const POST = forward;
