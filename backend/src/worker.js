// Public Cloudflare edge gateway. The Node/Express API runs on Railway.
export default {
  async fetch(request, env) {
    if (!env.ORIGIN_API_URL || !env.ORIGIN_GATEWAY_SECRET) {
      return Response.json({ error: 'GATEWAY_NOT_CONFIGURED' }, { status: 503 });
    }

    let origin;
    try {
      origin = new URL(env.ORIGIN_API_URL);
    } catch {
      return Response.json({ error: 'INVALID_ORIGIN_CONFIGURATION' }, { status: 503 });
    }
    if (origin.protocol !== 'https:') {
      return Response.json({ error: 'HTTPS_ORIGIN_REQUIRED' }, { status: 503 });
    }

    const incoming = new URL(request.url);
    origin.pathname = incoming.pathname;
    origin.search = incoming.search;

    const headers = new Headers(request.headers);
    headers.delete('x-sahra-gateway-secret');
    headers.set('x-sahra-gateway-secret', env.ORIGIN_GATEWAY_SECRET);
    headers.set('x-forwarded-host', incoming.host);
    headers.set('x-forwarded-proto', 'https');

    const upstreamRequest = new Request(origin.toString(), {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual'
    });

    try {
      return await fetch(upstreamRequest);
    } catch {
      return Response.json({ error: 'ORIGIN_UNAVAILABLE' }, { status: 502 });
    }
  }
};
