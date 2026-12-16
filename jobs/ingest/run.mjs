// Ingest: fetches new advisories about agent-related packages, keeps the relevant ones as facts
// (source_items), and refreshes the MITRE ATLAS techniques.
//
// Usage: npm run ingest [-- options]
//   --days N      look back N days instead of "since the last successful run" (first run: 60)
//   --dry-run     fetch and filter, print what would be stored, write nothing
//   --only S      run one source: github, osv or atlas
// Writes to the backend in AMPLIFY_BACKEND_URL, else the local stack. GITHUB_TOKEN raises
// GitHub's rate limit (60 requests an hour without it).
import { parseArgs } from 'node:util'
import { serviceClient } from '../../scripts/lib/service-client.mjs'
import { fetchAtlas } from './atlas.mjs'
import { fetchGithub } from './github.mjs'
import { fetchOsv } from './osv.mjs'
import { factSummary, loadRules, relevanceReason, suggestAtlas } from './relevance.mjs'

const FIRST_RUN_DAYS = 60
const OVERLAP_MS = 24 * 3600 * 1000 // re-read a day so nothing published mid-run is missed; dedupe drops repeats

const { values: opts } = parseArgs({
  options: { days: { type: 'string' }, 'dry-run': { type: 'boolean', default: false }, only: { type: 'string' } },
})
const dryRun = opts['dry-run']
const sources = opts.only ? [opts.only] : ['atlas', 'github', 'osv']
for (const s of sources) if (!['atlas', 'github', 'osv'].includes(s)) throw new Error(`unknown source: ${s}`)

const db = serviceClient()
const rules = loadRules()

async function sinceFor(source) {
  if (opts.days) return new Date(Date.now() - Number(opts.days) * 24 * 3600 * 1000)
  const last = await db.from('ingest_runs').select('started_at').eq('source', source).eq('ok', true).order('started_at', { ascending: false }).limit(1).maybeSingle()
  if (last.error) throw new Error(`reading ingest_runs: ${last.error.message}`)
  if (last.data) return new Date(new Date(last.data.started_at).getTime() - OVERLAP_MS)
  return new Date(Date.now() - FIRST_RUN_DAYS * 24 * 3600 * 1000)
}

async function startRun(source, since) {
  if (dryRun) return null
  const run = await db.from('ingest_runs').insert({ source, since: since.toISOString() }).select('id').single()
  if (run.error) throw new Error(`recording run: ${run.error.message}`)
  return run.data.id
}

async function finishRun(id, fields) {
  if (!id) return
  const res = await db.from('ingest_runs').update({ ...fields, finished_at: new Date().toISOString() }).eq('id', id)
  if (res.error) console.error(`  could not record the run result: ${res.error.message}`)
}

async function knownTechniques() {
  const res = await db.from('atlas_techniques').select('id')
  if (res.error) throw new Error(`reading atlas_techniques: ${res.error.message}`)
  return new Set(res.data.map((t) => t.id))
}

async function runAtlas() {
  const runId = await startRun('atlas', new Date())
  try {
    const techniques = await fetchAtlas()
    if (!dryRun) {
      const res = await db.from('atlas_techniques').upsert(techniques.map((t) => ({ ...t, updated_at: new Date().toISOString() })), { onConflict: 'id' })
      if (res.error) throw new Error(res.error.message)
    }
    const version = techniques[0]?.version ?? 'unknown'
    console.log(`atlas: ${techniques.length} techniques (ATLAS ${version})${dryRun ? ' (dry run)' : ''}`)
    await finishRun(runId, { ok: true, fetched: techniques.length, notes: `ATLAS ${version}` })
  } catch (e) {
    console.error(`atlas: failed: ${e.message}`)
    await finishRun(runId, { ok: false, notes: e.message.slice(0, 500) })
    process.exitCode = 1
  }
}

async function runAdvisories(source) {
  const since = await sinceFor(source)
  const runId = await startRun(source, since)
  try {
    const { results, truncated } = source === 'github' ? await fetchGithub(since) : await fetchOsv(since, rules)
    const known = await knownTechniques()
    const relevant = []
    for (const r of results) {
      if (r.withdrawn) continue
      const reason = relevanceReason(r.item, r.text, rules)
      if (!reason) continue
      const item = { ...r.item, atlas_suggested: suggestAtlas(r.item, r.text, known.size ? known : null) }
      item.summary = factSummary(item)
      item.facts = { ...item.facts, relevance: reason }
      relevant.push(item)
    }
    // The same advisory can appear twice in one fetch (e.g. two ecosystems); keep one.
    const unique = [...new Map(relevant.map((i) => [`${i.source}:${i.source_id}`, i])).values()]

    let added = 0
    if (dryRun) {
      for (const i of unique) console.log(`  ${i.source_id}  ${i.summary}  [${i.facts.relevance}]${i.atlas_suggested.length ? `  ATLAS? ${i.atlas_suggested.join(', ')}` : ''}`)
    } else if (unique.length) {
      const res = await db.from('source_items').upsert(unique, { onConflict: 'source,source_id', ignoreDuplicates: true }).select('id')
      if (res.error) throw new Error(`saving source items: ${res.error.message}`)
      added = res.data.length
    }
    const counts = { fetched: results.length, relevant: unique.length, new: added, skipped: unique.length - added }
    const stored = dryRun ? `would store up to ${counts.relevant} (dry run: duplicates not checked)` : `new ${counts.new}, skipped ${counts.skipped}`
    console.log(
      `${source}: fetched ${counts.fetched}, relevant ${counts.relevant}, ${stored} (since ${since.toISOString().slice(0, 10)})` +
        `${truncated ? ' - cut short, next run starts from the same date' : ''}`,
    )
    await finishRun(runId, { ok: !truncated, ...counts, notes: truncated ? 'cut short (rate limit or page limit)' : null })
  } catch (e) {
    console.error(`${source}: failed: ${e.message}`)
    await finishRun(runId, { ok: false, notes: e.message.slice(0, 500) })
    process.exitCode = 1
  }
}

// ATLAS first, so the advisory sources can suggest only techniques that exist.
for (const source of sources) {
  if (source === 'atlas') await runAtlas()
  else await runAdvisories(source)
}
