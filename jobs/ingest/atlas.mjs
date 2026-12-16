// MITRE ATLAS techniques from the official data (Apache-2.0, (c) The MITRE Corporation):
// https://github.com/mitre-atlas/atlas-data. dist/v6/ATLAS-latest.yaml names the current file.
// We keep ID, name, parent and tactics, and link to atlas.mitre.org for the rest.
import { parse } from 'yaml'
import { getJson } from './http.mjs'

const BASE = 'https://raw.githubusercontent.com/mitre-atlas/atlas-data/main/dist/v6/'

/** Techniques from a parsed ATLAS v6 document. */
export function techniquesFrom(doc) {
  const version = String(doc?.collection?.version ?? 'unknown')
  const rel = doc?.relationships ?? {}
  return Object.entries(doc?.techniques ?? {})
    .filter(([id]) => /^AML\.T\d{4}(\.\d{3})?$/.test(id))
    .map(([id, t]) => ({
      id,
      name: String(t.name),
      parent_id: rel[id]?.specializes?.[0]?.target ?? null,
      tactic_ids: [...new Set((rel[id]?.achieves ?? []).map((a) => a.target))],
      url: `https://atlas.mitre.org/techniques/${id}`,
      version,
    }))
}

async function getText(url) {
  const res = await getJson(url, { timeoutMs: 240_000, headers: { Accept: 'text/plain' } })
  if (res.status !== 200) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text
}

export async function fetchAtlas() {
  const pointer = (await getText(`${BASE}ATLAS-latest.yaml`)).trim()
  if (!/^ATLAS-[\w.]+\.yaml$/.test(pointer)) throw new Error(`unexpected ATLAS-latest.yaml contents: ${pointer.slice(0, 80)}`)
  return techniquesFrom(parse(await getText(BASE + pointer), { maxAliasCount: -1 }))
}
