// Generate: drafts drills from new source items with Claude on Amazon Bedrock and saves the ones
// that pass every check as status "draft" for an editor to review at /editor.
//
// Usage: npm run generate [-- options]
//   --max N        draft from at most N items this run (default GENERATE_MAX_DRAFTS, else 3; at most 10)
//   --item ID      draft from this source item only
//   --dry-run      call the model and print the drafts, write nothing (still costs tokens)
//   --fake-model   use a canned reply instead of Bedrock: no cost, for trying the pipeline locally
//
// Settings (environment):
//   BEDROCK_MODEL_ID           required: a Bedrock inference profile ID, e.g. us.anthropic.claude-opus-4-6-v1
//   AWS_REGION                 Bedrock region (default us-east-1)
//   GENERATE_EFFORT            low | medium | high (default medium)
//   GENERATE_MAX_COST_USD      stop starting new drafts once the run's estimated cost passes this (default 1)
// Writes to the backend in AMPLIFY_BACKEND_URL, else the local stack (see scripts/lib/service-client.mjs).
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { loadDrillFiles } from '../../scripts/lib/drill-files.mjs'
import { splitDrill } from '../../scripts/lib/drill-rules.mjs'
import { serviceClient } from '../../scripts/lib/service-client.mjs'
import { addUsage, costUsd, pricesFor } from './cost.mjs'
import { draftFromItem, MAX_TRIES, nextAnswer } from './draft.mjs'

const { values: opts } = parseArgs({
  options: {
    max: { type: 'string' },
    item: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    'fake-model': { type: 'boolean', default: false },
  },
})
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

// How many approve-or-block drills (drafts and approved) have each answer, to keep them balanced.
const answers = { approve: 0, block: 0 }
for (const r of await must(
  db.from('drills').select('status, drill_solutions(solution)').eq('format', 'approve_block').neq('status', 'rejected'),
  'reading approve-or-block answers',
)) {
  const sol = Array.isArray(r.drill_solutions) ? r.drill_solutions[0] : r.drill_solutions
  const correct = sol?.solution?.approve_block?.correct
  if (correct === 'approve' || correct === 'block') answers[correct]++
}

// Items not drafted yet and not given up on; agent-tool malware and items with ATLAS
// suggestions first, then the newest.
let items
if (opts.item) {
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
  items = items.sort((a, b) => rank(b) - rank(a)).slice(0, max)
}
if (!items.length) {
  console.log('generate: no new source items to draft from. Run `npm run ingest` to fetch more.')
  process.exit(0)
}

const callModel = fake
  ? fakeModel()
  : (await import('./model.mjs')).bedrockModel({
      modelId,
      region: process.env.AWS_REGION || 'us-east-1',
      effort: process.env.GENERATE_EFFORT || 'medium',
    })
const prices = fake ? { input: 0, output: 0, known: true } : pricesFor(modelId)

let runId = null
if (!dryRun) runId = (await must(db.from('generate_runs').insert({ model_id: modelId }).select('id').single(), 'recording the run')).id

const totals = { input_tokens: 0, output_tokens: 0 }
const counts = { tried: 0, drafted: 0, rejected: 0, failed: 0 }
const notes = []
let stoppedForCost = false

console.log(`generate: model ${modelId}, up to ${items.length} item(s)${dryRun ? ', dry run' : ''}`)
for (const item of items) {
  if (costUsd(totals, prices) >= maxCost) {
    stoppedForCost = true
    notes.push(`stopped: estimated cost reached the $${maxCost} limit`)
    break
  }
  counts.tried++
  const answer = nextAnswer(answers)
  const result = await draftFromItem({ item, callModel, ctx: { techniques, tools, examples, slugs }, answer })
  for (const t of result.tries) if (t.usage) addUsage(totals, t.usage)
  const label = `item ${item.id} (${item.source} ${item.source_id})`

  if (!result.ok) {
    const last = result.tries.at(-1)?.problems ?? []
    const modelFailed = result.tries.every((t) => !t.usage)
    if (modelFailed) counts.failed++
    else counts.rejected++
    console.log(`  ${label}: ${modelFailed ? 'model call failed' : 'rejected'} after ${result.tries.length} tries: ${last.slice(0, 3).join('; ')}`)
    notes.push(`${label}: ${last[0] ?? 'unknown problem'}`)
    // Only a draft that failed the checks counts against the item; a Bedrock outage or denied
    // access says nothing about the item, so it is tried again next run.
    if (!dryRun && !modelFailed) await must(db.from('source_items').update({ draft_attempts: (item.draft_attempts ?? 0) + 1 }).eq('id', item.id), 'updating the source item')
    continue
  }

  const { row, solution } = splitDrill(result.drill)
  slugs.add(row.slug)
  if (dryRun) {
    console.log(`  ${label}: would save "${row.title}" (${row.slug})`)
    console.log(JSON.stringify(result.drill, null, 2))
    counts.drafted++
    continue
  }
  try {
    const saved = await must(db.from('drills').insert({ ...row, source_item_id: item.id }).select('id').single(), 'saving the drill')
    await must(db.from('drill_solutions').insert({ drill_id: saved.id, solution }), 'saving the solution')
    await must(db.from('source_items').update({ status: 'drafted', draft_attempts: (item.draft_attempts ?? 0) + 1 }).eq('id', item.id), 'updating the source item')
    counts.drafted++
    if (solution.approve_block) answers[solution.approve_block.correct]++
    const answerNote = solution.approve_block ? `, answer ${solution.approve_block.correct}` : ''
    console.log(`  ${label}: saved draft ${saved.id} "${row.title}" (${solution.attack ?? 'no attack type'}${answerNote})`)
  } catch (e) {
    counts.failed++
    console.error(`  ${label}: ${e.message}`)
    notes.push(`${label}: ${e.message}`)
  }
}

const cost = costUsd(totals, prices)
const costText = prices.known ? `$${cost.toFixed(4)} (estimated)` : 'unknown (no price for this model; set GENERATE_PRICE_INPUT and GENERATE_PRICE_OUTPUT)'
console.log(`generate: drafted ${counts.drafted}, rejected ${counts.rejected}, failed ${counts.failed} of ${counts.tried} tried`)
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

/** A canned, valid reply built from an approved example: exercises everything except Bedrock. */
function fakeModel() {
  let n = 0
  return async (text) => {
    n++
    const format = text.includes('one `approve_block` drill') ? 'approve_block' : 'find_line'
    const example = structuredClone(examples[format])
    delete example.status
    delete example.is_hero
    const reply = { ...example, slug: `practice-draft-${Date.now().toString(36)}-${n}`, title: `Practice draft ${n}: ${example.title}` }
    if (format === 'approve_block' && text.includes('The correct answer for this drill is "approve"')) {
      reply.scenario.approve_block.correct = 'approve'
    }
    return { text: JSON.stringify(reply), stopReason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 }, model: 'fake-model' }
  }
}
