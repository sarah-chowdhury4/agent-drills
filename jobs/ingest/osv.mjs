// OSV (https://osv.dev): checks the exact packages in data/agent-packages.json.
// Docs: https://google.github.io/osv.dev/api/ (no documented rate limit). Records that are
// GitHub advisories (a GHSA ID or alias) are stored under source 'ghsa', so they dedupe with
// the GitHub source; others (PYSEC, MAL and so on) under 'osv'.
import { getJson } from './http.mjs'

const OSV = 'https://api.osv.dev/v1'

/** OSV's GitHub records say "MODERATE" where the GitHub API says "medium". */
export function normalizeSeverity(s) {
  if (typeof s !== 'string') return null
  const lower = s.toLowerCase()
  return lower === 'moderate' ? 'medium' : lower
}

export function normalizeOsv(v) {
  const ghsa = v.id.startsWith('GHSA-') ? v.id : (v.aliases ?? []).find((a) => a.startsWith('GHSA-'))
  const affected = v.affected ?? []
  const packages = [...new Set(affected.map((a) => a.package?.name).filter(Boolean))]
  const fixed = (a) => (a.ranges ?? []).flatMap((r) => r.events ?? []).map((e) => e.fixed).find(Boolean) ?? null
  const cwe = v.database_specific?.cwe_ids ?? []
  return {
    item: {
      source: ghsa ? 'ghsa' : 'osv',
      source_id: ghsa ?? v.id,
      url: ghsa ? `https://github.com/advisories/${ghsa}` : `https://osv.dev/vulnerability/${v.id}`,
      published_at: v.published ?? null,
      kind: v.id.startsWith('MAL-') ? 'malware' : 'vulnerability',
      ecosystem: affected[0]?.package?.ecosystem ?? null,
      severity: normalizeSeverity(v.database_specific?.severity),
      cwe_ids: cwe,
      packages,
      facts: {
        packages: affected.map((a) => ({ name: a.package?.name, vulnerable_range: null, patched: fixed(a) })),
        aliases: (v.aliases ?? []).filter((a) => a.startsWith('CVE-')),
        osv_id: v.id,
      },
    },
    text: `${v.summary ?? ''}\n${v.details ?? ''}`,
    withdrawn: Boolean(v.withdrawn),
  }
}

/** Advisories for the listed packages, published on or after `since`. */
export async function fetchOsv(since, rules, { log = console.log } = {}) {
  const queries = Object.entries(rules.packages).flatMap(([ecosystem, names]) => names.map((name) => ({ package: { name, ecosystem } })))
  const batch = await getJson(`${OSV}/querybatch`, { method: 'POST', body: { queries } })
  if (batch.status !== 200) throw new Error(`OSV querybatch: HTTP ${batch.status}`)
  const ids = new Set()
  let truncated = false
  for (const r of batch.json.results ?? []) {
    if (r.next_page_token) truncated = true
    for (const v of r.vulns ?? []) if (!v.modified || new Date(v.modified) >= since) ids.add(v.id)
  }
  if (truncated) log('  osv: a package has more results than one page; only the first page was read')
  const results = []
  for (const id of ids) {
    const res = await getJson(`${OSV}/vulns/${encodeURIComponent(id)}`)
    if (res.status !== 200) throw new Error(`OSV vulns/${id}: HTTP ${res.status}`)
    const n = normalizeOsv(res.json)
    if (n.item.published_at && new Date(n.item.published_at) >= since) results.push(n)
  }
  return { results, truncated, requests: 1 + ids.size }
}
