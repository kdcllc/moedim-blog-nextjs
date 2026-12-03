// SDK-free HTTP adapters and helpers.

export const MAX_BODY_BYTES = 64 * 1024

/** Adapt an @azure/functions v4 HttpRequest-shaped object to a plain req. */
export async function toReq(request) {
  const headers = {}
  for (const [k, v] of request.headers) headers[String(k).toLowerCase()] = String(v)
  const query = Object.fromEntries(request.query)
  const text = await request.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) return { tooLarge: true, headers }
  return { method: request.method, headers, query, text }
}

/** Map `{ status, headers?, jsonBody? }` to HttpResponseInit. */
export function toResponse(result) {
  const out = { status: result.status }
  if (result.headers) out.headers = result.headers
  if (result.jsonBody !== undefined) out.jsonBody = result.jsonBody
  return out
}

/** Parse a JSON or form-encoded body to a plain object; malformed or other -> null. */
export function parseBody({ contentType, text }) {
  const ct = String(contentType || '').toLowerCase()
  try {
    if (ct.includes('application/json')) {
      const v = JSON.parse(text)
      return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : null
    }
    if (ct.includes('application/x-www-form-urlencoded')) {
      return Object.fromEntries(new URLSearchParams(text))
    }
  } catch {
    return null
  }
  return null
}

export function wantsJson(accept) {
  return String(accept || '').toLowerCase().includes('application/json')
}

/** Client IP: x-azure-clientip first, then the first x-forwarded-for entry (port stripped), then 'unknown'. */
export function clientIp(headers) {
  const az = headers?.['x-azure-clientip']
  if (typeof az === 'string' && az.trim()) return az.trim()
  const xff = headers?.['x-forwarded-for']
  if (typeof xff === 'string' && xff.trim()) {
    const first = xff.split(',')[0].trim()
    if (first) {
      const v4 = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(first)
      if (v4) return v4[1]
      const v6 = /^\[([^\]]+)\](?::\d+)?$/.exec(first)
      if (v6) return v6[1]
      return first
    }
  }
  return 'unknown'
}

export function json(status, body) {
  return { status, headers: { 'Content-Type': 'application/json' }, jsonBody: body }
}

export function redirect(path) {
  return { status: 303, headers: { Location: path } }
}
