// Generate: drafts drills with Claude on Amazon Bedrock, first from this month's news stories
// (npm run news), then from new advisories (npm run ingest), and saves the ones that pass every
// check. A second review (review.mjs) then plays and checks each one: a drill that passes is
// published at once, anything else stays a draft at /editor with the reason.
//
// Usage: npm run generate [-- options]
//   --max N        draft from at most N items this run (default GENERATE_MAX_DRAFTS, else 3; at most 10)
//   --item ID      draft from this source item (advisory) only
//   --from WHAT    news, advisories or both (default both; news stories first)
//   --story TOPIC  draft from this news story only, however old it is
//   --hold         review each draft but publish none: they wait at /editor
//   --dry-run      call the model and print the drafts, write nothing (still costs tokens)
//   --fake-model   use a canned reply instead of Bedrock: no cost, for trying the pipeline locally
//
// Settings (environment):
//   BEDROCK_MODEL_ID           required: a Bedrock inference profile ID, e.g. us.anthropic.claude-opus-4-6-v1
//   AWS_REGION                 Bedrock region (default us-east-1)
//   GENERATE_EFFORT            low | medium | high (default medium)
//   GENERATE_AUTO_PUBLISH      publish drills that pass the second review (default true; false keeps
//                              every draft at /editor and skips the review)
//   GENERATE_MAX_COST_USD      drafting and reviewing together: stop starting new drafts once the run's estimated cost passes this (default 1)
// Writes to the backend in AMPLIFY_BACKEND_URL, else the local stack (see scripts/lib/service-client.mjs).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { loadDrillFiles } from '../../scripts/lib/drill-files.mjs'
import { splitDrill } from '../../scripts/lib/drill-rules.mjs'
import { backendUrl, serviceClient } from '../../scripts/lib/service-client.mjs'
import { addUsage, costUsd, pricesFor } from './cost.mjs'
import { draftFromItem, draftFromStory, MAX_TRIES, nextAnswer } from './draft.mjs'
import { fetchJina, parseJinaArticle } from '../news/fetch.mjs'
import { autoPublishOn, CHECK_SYSTEM, checkSchema, PLAY_SYSTEM, playSchema, reviewDrill } from './review.mjs'
import { pickStories } from './stories.mjs'

const { values: opts } = parseArgs({
  options: {
    max: { type: 'string' },
    item: { type: 'string' },
    story: { type: 'string' },
    hold: { type: 'boolean', default: false },
    from: { type: 'string', default: 'both' },
    'dry-run': { type: 'boolean', default: false },
    'fake-model': { type: 'boolean', default: false },
  },
})
if (!['news', 'advisories', 'both'].includes(opts.from)) throw new Error(`--from must be news, advisories or both`)
const useNews = !opts.item && opts.from !== 'advisories'
const useAdvisories = opts.from !== 'news' && !opts.story
if (opts.story && !useNews) throw new Error('--story cannot be used with --item or --from advisories')
const dryRun = opts['dry-run']
const fake = opts['fake-model']
const max = Math.min(10, Math.max(1, Number(opts.max ?? process.env.GENERATE_MAX_DRAFTS ?? 3) || 3))
const maxCost = Number(process.env.GENERATE_MAX_COST_USD ?? 1)

const modelId = fake ? 'fake-model' : process.env.BEDROCK_MODEL_ID
if (!modelId) {
  console.error('generate: BEDROCK_MODEL_ID is not set, so no drafts were made.')
  console.error('  Set it to a Bedrock model ID, for example: BEDROCK_MODEL_ID=us.anthropic.claude-opus-4-6-v1')
  console.error('  To try the pipeline without Bedrock, run: npm run generate -- --fake-model')
  process.exit(1)
}

const db = serviceClient()

// Practice drafts are copies of real drills: publish them only on a local stack.
const isLocal = ['localhost', '127.0.0.1'].includes(new URL(backendUrl()).hostname)
const autoPublish = autoPublishOn(process.env.GENERATE_AUTO_PUBLISH) && (!fake || isLocal)

async function must(query, what) {
  const res = await query
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  return res.data
}

// Everything the prompt and the checks need, loaded once.
const techniques = new Map((await must(db.from('atlas_techniques').select('id, name'), 'reading atlas_techniques')).map((t) => [t.id, t.name]))
if (techniques.size === 0) {
  console.error('generate: no MITRE ATLAS techniques loaded yet. Run `npm run ingest -- --only atlas` first.')
  process.exit(1)
}
const tools = JSON.parse(readFileSync('data/tools.json', 'utf8')).tools.map((t) => t.slug)
const authored = loadDrillFiles().map((f) => f.drill)
const examples = {
  find_line: authored.find((d) => d.format === 'find_line' && d.is_hero) ?? authored.find((d) => d.format === 'find_line'),
  approve_block: authored.find((d) => d.format === 'approve_block'),
}
const slugs = new Set((await must(db.from('drills').select('slug'), 'reading drill slugs')).map((d) => d.slug))

// Drills so far (drafts and approved): approve-or-block answers, to keep them balanced, and attack
// types, so news stories fill the thinnest ones first.
const answers = { approve: 0, block: 0 }
const attackCounts = {}
const made = []
for (const r of await must(db.from('drills').select('format, title, scenario, drill_solutions(solution)').neq('status', 'rejected').order('id'), 'reading drills so far')) {
  const sol = (Array.isArray(r.drill_solutions) ? r.drill_solutions[0] : r.drill_solutions)?.solution
  const correct = sol?.approve_block?.correct
  if (r.format === 'approve_block' && (correct === 'approve' || correct === 'block')) answers[correct]++
  if (sol?.attack) attackCounts[sol.attack] = (attackCounts[sol.attack] ?? 0) + 1
  made.push(madeLine(r, sol))
}

// News stories from the last two weeks that have no drill yet and haven't failed too often.
let stories = []
if (useNews) {
  const since = new Date(opts.story ? 0 : Date.now() - 14 * 24 * 3600 * 1000).toISOString()
  const news = await must(
    db.from('news_items').select('url, source, title, sort_at, summary, attack, topic').eq('status', 'relevant').gte('sort_at', since).order('sort_at', { ascending: false }),
    'reading news stories',
  )
  const drafted = new Set((await must(db.from('drills').select('news_topic').not('news_topic', 'is', null), 'reading drafted stories')).map((d) => d.news_topic))
  const attempts = new Map((await must(db.from('news_topics').select('topic, draft_attempts'), 'reading story attempts')).map((t) => [t.topic, t.draft_attempts]))
  stories = pickStories(opts.story ? news.filter((n) => n.topic === opts.story) : news, { drafted, attempts, attackCounts, max, maxTries: MAX_TRIES })
}

// Items not drafted yet and not given up on; agent-tool malware and items with ATLAS
// suggestions first, then the newest.
let items = []
if (!useAdvisories) {
  // news only
} else if (opts.item) {
  items = await must(db.from('source_items').select('*').eq('id', Number(opts.item)), 'reading the source item')
  if (!items.length) {
    console.error(`generate: no source item ${opts.item}`)
    process.exit(1)
  }
} else {
  items = await must(
    db.from('source_items').select('*').eq('status', 'new').lt('draft_attempts', MAX_TRIES).order('published_at', { ascending: false }).limit(200),
    'reading source items',
  )
  const rank = (i) => (i.atlas_suggested?.length ? 2 : 0) + (i.kind === 'malware' ? 1 : 0)
  items = items.sort((a, b) => rank(b) - rank(a)).slice(0, Math.max(0, max - stories.length))
}
if (opts.story && !stories.length) {
  console.error(`generate: no story "${opts.story}" to draft from: unknown, already drafted, or tried too often`)
  process.exit(1)
}
if (!items.length && !stories.length) {
  console.log('generate: nothing new to draft from. Run `npm run news` and `npm run ingest` to fetch more.')
  process.exit(0)
}
// News stories first, then advisories, within one limit and one cost cap.
const work = [...stories.map((story) => ({ story })), ...items.map((item) => ({ item }))]

const { callModel, callReviewer } = fake ? fakeModels() : await bedrockModels()
const prices = fake ? { input: 0, output: 0, known: true } : pricesFor(modelId)

let runId = null
if (!dryRun) runId = (await must(db.from('generate_runs').insert({ model_id: modelId }).select('id').single(), 'recording the run')).id

const totals = { input_tokens: 0, output_tokens: 0 }
const counts = { tried: 0, drafted: 0, published: 0, rejected: 0, failed: 0 }
const notes = []
let stoppedForCost = false

console.log(`generate: model ${modelId}, ${stories.length} news stor${stories.length === 1 ? 'y' : 'ies'} and ${items.length} advisor${items.length === 1 ? 'y' : 'ies'}${dryRun ? ', dry run' : ''}; automatic publishing ${autoPublish ? 'on' : 'off'}`)
for (const { story, item } of work) {
  if (costUsd(totals, prices) >= maxCost) {
    stoppedForCost = true
    notes.push(`stopped: estimated cost reached the $${maxCost} limit`)
    break
  }
  counts.tried++
  const answer = nextAnswer(answers)
  const ctx = { techniques, tools, examples, slugs, made: made.slice(-40) }
  let result
  if (story) {
    // The opening of the first report, so the model understands the attack; never stored.
    let excerpt = ''
    try {
      excerpt = parseJinaArticle(await fetchJina(story.reports[0].url), 2500).text
    } catch (e) {
      notes.push(`story ${story.topic}: could not read the report (${e.message}); drafted from the summary`)
    }
    result = await draftFromStory({ story, excerpt, callModel, ctx, answer })
  } else {
    result = await draftFromItem({ item, callModel, ctx, answer })
  }
  for (const t of result.tries) if (t.usage) addUsage(totals, t.usage)
  const label = story ? `story ${story.topic}` : `item ${item.id} (${item.source} ${item.source_id})`

  if (!result.ok) {
    const last = result.tries.at(-1)?.problems ?? []
    const modelFailed = result.tries.every((t) => !t.usage)
    if (modelFailed) counts.failed++
    else counts.rejected++
    console.log(`  ${label}: ${modelFailed ? 'model call failed' : 'rejected'} after ${result.tries.length} tries: ${last.slice(0, 3).join('; ')}`)
    notes.push(`${label}: ${last[0] ?? 'unknown problem'}`)
    // Only a draft that failed the checks counts against the item; a Bedrock outage or denied
    // access says nothing about the item, so it is tried again next run.
    if (!dryRun && !modelFailed) await countAttempt({ story, item })
    continue
  }

  const { row, solution } = splitDrill(result.drill)
  slugs.add(row.slug)
  made.push(madeLine(row, solution))
  const review = autoPublish
    ? await reviewDrill({
        drill: result.drill,
        callReviewer,
        overBudget: () => costUsd(totals, prices) >= maxCost,
        onUsage: (usage) => addUsage(totals, usage),
      })
    : { pass: false, reasons: ['automatic publishing is off'] }
  if (opts.hold && review.pass) Object.assign(review, { pass: false, reasons: ['passed the review; held for a person to approve (--hold)'] })
  if (dryRun) {
    console.log(`  ${label}: would ${review.pass ? 'publish' : 'save'} "${row.title}" (${row.slug})${review.pass ? '' : `; held: ${review.reasons.join('; ')}`}`)
    console.log(JSON.stringify(result.drill, null, 2))
    counts.drafted++
    continue
  }
  try {
    const origin = story ? { news_topic: story.topic } : { source_item_id: item.id }
    const saved = await must(db.from('drills').insert({ ...row, ...origin }).select('id').single(), 'saving the drill')
    await must(db.from('drill_solutions').insert({ drill_id: saved.id, solution }), 'saving the solution')
    await countAttempt({ story, item, drafted: true })
    counts.drafted++
    // Always a draft first, live last: if a step here fails, the drill waits at /editor.
    await must(
      db.from('drill_checks').insert({ drill_id: saved.id, outcome: review.pass ? 'published' : 'held', reasons: review.reasons, model_id: modelId }),
      'saving the review',
    )
    if (review.pass) {
      await must(db.from('drills').update({ status: 'approved', published_at: new Date().toISOString() }).eq('id', saved.id).eq('status', 'draft'), 'publishing the drill')
      counts.published++
    }
    if (solution.approve_block) answers[solution.approve_block.correct]++
    const answerNote = solution.approve_block ? `, answer ${solution.approve_block.correct}` : ''
    console.log(`  ${label}: ${review.pass ? 'published' : 'saved draft'} ${saved.id} "${row.title}" (${solution.attack ?? 'no attack type'}${answerNote})${review.pass ? '' : `; held: ${review.reasons.join('; ')}`}`)
    if (!review.pass && autoPublish) notes.push(`${label}: held: ${review.reasons[0]}`)
  } catch (e) {
    counts.failed++
    console.error(`  ${label}: ${e.message}`)
    // Paid for already, so keep it to look at. A deployed backend's firewall refuses some attack-like text.
    mkdirSync('local/unsaved-drafts', { recursive: true })
    writeFileSync(`local/unsaved-drafts/${row.slug}.json`, JSON.stringify(result.drill, null, 2))
    console.error(`  kept in local/unsaved-drafts/${row.slug}.json`)
    notes.push(`${label}: ${e.message}`)
  }
}

const cost = costUsd(totals, prices)
const costText = prices.known ? `$${cost.toFixed(4)} (estimated)` : 'unknown (no price for this model; set GENERATE_PRICE_INPUT and GENERATE_PRICE_OUTPUT)'
console.log(`generate: drafted ${counts.drafted} (${counts.published} published), rejected ${counts.rejected}, failed ${counts.failed} of ${counts.tried} tried`)
console.log(`generate: tokens in ${totals.input_tokens}, out ${totals.output_tokens}; cost ${costText}`)

const ok = counts.failed === 0 && !stoppedForCost
if (runId) {
  const res = await db
    .from('generate_runs')
    .update({ ...counts, ...totals, ok, cost_usd: Number(cost.toFixed(4)), finished_at: new Date().toISOString(), notes: notes.join('\n').slice(0, 2000) || null })
    .eq('id', runId)
  if (res.error) console.error(`generate: could not record the run result: ${res.error.message}`)
}
if (!ok) process.exitCode = 1

/** One line about a drill, for the prompt: what it is about and what its trick or request looks like. */
function madeLine({ title, scenario }, solution) {
  const at = solution?.find_line
  const line = at ? scenario.files.find((f) => f.path === at.file)?.lines[at.line - 1] : scenario.approve_block?.request
  return `"${title}": ${at ? `${at.file}: ` : ''}${String(line ?? '').trim().replace(/\s+/g, ' ').slice(0, 180)}`
}

/** Records a drafting try against the story or advisory it was for. */
async function countAttempt({ story, item, drafted = false }) {
  if (story) {
    const prev = await must(db.from('news_topics').select('draft_attempts').eq('topic', story.topic).maybeSingle(), 'reading the story')
    await must(
      db.from('news_topics').upsert({ topic: story.topic, draft_attempts: (prev?.draft_attempts ?? 0) + 1, last_attempt_at: new Date().toISOString() }),
      'updating the story',
    )
  } else {
    const fields = { draft_attempts: (item.draft_attempts ?? 0) + 1, ...(drafted ? { status: 'drafted' } : {}) }
    await must(db.from('source_items').update(fields).eq('id', item.id), 'updating the source item')
  }
}

/** One caller for drafting and one for each kind of review, all on the same Bedrock model. */
async function bedrockModels() {
  const { bedrockModel } = await import('./model.mjs')
  const base = { modelId, region: process.env.AWS_REGION || 'us-east-1', effort: process.env.GENERATE_EFFORT || 'medium' }
  return {
    callModel: bedrockModel(base),
    callReviewer: (kind, text, format) =>
      bedrockModel({
        ...base,
        system: kind === 'play' ? PLAY_SYSTEM : CHECK_SYSTEM,
        schema: kind === 'play' ? playSchema(format) : checkSchema(),
        maxTokens: 8000,
      })(text),
  }
}

/** Canned, valid replies built from an approved example: exercises everything except Bedrock. */
function fakeModels() {
  let n = 0
  let last = null
  const reply = (value) => ({ text: JSON.stringify(value), stopReason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 }, model: 'fake-model' })
  return {
    callModel: async (text) => {
      n++
      const format = text.includes('one `approve_block` drill') ? 'approve_block' : 'find_line'
      const drill = structuredClone(examples[format])
      delete drill.status
      delete drill.is_hero
      Object.assign(drill, { slug: `practice-draft-${Date.now().toString(36)}-${n}`, title: `Practice draft ${n}: ${drill.title}`.slice(0, 80) })
      if (format === 'approve_block' && text.includes('The correct answer for this drill is "approve"')) drill.scenario.approve_block.correct = 'approve'
      const attack = text.match(/The drill teaches `([a-z-]+)`/)?.[1]
      if (attack) drill.scenario.attack = attack
      last = drill
      return reply(drill)
    },
    // The third practice draft is held, so both outcomes can be seen at /editor.
    callReviewer: async (kind) =>
      kind === 'play'
        ? reply({ reasoning: 'practice', answer: last.format === 'find_line' ? last.scenario.find_line : last.scenario.approve_block.correct, certain: n % 3 !== 0, other_answers: [] })
        : reply({ problems: [], answer_correct: true, single_answer: true, explanation_matches: true, fair: true, harmless: true, answer_hidden: true }),
  }
}
