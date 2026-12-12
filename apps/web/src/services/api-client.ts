// shortcut: hand-written fetch client for the first slice; replace with Orval-generated client (ADR-0001)
// once the API surface grows beyond these few endpoints.
const BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3100';
const TOKEN_KEY = 'mini-erp-token';

export const token = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (t: string) => sessionStorage.setItem(TOKEN_KEY, t),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

export const SESSION_ENDED = 'mini-erp:session-ended';
export const PASSWORD_CHANGE_REQUIRED = 'mini-erp:password-change-required';
/** A denied operation can require a fresh authorization snapshot. */
export const PERMISSION_DENIED = 'mini-erp:permission-denied';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, detail: string, readonly fieldIssue?: { index: number; field: string },
    readonly candidateSlots?: ('REVIEW' | 'APPROVAL' | 'RECEIPT')[]) {
    super(detail);
  }
}

export function isVersionConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409
    && ['STALE_VERSION', 'STALE_WORKFLOW_CONTEXT', 'VERSION_CONFLICT'].includes(error.code);
}

export async function apiResponse(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const accessToken = token.get();
  if (accessToken && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${accessToken}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers,
  });
  if (!res.ok) {
    const problem = await res.json().catch(() => ({}));
    // The backend is the authority: an ended session or a required password change switches the whole app (OA1.2).
    // Only the token this request used may be cleared: a late 401 from an old session must not end a newer one.
    if (res.status === 401 && accessToken && token.get() === accessToken) { token.clear(); window.dispatchEvent(new Event(SESSION_ENDED)); }
    // Scoped write endpoints also use 404 when VIEW no longer matches the target.
    const scopedWriteNotFound = res.status === 404 && (init.method ?? 'GET').toUpperCase() !== 'GET'
      && /^\/(?:purchase-requisitions|sales-contracts|sales-contract-lines)\//.test(path);
    if ((res.status === 403 || scopedWriteNotFound) && token.get() === accessToken) {
      window.dispatchEvent(new Event(problem.code === 'PASSWORD_CHANGE_REQUIRED' ? PASSWORD_CHANGE_REQUIRED : PERMISSION_DENIED));
    }
    throw new ApiError(res.status, problem.code ?? 'HTTP_ERROR', String(problem.detail ?? res.statusText), problem.fieldIssue, problem.candidateSlots);
  }
  return res;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiResponse(path, init);
  return (res.status === 204 ? undefined : res.json()) as Promise<T>;
}

// Active options plus the one stored value needed when editing an existing record.
export function catalogSelectionPath(path: string, existingId?: unknown) {
  return path + '?activeOnly=true' + (typeof existingId === 'number' && Number.isSafeInteger(existingId) && existingId > 0 ? '&includeId=' + existingId : '');
}
