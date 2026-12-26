import { GalaRoom } from './room.js';

export { GalaRoom };

const STATIC_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function eventName(env) {
  return String(env.EVENT_NAME || '').trim() || '2027 元旦晚会';
}

function withSecurityHeaders(response, url, { html = false } = {}) {
  if (!response || response.status === 101 || response.webSocket) return response;
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(STATIC_SECURITY_HEADERS)) headers.set(key, value);
  if (html) {
    const wsOrigin = `${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}`;
    headers.set(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "img-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self'",
        "script-src 'self'",
        `connect-src 'self' ${wsOrigin}`,
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "object-src 'none'",
      ].join('; '),
    );
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function notFoundText() {
  return new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function serveIndex(env, request, url) {
  const indexRequest = new Request(new URL('/index.html', url).toString(), {
    method: 'GET',
    headers: { Accept: 'text/html' },
  });
  const asset = await env.ASSETS.fetch(indexRequest);
  if (!asset.ok) return new Response('页面暂不可用', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const headers = new Headers(asset.headers);
  headers.set('Cache-Control', 'no-cache');
  headers.delete('Content-Length');
  const response = new Response(request.method === 'HEAD' ? null : asset.body, {
    status: 200,
    headers,
  });
  return withSecurityHeaders(response, url, { html: true });
}

async function serveStatic(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return notFoundText();

  const { pathname } = url;
  if (pathname === '/favicon.ico') {
    return Response.redirect(new URL('/favicon.svg', url).toString(), 302);
  }

  const isAsset = pathname.startsWith('/assets/') || pathname === '/favicon.svg';
  if (isAsset) {
    const asset = await env.ASSETS.fetch(request);
    if (!asset.ok) return notFoundText();
    const headers = new Headers(asset.headers);
    headers.set(
      'Cache-Control',
      pathname.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=86400',
    );
    const response = new Response(request.method === 'HEAD' ? null : asset.body, {
      status: asset.status,
      headers,
    });
    return withSecurityHeaders(response, url);
  }

  const lastSegment = pathname.split('/').pop() || '';
  const hasExtension = lastSegment.includes('.');
  if (
    pathname === '/' ||
    pathname === '/index.html' ||
    pathname === '/host' ||
    pathname === '/host/' ||
    pathname === '/stage' ||
    pathname === '/stage/' ||
    pathname === '/results' ||
    pathname === '/results/' ||
    !hasExtension
  ) {
    return serveIndex(env, request, url);
  }
  return notFoundText();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api/health') {
      return withSecurityHeaders(
        new Response(
          JSON.stringify({ ok: true, event: eventName(env), realtime: true, time: new Date().toISOString() }),
          {
            headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
          },
        ),
        url,
      );
    }

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      if (!env.GALA) {
        return withSecurityHeaders(
          new Response(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: '评分服务尚未配置。' } }), {
            status: 500,
            headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
          }),
          url,
        );
      }
      const room = env.GALA.get(env.GALA.idFromName('main'));
      const response = await room.fetch(request);
      return withSecurityHeaders(response, url);
    }

    try {
      return await serveStatic(request, env, url);
    } catch (error) {
      console.error('[worker static]', error);
      return new Response('页面暂不可用', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
  },
};
