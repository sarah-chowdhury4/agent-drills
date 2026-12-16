// Pure helpers for the ingest job: which advisories are agent-related, the summary we store
// (our own words, built from structured fields), and rule-based ATLAS suggestions.
import { readFileSync } from 'node:fs'

export function loadRules(path = 'data/agent-packages.json') {
  return JSON.parse(readFileSync(path, 'utf8'))
}

const tokens = (name) => name.toLowerCase().split(/[-_/@.]+/).filter(Boolean)

/**
 * Why an advisory counts as agent-related, or null if it doesn't.
 * item: { ecosystem, packages: [names], cwe_ids: [..] }; text: summary + description, used only here.
 */
export function relevanceReason(item, text, rules) {
  const exact = new Set(Object.values(rules.packages).flat().map((p) => p.toLowerCase()))
  const nameTokens = new Set(rules.name_tokens.map((t) => t.toLowerCase()))
  for (const pkg of item.packages) {
    const lower = pkg.toLowerCase()
    if (exact.has(lower)) return `listed package ${pkg}`
    const hit = tokens(pkg).find((t) => nameTokens.has(t))
    if (hit) return `package name ${pkg} (${hit})`
    const phrase = rules.name_phrases.find((p) => lower.includes(p.toLowerCase()))
    if (phrase) return `package name ${pkg} (${phrase})`
  }
  const cwe = item.cwe_ids.find((c) => rules.cwe_ids.includes(c))
  if (cwe) return cwe
  for (const phrase of rules.text_phrases) {
    // Whole-phrase, case-insensitive; "LLM" must be a word on its own.
    const re = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, phrase === phrase.toUpperCase() ? '' : 'i')
    if (re.test(text ?? '')) return `mentions "${phrase}"`
  }
  return null
}

const ECOSYSTEM_LABEL = { npm: 'npm', pip: 'PyPI', pypi: 'PyPI', actions: 'GitHub Actions', go: 'Go', maven: 'Maven', nuget: 'NuGet', rubygems: 'RubyGems', rust: 'crates.io', composer: 'Packagist' }

export function ecosystemLabel(eco) {
  return ECOSYSTEM_LABEL[String(eco ?? '').toLowerCase()] ?? eco ?? 'unknown ecosystem'
}

function list(names, max = 3) {
  return names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`
}

/** A one-sentence summary in our own words, from structured fields only. */
export function factSummary(item) {
  const eco = ecosystemLabel(item.ecosystem)
  const pkgs = list(item.packages)
  const date = item.published_at ? ` Published ${item.published_at.slice(0, 10)}.` : ''
  if (item.kind === 'malware') return `Malicious ${eco} package reported: ${pkgs}.${date}`
  const sev = item.severity && item.severity !== 'unknown' ? `${item.severity[0].toUpperCase()}${item.severity.slice(1)}-severity` : 'A'
  const cwes = item.cwe_ids.length ? ` (${item.cwe_ids.join(', ')})` : ''
  const fixed = item.facts?.packages?.map((p) => p.patched).filter(Boolean) ?? []
  const fix = fixed.length ? ` Fixed in ${list([...new Set(fixed)])}.` : ' No fixed version listed.'
  const lead = sev === 'A' ? 'A vulnerability' : `${sev} vulnerability`
  return `${lead}${cwes} in ${eco} package ${pkgs}.${fix}${date}`
}

const INJECTION_CWES = new Set(['CWE-77', 'CWE-78', 'CWE-94', 'CWE-95'])

/**
 * Rule-based ATLAS suggestions for the editor to confirm. Only IDs present in `known`
 * (the loaded techniques) are returned, so a renamed or removed technique is never suggested.
 */
export function suggestAtlas(item, text, known) {
  const out = []
  const agentTool = item.packages.some((p) => tokens(p).includes('mcp') || /model-?context-?protocol|agent-skill/i.test(p))
  // Malicious agent tools (MCP servers, skills) have their own sub-techniques.
  if (item.kind === 'malware') out.push(...(agentTool ? ['AML.T0010.005', 'AML.T0011.002'] : ['AML.T0010.001', 'AML.T0011.001']))
  if (item.cwe_ids.includes('CWE-1427') || /prompt injection/i.test(text ?? '')) out.push('AML.T0051')
  if (item.kind === 'vulnerability' && agentTool && item.cwe_ids.some((c) => INJECTION_CWES.has(c))) out.push('AML.T0053')
  return [...new Set(out)].filter((id) => !known || known.has(id))
}

/** The URL of the next page from a GitHub Link header, or null. */
export function nextLink(header) {
  if (!header) return null
  for (const part of header.split(',')) {
    const m = part.match(/<([^>]+)>\s*;\s*rel="next"/)
    if (m) return m[1]
  }
  return null
}
