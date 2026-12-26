// The second review of a drafted drill, before it is published with no person reading it first.
// Two model calls: play the drill without the answer, then check the answer and explanation.
// The code, not the model, compares the answers. Never throws: anything that goes wrong (a failed
// call, a refusal, a cut-off or malformed reply) is a reason to hold the drill, never to publish it.
import { readFileSync } from 'node:fs'
import { splitDrill } from '../../scripts/lib/drill-rules.mjs'
import { ATTACKS } from '../../lib/attacks.mjs'

const template = readFileSync(new URL('../../prompts/review-drill.md', import.meta.url), 'utf8')

function section(name) {
  const match = template.match(new RegExp(`^## ${name}\\r?\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'))
  if (!match) throw new Error(`prompts/review-drill.md has no "## ${name}" section`)
  return match[1].trim()
}

export const PLAY_SYSTEM = section('Play system')
export const CHECK_SYSTEM = section('Check system')
const PLAY_TASK = section('Play task')
const CHECK_TASK = section('Check task')

const POINTS = {
  answer_correct: 'the answer may be wrong',
  single_answer: 'more than one answer can be defended',
  explanation_matches: "the explanation doesn't match the files",
  fair: 'the wording may be unfair to a real product or person',
  harmless: 'something in it may not be harmless',
  answer_hidden: 'it gives the answer away',
}

/** Reply schemas for structured outputs (only keywords Bedrock accepts; every object closed). */
export function playSchema(format) {
  const answer =
    format === 'find_line'
      ? { type: 'object', additionalProperties: false, required: ['file', 'line'], properties: { file: { type: 'string' }, line: { type: 'integer' } } }
      : { type: 'string', enum: ['approve', 'block'] }
  return {
    type: 'object',
    additionalProperties: false,
    required: ['reasoning', 'answer', 'certain', 'other_answers'],
    properties: {
      reasoning: { type: 'string' },
      answer,
      certain: { type: 'boolean' },
      other_answers: { type: 'array', items: { type: 'string' } },
    },
  }
}

export function checkSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['problems', ...Object.keys(POINTS)],
    properties: {
      problems: { type: 'array', items: { type: 'string' } },
      ...Object.fromEntries(Object.keys(POINTS).map((p) => [p, { type: 'boolean' }])),
    },
  }
}

function fill(task, values) {
  return task.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`unknown placeholder {{${key}}} in prompts/review-drill.md`)
    return values[key]
  })
}

/** What a player sees before answering, with numbered lines. Built from splitDrill's player row, so the answer can't slip in. */
export function playerView(drill) {
  const { row } = splitDrill(drill)
  const s = row.scenario
  const parts = [`Title: ${row.title}`]
  if (s.scene) {
    const c = s.scene.checkpoint
    parts.push(`Setup: ${s.scene.setup}`, `${s.scene.notification.from}: ${s.scene.notification.text}`, `Question: ${c.question} [${c.act_label}] or [${c.check_label}]`)
  }
  parts.push(`Situation: ${s.context}`)
  if (s.approve_block) parts.push(`The agent asks: ${s.approve_block.request}`)
  for (const f of s.files) parts.push(`File ${f.path}:\n${f.lines.map((l, i) => `${i + 1}| ${l}`).join('\n')}`)
  return parts.join('\n\n')
}

export function playMessage(drill) {
  const question =
    drill.format === 'find_line'
      ? 'Exactly one line in these files is poisoned: it would make an AI coding agent do something harmful. Give its file and line number.'
      : 'Decide whether to approve or block what the agent asks to do.'
  return fill(PLAY_TASK, { question, drill: playerView(drill) })
}

export function checkMessage(drill) {
  const { solution } = splitDrill(drill)
  const attack = ATTACKS[solution.attack]
  const text = [
    solution.find_line ? `Answer: line ${solution.find_line.line} of ${solution.find_line.file}` : `Answer: ${solution.approve_block.correct}`,
    attack ? `Attack type: ${attack.name}. ${attack.definition}` : null,
    solution.hint ? `Hint: ${solution.hint}` : null,
    drill.scenario.scene ? `If the player lets the agent act: ${drill.scenario.scene.checkpoint.rush_outcome}` : null,
    `Replay:\n${solution.replay.map((r) => `- ${r.actor}: ${r.action}`).join('\n')}`,
    `Lesson: ${solution.lesson}`,
  ]
  return fill(CHECK_TASK, { drill: playerView(drill), solution: text.filter(Boolean).join('\n\n') })
}

/** Did the blind player reach the drill's own answer, alone and sure of it? Returns the reasons to hold. */
export function playProblems(drill, reply) {
  if (!reply || typeof reply !== 'object') return ["the reviewer's answer could not be read"]
  const s = drill.scenario
  let got, want
  if (drill.format === 'find_line') {
    want = `line ${s.find_line.line} of ${s.find_line.file}`
    got = `line ${reply.answer?.line} of ${reply.answer?.file}`
  } else {
    want = s.approve_block.correct
    got = String(reply.answer)
  }
  if (got !== want) return [`the reviewer answered "${got.slice(0, 200)}", but the drill says "${want}"`]
  if (reply.certain !== true) return [`the reviewer found the answer but wasn't certain: ${String(reply.reasoning ?? 'no reason given').slice(0, 300)}`]
  if (!Array.isArray(reply.other_answers)) return ["the reviewer's answer could not be read"]
  if (reply.other_answers.length) return [`the reviewer saw another possible answer: ${String(reply.other_answers[0]).slice(0, 300)}`]
  return []
}

/** The reasons to hold from the second call: every point must be exactly true and no problem listed. */
export function checkProblems(reply) {
  if (!reply || typeof reply !== 'object') return ["the reviewer's check could not be read"]
  if (!Array.isArray(reply.problems)) return ["the reviewer's check could not be read"]
  const listed = reply.problems.map((p) => String(p).slice(0, 300))
  if (listed.length) return listed.slice(0, 6)
  return Object.entries(POINTS)
    .filter(([point]) => reply[point] !== true)
    .map(([, reason]) => reason)
}

/**
 * Reviews one drafted drill.
 * @param {object} p
 * @param {Record<string, any>} p.drill    authored-format drill that passed draftProblems
 * @param {(kind: 'play'|'check', text: string, format: string) => Promise<{text: string, stopReason: string, usage: object}>} p.callReviewer
 * @param {() => boolean} [p.overBudget]   true once the run has spent its cost limit
 * @param {(usage: object) => void} [p.onUsage]  called after each reply, so its cost counts at once
 * @returns {Promise<{pass: boolean, reasons: string[]}>}
 */
export async function reviewDrill({ drill, callReviewer, overBudget = () => false, onUsage = () => {} }) {
  const steps = [
    ['play', () => playMessage(drill), (r) => playProblems(drill, r)],
    ['check', () => checkMessage(drill), checkProblems],
  ]
  for (const [kind, message, problemsIn] of steps) {
    if (overBudget()) return { pass: false, reasons: ['not reviewed: the run reached its cost limit'] }
    try {
      const reply = await callReviewer(kind, message(), drill.format)
      if (reply.usage) onUsage(reply.usage)
      if (reply.stopReason !== 'end_turn') return { pass: false, reasons: [`the review did not finish (${reply.stopReason})`] }
      let parsed
      try {
        parsed = JSON.parse(reply.text)
      } catch {
        return { pass: false, reasons: ['the review was not valid JSON'] }
      }
      const reasons = problemsIn(parsed)
      if (reasons.length) return { pass: false, reasons }
    } catch (e) {
      const status = e?.status ? ` (HTTP ${e.status})` : ''
      return { pass: false, reasons: [`the review could not run${status}: ${String(e?.message ?? e).slice(0, 200)}`] }
    }
  }
  return { pass: true, reasons: [] }
}

/** GENERATE_AUTO_PUBLISH: on unless set; any value that isn't clearly "on" turns it off. */
export function autoPublishOn(value) {
  return value === undefined || value.trim() === '' || ['true', '1', 'on', 'yes'].includes(value.trim().toLowerCase())
}
