// GitHub Advisory Database (CC BY 4.0), via GET https://api.github.com/advisories.
// Docs: https://docs.github.com/en/rest/security-advisories/global-advisories
// Unauthenticated requests get 60 an hour; set GITHUB_TOKEN (any token, no scopes needed) for 5,000.
import { getJson } from './http.mjs'
import { nextLink } from './relevance.mjs'

const QUERIES = [
  { ecosystem: 'npm', type: 'reviewed' },
  { ecosystem: 'pip', type: 'reviewed' },
  { ecosystem: 'actions', type: 'reviewed' },
  { ecosystem: 'npm', type: 'malware' },
  { ecosystem: 'pip', type: 'malware' },
]

/** Turns a GitHub advisory into our item shape plus the text used only for filtering. */
export function normalizeGithub(a) {
  const vulns = a.vulnerabilities ?? []
  const packages = [...new Set(vulns.map((v) => v.package?.name).filter(Boolean))]
  return {
    item: {
      source: 'ghsa',
      source_id: a.ghsa_id,
      url: a.html_url ?? `https://github.com/advisories/${a.ghsa_id}`,
      published_at: a.published_at ?? null,
      kind: a.type === 'malware' ? 'malware' : 'vulnerability',
      ecosystem: vulns[0]?.package?.ecosystem ?? null,
      severity: a.severity ?? null,
      cwe_ids: (a.cwes ?? []).map((c) => c.cwe_id).filter(Boolean),
      packages,
      facts: {
        packages: vulns.map((v) => ({ name: v.package?.name, vulnerable_range: v.vulnerable_version_range ?? null, patched: v.first_patched_version ?? null })),
        cwes: (a.cwes ?? []).map((c) => ({ id: c.cwe_id, name: c.name })),
        aliases: (a.identifiers ?? []).filter((i) => i.type === 'CVE').map((i) => i.value),
        epss_percentile: a.epss?.percentile ?? null,
      },
    },
    text: `${a.summary ?? ''}\n${a.description ?? ''}`,
    withdrawn: Boolean(a.withdrawn_at),
  }
}

/**
 * Advisories published on or after `since` (a Date). Stops when the request budget runs out
 * and reports that it was cut short, so the caller doesn't move the next run's start forward.
 */
export async function fetchGithub(since, { token = process.env.GITHUB_TOKEN, maxRequests, log = console.log } = {}) {
  const budget = maxRequests ?? (token ? 400 : 40)
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10', ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  const day = since.toISOString().slice(0, 10)
  const results = []
  let requests = 0
  let truncated = false
  for (const q of QUERIES) {
    let url = `https://api.github.com/advisories?ecosystem=${q.ecosystem}&type=${q.type}&published=${encodeURIComponent(`>=${day}`)}&per_page=100&sort=published&direction=desc`
    while (url) {
      if (requests >= budget) {
        truncated = true
        log(`  github: request budget (${budget}) used up; set GITHUB_TOKEN for more`)
        return { results, truncated, requests }
      }
      requests++
      const res = await getJson(url, { headers })
      if (res.status === 403 || res.status === 429) {
        const reset = res.headers.get('x-ratelimit-reset')
        log(`  github: rate limited (${res.status})${reset ? `; resets at ${new Date(Number(reset) * 1000).toISOString()}` : ''}`)
        return { results, truncated: true, requests }
      }
      if (res.status !== 200 || !Array.isArray(res.json)) throw new Error(`GitHub advisories ${q.ecosystem}/${q.type}: HTTP ${res.status}`)
      results.push(...res.json.map(normalizeGithub))
      url = nextLink(res.headers.get('link'))
    }
  }
  return { results, truncated, requests }
}
