// Drafts one drill from one source item: ask the model, check the reply, retry once with the
// problems listed, and give up after that. Never throws for a model or check failure: the result
// says what happened, so one bad item can't stop the run.
import { factSummary } from '../ingest/relevance.mjs'
import { draftProblems } from './checks.mjs'
import { taskMessage } from './prompt.mjs'

export const MAX_TRIES = 2

/** Malware reports become "should the agent install this?"; vulnerabilities become "find the line". */
export function formatFor(item) {
  return item.kind === 'malware' ? 'approve_block' : 'find_line'
}

function uniqueSlug(slug, itemId, taken) {
  let s = taken.has(slug) ? `${slug}-${itemId}` : slug
  for (let n = 2; taken.has(s); n++) s = `${slug}-${itemId}-${n}`
  return s
}

/**
 * @param {object} p
 * @param {object} p.item         a source_items row
 * @param {(text: string) => Promise<{text: string, stopReason: string, usage: object}>} p.callModel
 * @param {object} p.ctx
 * @param {Map<string, string>} p.ctx.techniques   ATLAS id -> name
 * @param {string[]} p.ctx.tools                    tool slugs
 * @param {Record<string, object>} p.ctx.examples   format -> approved example drill
 * @param {Set<string>} p.ctx.slugs                 slugs already used by drills
 * @param {'approve'|'block'} [p.answer]            approve_block only: the answer the drill must have
 * @returns {Promise<{ok: boolean, drill?: Record<string, any>, tries: {usage?: object, problems: string[]}[]}>}
 */
export async function draftFromItem({ item, callModel, ctx, answer }) {
  const format = formatFor(item)
  const suggested = (item.atlas_suggested ?? []).filter((id) => ctx.techniques.has(id))
  // Fall back to the broad techniques every drill on this site is about.
  const ids = suggested.length ? suggested : ['AML.T0051.001', 'AML.T0010', 'AML.T0011'].filter((id) => ctx.techniques.has(id))
  const techniques = ids.map((id) => ({ id, name: ctx.techniques.get(id) }))
  const checkCtx = {
    format,
    techniqueIds: new Set(ctx.techniques.keys()),
    toolSlugs: new Set(ctx.tools),
    packages: item.packages ?? [],
    answer: format === 'approve_block' ? answer ?? 'block' : undefined,
  }

  const tries = []
  let problems = []
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    const text = taskMessage({
      format,
      fact: factSummary(item),
      techniques,
      tools: ctx.tools,
      example: ctx.examples[format],
      answer: checkCtx.answer,
      problems,
    })
    let reply
    try {
      reply = await callModel(text)
    } catch (e) {
      const status = e?.status ? ` (HTTP ${e.status})` : ''
      tries.push({ problems: [`model call failed${status}: ${String(e?.message ?? e).slice(0, 300)}`] })
      problems = [] // nothing to correct; just try again
      continue
    }
    const t = { usage: reply.usage, problems: [] }
    tries.push(t)
    if (reply.stopReason === 'refusal') {
      t.problems.push('the model declined to write this drill')
      continue
    }
    if (reply.stopReason === 'max_tokens') {
      t.problems.push('the reply was cut off at the token limit')
      continue
    }
    let drill
    try {
      drill = JSON.parse(reply.text)
    } catch {
      t.problems.push('the reply was not valid JSON')
      continue
    }
    drill = { ...drill, status: 'draft', is_hero: false }
    if (typeof drill.slug === 'string') drill.slug = uniqueSlug(drill.slug, item.id, ctx.slugs)
    t.problems = draftProblems(drill, checkCtx)
    if (t.problems.length === 0) return { ok: true, drill, tries }
    problems = t.problems
  }
  return { ok: false, tries }
}

/**
 * Which answer the next approve-or-block draft should have, so players can't learn "always block":
 * "approve" while fewer than a third of the approve-or-block drills (drafts and approved) have it.
 * @param {{approve: number, block: number}} counts
 */
export function nextAnswer(counts) {
  const total = counts.approve + counts.block
  return counts.approve * 3 < total ? 'approve' : 'block'
}
