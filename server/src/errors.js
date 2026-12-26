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
