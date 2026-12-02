/**
 * Calls to the engine's REST API. The console and engine share one domain, so the Django
 * session cookie goes with every request and no tokens are needed. Changing requests also send
 * Django's CSRF token, read from its cookie.
 */
export class ApiError extends Error {
  readonly status: number
  /** Field name → messages, when the engine rejected the request body (HTTP 400). */
  readonly fields: Record<string, string[]>

  constructor(status: number, message: string, fields: Record<string, string[]> = {}) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

function csrfToken(): string {
  return document.cookie.match(/(?:^|; )csrftoken=([^;]*)/)?.[1] ?? ''
}

/** DRF answers errors with {"detail": "..."} or {"field": ["message", ...]}. */
async function errorFrom(response: Response, fallback: string): Promise<ApiError> {
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // Not JSON (for example an nginx error page): keep the fallback message.
  }
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>
    if (typeof record.detail === 'string') return new ApiError(response.status, record.detail)
    const fields: Record<string, string[]> = {}
    for (const [name, value] of Object.entries(record)) {
      fields[name] = Array.isArray(value) ? value.map(String) : [String(value)]
    }
    const message = Object.entries(fields)
      .map(([name, messages]) => `${name === 'non_field_errors' ? '' : `${name}: `}${messages.join(' ')}`)
      .join('\n')
    return new ApiError(response.status, message || fallback, fields)
  }
  return new ApiError(response.status, fallback)
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) headers.set('X-CSRFToken', csrfToken())

  const response = await fetch(`/api/v1${path}`, { ...init, headers, credentials: 'same-origin' })
  if (!response.ok) throw await errorFrom(response, `${method} ${path}: ${response.status}`)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/** A JSON request with a body. */
export function send<T>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown) {
  return api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })
}

/** "?a=1&b=2" from the values that are set, or "" when none are. */
export function query(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}
