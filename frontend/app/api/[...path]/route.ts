import { NextRequest, NextResponse } from 'next/server';

const backend = process.env.TITLELOCK_API_URL || 'http://127.0.0.1:5000';
type Context = { params: Promise<{ path: string[] }> };

async function forward(request: NextRequest, context: Context) {
  const { path } = await context.params;
  const target = backend + '/api/' + path.map(encodeURIComponent).join('/') + request.nextUrl.search;
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('authorization');
  headers.delete('x-forwarded-for');
  headers.delete('connection');
  headers.delete('content-length');
  const bodyBuffer =
    request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();

  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      cache: 'no-store',
      redirect: 'manual',
      ...(bodyBuffer ? { body: bodyBuffer } : {}),
    });
    const responseHeaders = new Headers(response.headers);
    responseHeaders.delete('content-encoding');
    responseHeaders.delete('content-length');
    responseHeaders.set('cache-control', 'no-store');
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  } catch {
    return NextResponse.json({ error: 'TitleLock service unavailable' }, { status: 503 });
  }
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
