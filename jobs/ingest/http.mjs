// fetch with a timeout and a generic client name (no personal details in requests).
export const USER_AGENT = 'agentdrills-ingest'

export async function getJson(url, { headers = {}, timeoutMs = 60_000, method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await res.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { status: res.status, headers: res.headers, json, text }
}
