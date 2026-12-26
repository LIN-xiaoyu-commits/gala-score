export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function badRequest(code, message) {
  return new ApiError(400, code, message);
}

export function unauthorized(message = '请先登录主持人控台。') {
  return new ApiError(401, 'UNAUTHORIZED', message);
}

export function conflict(code, message) {
  return new ApiError(409, code, message);
}

export function notFound(code, message) {
  return new ApiError(404, code, message);
}

export function jsonResponse(data, { status = 200, headers = {} } = {}) {
  const resultHeaders = new Headers(headers);
  if (!resultHeaders.has('Content-Type')) resultHeaders.set('Content-Type', 'application/json; charset=utf-8');
  resultHeaders.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: resultHeaders });
}

export function errorResponse(error, extraHeaders = {}) {
  if (error instanceof ApiError) {
    return jsonResponse(
      { error: { code: error.code, message: error.message } },
      { status: error.status, headers: extraHeaders },
    );
  }
  console.error('[worker error]', error);
  return jsonResponse(
    { error: { code: 'INTERNAL_ERROR', message: '服务器开小差了，请稍后再试。' } },
    { status: 500 },
  );
}

export function addSetCookie(response, cookie) {
  if (!cookie) return response;
  const headers = new Headers(response.headers);
  headers.append('Set-Cookie', cookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function readJson(request) {
  try {
    const data = await request.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw badRequest('INVALID_JSON', '请求格式有误。');
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw badRequest('INVALID_JSON', '请求格式有误。');
  }
}

export function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows) {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
