import { config } from '$lib/config';

function getBackendBase(request: Request): URL {
    return new URL(config.API_BASE_URL, request.url);
}

function resolveUrl(request: Request, input: string | URL): URL {
    const raw = input instanceof URL ? input.href : input;
    if (/^https?:\/\//i.test(raw)) {
        return new URL(raw);
    }

    const base = getBackendBase(request);
    const baseHref = base.href.replace(/\/+$/, '');
    const relativePath = raw.replace(/^\/+/, '');
    return new URL(`${baseHref}/${relativePath}`);
}

/** SSR 调用后端 API 时转发浏览器 Cookie，避免默认 IsAuthenticated 下被 403。 */
export function serverFetch(
    request: Request,
    input: string | URL,
    init: RequestInit = {}
): Promise<Response> {
    const target = resolveUrl(request, input);
    const headers = new Headers(init.headers);
    if (target.origin === getBackendBase(request).origin) {
        const cookie = request.headers.get('cookie');
        if (cookie) headers.set('cookie', cookie);
    }
    return fetch(target.toString(), { ...init, headers });
}
