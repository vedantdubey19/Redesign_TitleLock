import { NextRequest } from 'next/server';
import { handleDemoApi } from '../../_demoRegistry';

const backend = process.env.TITLELOCK_API_URL || 'http://127.0.0.1:5000';

type Context = { params: Promise<{ parcel?: string[] }> };

async function forward(request: NextRequest, context: Context) {
  const { parcel = [] } = await context.params;
  const path = '/api/properties' + (parcel.length ? '/' + parcel.map(encodeURIComponent).join('/') : '');
  const bodyBuffer =
    request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();

  try {
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('cookie');
    headers.delete('x-forwarded-for');
    headers.delete('content-length');
    headers.delete('connection');
    const response = await fetch(backend + path + request.nextUrl.search, {
      method: request.method,
      headers,
      cache: 'no-store',
      redirect: 'manual',
      ...(bodyBuffer ? { body: bodyBuffer } : {}),
    });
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
