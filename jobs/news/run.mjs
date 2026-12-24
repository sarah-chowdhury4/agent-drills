// News: reads the sources in data/news-sources.json, keeps articles about attacks on AI coding agents
// and their tools, and stores their headlines and links in news_items for the feed on /drills and
// /feed.xml. Runs daily: many feeds only hold their last day or two of articles.
//
// Usage: npm run news [-- options]
//   --days N       ignore articles older than N days (default 14)
//   --only NAME    read one source (its name in data/news-sources.json)
//   --dry-run      fetch and filter, print what would be checked, write nothing, call no model
//   --fake-model   decide relevance with the keyword filter instead of Claude (no AWS needed)
// Environment: BEDROCK_MODEL_ID (or NEWS_MODEL_ID), AWS_REGION, NEWS_MAX_COST_USD (default 0.5),
// JINA_API_KEY (optional; raises r.jina.ai's rate limit). Writes to AMPLIFY_BACKEND_URL, else the
// local stack. Only headlines, links, dates and our own summaries are stored, never article text.
import dns from 'node:dns'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { serviceClient } from '../../scripts/lib/service-client.mjs'
import { addUsage, costUsd, pricesFor } from '../generate/cost.mjs'
import { MAX_LINK_LENGTH, linkBatches } from './batches.mjs'
import { BATCH_SIZE, SYSTEM_PROMPT, checkMessage, checkSchema, decisions, slugify } from './check.mjs'
import { fetchJina, fetchText, parseFeed, parseJinaArticle, parseJinaListing } from './fetch.mjs'
import { keywordReason } from './filter.mjs'

// Some sites answer slowly or not at all over IPv6 from some networks; IPv4 first avoids a timeout.
dns.setDefaultResultOrder('ipv4first')

const JINA_ARTICLES_PER_RUN = 10 // new articles read through r.jina.ai per run, to stay inside its free limit
const MAX_TO_CHECK = 100

const { values: opts } = parseArgs({
  options: {
    days: { type: 'string', default: '14' },
    only: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    'fake-model': { type: 'boolean', default: false },
  },
})
const dryRun = opts['dry-run']
const fake = opts['fake-model']
const cutoff = Date.now() - Number(opts.days) * 24 * 3600 * 1000
const modelId = process.env.NEWS_MODEL_ID || process.env.BEDROCK_MODEL_ID
if (!dryRun && !fake && !modelId) {
  console.error('news: set BEDROCK_MODEL_ID (or NEWS_MODEL_ID), or run with --fake-model or --dry-run.')
  process.exit(1)
}
const maxCost = Number(process.env.NEWS_MAX_COST_USD || 0.5)

const sources = JSON.parse(readFileSync('data/news-sources.json', 'utf8')).sources.filter((s) => !opts.only || s.name === opts.only)
if (!sources.length) {
  console.error(`news: no source named "${opts.only}" in data/news-sources.json`)
  process.exit(1)
}

const db = serviceClient()
async function must(query, what) {
  const res = await query
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  return res.data
}

async function knownUrls(urls) {
  const known = new Set()
  for (const batch of linkBatches(urls)) {
    for (const r of await must(db.from('news_items').select('url').in('url', batch), 'reading known articles')) known.add(r.url)
  }
  return known
}

const notes = []
const counts = { fetched: 0, new: 0, checked: 0, relevant: 0 }
let runId = null
if (!dryRun) runId = (await must(db.from('news_runs').insert({}).select('id').single(), 'recording the run')).id

// 1. Fetch every source. One failing source is noted and skipped.
const fresh = [] // {source, title, url, published, text}
let jinaArticles = 0
for (const src of sources) {
  try {
    let items
    if (src.feed) {
      items = parseFeed(await fetchText(src.feed))
    } else {
      const links = parseJinaListing(await fetchJina(src.listing), src.link_pattern).filter((l) => l.url.length <= MAX_LINK_LENGTH)
      const known = dryRun ? new Set() : await knownUrls(links.map((l) => l.url))
      items = []
      for (const l of links.filter((x) => !known.has(x.url))) {
        if (jinaArticles >= JINA_ARTICLES_PER_RUN) break
        jinaArticles++
        const a = parseJinaArticle(await fetchJina(l.url))
        items.push({ title: a.title || l.title, url: l.url, published: a.published, text: a.text })
      }
    }
    const recent = items.filter((i) => i.url.length <= MAX_LINK_LENGTH && (!i.published || i.published.getTime() >= cutoff))
    counts.fetched += recent.length
    for (const i of recent) fresh.push({ ...i, source: src.name })
    console.log(`  ${src.name}: ${recent.length} recent of ${items.length}`)
  } catch (e) {
    console.log(`  ${src.name}: failed (${e.message})`)
    notes.push(`${src.name}: ${e.message}`)
  }
}

// 2. Drop articles already stored and those the keyword filter rejects.
const byUrl = new Map()
for (const i of fresh) if (!byUrl.has(i.url)) byUrl.set(i.url, i)
const known = dryRun ? new Set() : await knownUrls([...byUrl.keys()])
const candidates = [...byUrl.values()].filter((i) => !known.has(i.url) && keywordReason(i))
console.log(`news: ${counts.fetched} recent articles, ${candidates.length} new ones pass the keyword filter`)

if (dryRun) {
  for (const c of candidates) console.log(`  [${c.source}] ${c.title}  (${keywordReason(c)})`)
  process.exit(0)
}

// 3. Store the new candidates unchecked, so a failed model call leaves them for the next run.
if (candidates.length) {
  const rows = candidates.map((c) => ({ url: c.url, source: c.source, title: c.title.slice(0, 300), published_at: c.published?.toISOString() ?? null }))
  const inserted = await must(db.from('news_items').upsert(rows, { onConflict: 'url', ignoreDuplicates: true }).select('id'), 'saving new articles')
  counts.new = inserted.length
}

// 4. Check everything still unchecked (this run's and any left over), in batches.
const pending = await must(
  db.from('news_items').select('id, url, source, title').eq('status', 'new').order('sort_at', { ascending: false }).limit(MAX_TO_CHECK),
  'reading unchecked articles',
)
const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString()
const topics = new Map()
for (const r of await must(
  db.from('news_items').select('topic, title').eq('status', 'relevant').gte('sort_at', twoWeeksAgo).order('sort_at', { ascending: false }),
  'reading recent topics',
)) {
  if (r.topic && !topics.has(r.topic)) topics.set(r.topic, r.title)
}

const callModel = fake ? fakeModel() : await bedrock()
const prices = fake ? { input: 0, output: 0, known: true } : pricesFor(modelId)
const totals = { input_tokens: 0, output_tokens: 0 }
let ok = true

for (let i = 0; i < pending.length; i += BATCH_SIZE) {
  if (costUsd(totals, prices) >= maxCost) {
    notes.push(`stopped: estimated cost reached the $${maxCost} limit`)
    ok = false
    break
  }
  const batch = pending.slice(i, i + BATCH_SIZE).map((r) => ({ ...r, text: byUrl.get(r.url)?.text ?? '' }))
  let reply
  try {
    reply = await callModel(checkMessage(batch, [...topics].map(([topic, title]) => ({ topic, title }))))
  } catch (e) {
    notes.push(`model call failed: ${String(e?.message ?? e).slice(0, 200)}`)
    ok = false
    break
  }
  if (reply.usage) addUsage(totals, reply.usage)
  if (reply.stopReason !== 'end_turn') notes.push(`a batch ended with ${reply.stopReason}`)
  const decided = decisions(reply.text, batch.length)
  for (const [j, d] of decided.entries()) {
    if (!d) continue
    await must(db.from('news_items').update({ ...d, checked_at: new Date().toISOString() }).eq('id', batch[j].id), 'saving a decision')
    counts.checked++
    if (d.status === 'relevant') {
      counts.relevant++
      if (!topics.has(d.topic)) topics.set(d.topic, batch[j].title)
      console.log(`  relevant: [${batch[j].source}] ${batch[j].title} -> ${d.topic}`)
    }
  }
}

const cost = costUsd(totals, prices)
console.log(`news: checked ${counts.checked}, relevant ${counts.relevant}; cost $${cost.toFixed(4)} (estimated)`)
if (notes.length) console.log(`news: notes:\n  ${notes.join('\n  ')}`)
const res = await db
  .from('news_runs')
  .update({ ...counts, ok: ok && notes.every((n) => !n.startsWith('model')), cost_usd: Number(cost.toFixed(4)), finished_at: new Date().toISOString(), notes: notes.join('\n').slice(0, 2000) || null })
  .eq('id', runId)
if (res.error) console.error(`news: could not record the run result: ${res.error.message}`)
if (!ok) process.exitCode = 1

async function bedrock() {
  const { bedrockModel } = await import('../generate/model.mjs')
  return bedrockModel({ modelId, region: process.env.AWS_REGION || 'us-east-1', effort: 'low', system: SYSTEM_PROMPT, schema: checkSchema(), maxTokens: 8000 })
}

/** Stands in for Claude: an article is relevant when its headline passes the keyword filter. */
function fakeModel() {
  return async (text) => {
    const articles = [...text.matchAll(/^(\d+)\. \[[^\]]+\] (.+)$/gm)].map((m) => ({ number: Number(m[1]), title: m[2] }))
    const reply = articles.map((a) => {
      const relevant = Boolean(keywordReason({ title: a.title }))
      return { number: a.number, relevant, summary: relevant ? `Practice summary for: ${a.title}` : '', attack: null, topic: relevant ? slugify(a.title).slice(0, 40) : 'none' }
    })
    return { text: JSON.stringify({ articles: reply }), stopReason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 } }
  }
}
