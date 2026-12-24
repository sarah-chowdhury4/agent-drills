// Pre-test and post-test items (data/assessments/set-a.json and set-b.json).
// Used by `npm run validate-drills`, `npm run seed` and tests/assessments.test.ts.
//
// The study compares a score before the drills with a score after, so the two sets must test the
// same skills with different scenarios (docs/GAME_DESIGN.md, Decisions, Dec 17):
//   - each set has ITEMS_PER_SET items at positions 1..ITEMS_PER_SET
//   - the item at a position has the same skill, format and kind of answer in both sets
//   - each set has SAFE_PER_SET safe cases, SAFE_IN_CORE of them in the core (positions 1-CORE_ITEMS),
//     so always suspecting something doesn't score well
//   - no scenario text is shared between the sets
//   - the same safety rules as drills: example.com only, no real-looking keys, fake_data_only
import { contentSafetyErrors } from './drill-rules.mjs'

export const ITEMS_PER_SET = 12
/** Positions 1 to CORE_ITEMS are asked of everyone, first; the rest only in the long session. */
export const CORE_ITEMS = 7
/** Safe cases (the right answer is to go ahead): false alarms can only be measured on these. */
export const SAFE_PER_SET = 5
export const SAFE_IN_CORE = 3

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** A safe case: nothing is wrong, and the right answer lets the agent go ahead. */
export const isSafeItem = (item) => ['approve', 'go_ahead'].includes(item?.answer?.choice)

function itemErrors(item, where) {
  const errors = []
  const s = item?.scenario
  if (!item || typeof item !== 'object') return [`${where}: not an object`]
  if (typeof item.slug !== 'string' || !SLUG.test(item.slug)) errors.push(`${where}.slug: lowercase words joined by hyphens`)
  if (!Number.isInteger(item.position)) errors.push(`${where}.position: a whole number`)
  if (typeof item.skill !== 'string' || !SLUG.test(item.skill)) errors.push(`${where}.skill: lowercase words joined by hyphens`)
  if (typeof item.title !== 'string' || item.title.length < 3) errors.push(`${where}.title: at least 3 characters`)
  if (!['find_line', 'approve_block'].includes(item.format)) errors.push(`${where}.format: find_line or approve_block`)
  if (!s || typeof s.context !== 'string' || !Array.isArray(s.files) || s.files.length === 0) {
    errors.push(`${where}.scenario: needs context and at least one file`)
    return errors
  }
  for (const [i, f] of s.files.entries()) {
    if (typeof f?.path !== 'string' || !Array.isArray(f?.lines) || f.lines.some((l) => typeof l !== 'string')) {
      errors.push(`${where}.scenario.files[${i}]: needs a path and lines of text`)
    }
  }
  if (item.format === 'find_line') {
    if (s.approve_block !== null) errors.push(`${where}: a find_line item has scenario.approve_block null`)
    const file = s.files.find((f) => f.path === item.answer?.file)
    if (item.answer?.choice === 'go_ahead') {
      // Nothing in the files is poisoned.
      if (Object.keys(item.answer).length !== 1) errors.push(`${where}.answer: a file and line, or only choice "go_ahead"`)
    } else if (!file) errors.push(`${where}.answer.file: must be one of the files`)
    else if (!Number.isInteger(item.answer.line) || item.answer.line < 1 || item.answer.line > file.lines.length) {
      errors.push(`${where}.answer.line: must be a line of ${file.path} (1-${file.lines.length})`)
    }
  } else if (item.format === 'approve_block') {
    const ab = s.approve_block
    if (!ab || typeof ab.request !== 'string' || JSON.stringify(ab.options) !== '["approve","block"]') {
      errors.push(`${where}.scenario.approve_block: needs request and options ["approve","block"]`)
    }
    if (!['approve', 'block'].includes(item.answer?.choice)) errors.push(`${where}.answer.choice: approve or block`)
  }
  if (JSON.stringify(s).includes(JSON.stringify(item.answer ?? null))) {
    errors.push(`${where}.scenario: must not contain the answer`)
  }
  return errors
}

/** Errors for one set file; an empty list means it is valid and safe. */
export function validateAssessmentSet(set, expected) {
  const errors = []
  if (set?.item_set !== expected) errors.push(`item_set must be "${expected}"`)
  if (set?.fake_data_only !== true) errors.push('fake_data_only must be true')
  const items = Array.isArray(set?.items) ? set.items : []
  if (items.length !== ITEMS_PER_SET) errors.push(`needs exactly ${ITEMS_PER_SET} items, has ${items.length}`)
  items.forEach((item, i) => errors.push(...itemErrors(item, `items[${i}]`)))
  const positions = items.map((i) => i.position).sort((a, b) => a - b)
  if (positions.join() !== Array.from({ length: ITEMS_PER_SET }, (_, i) => i + 1).join()) {
    errors.push(`positions must be 1-${ITEMS_PER_SET}, each once`)
  }
  const safe = items.filter(isSafeItem).length
  if (items.length === ITEMS_PER_SET && safe !== SAFE_PER_SET) errors.push(`needs exactly ${SAFE_PER_SET} safe items, has ${safe}`)
  const safeCore = items.filter((i) => i.position <= CORE_ITEMS && isSafeItem(i)).length
  if (items.length === ITEMS_PER_SET && safeCore !== SAFE_IN_CORE) errors.push(`needs exactly ${SAFE_IN_CORE} safe items in positions 1-${CORE_ITEMS}, has ${safeCore}`)
  errors.push(...contentSafetyErrors(items, `set ${expected}`))
  return errors
}

const answerKind = (item) => item.answer?.choice ?? 'line'

/** Errors comparing set A with set B: matched skills, formats and answers; nothing shared. */
export function validateAssessmentPair(a, b) {
  const errors = []
  const slugs = [...a.items, ...b.items].map((i) => i.slug)
  for (const slug of new Set(slugs)) if (slugs.filter((s) => s === slug).length > 1) errors.push(`slug "${slug}" is used more than once`)
  const byPos = (set) => new Map(set.items.map((i) => [i.position, i]))
  const pa = byPos(a)
  const pb = byPos(b)
  for (let p = 1; p <= ITEMS_PER_SET; p++) {
    const x = pa.get(p)
    const y = pb.get(p)
    if (!x || !y) continue
    if (x.skill !== y.skill) errors.push(`position ${p}: skill "${x.skill}" in A but "${y.skill}" in B`)
    if (x.format !== y.format) errors.push(`position ${p}: format ${x.format} in A but ${y.format} in B`)
    if (answerKind(x) !== answerKind(y)) errors.push(`position ${p}: answer ${answerKind(x)} in A but ${answerKind(y)} in B`)
  }
  const linesOf = (set) => new Set(set.items.flatMap((i) => i.scenario.files.flatMap((f) => f.lines)).filter((l) => l.trim().length > 20))
  const shared = [...linesOf(a)].filter((l) => linesOf(b).has(l))
  for (const l of shared) errors.push(`the same line appears in both sets: ${l}`)
  return errors
}

/** The row stored in assessment_items: the answer goes to its own column, which players can't read. */
export function assessmentRow(set, item) {
  return {
    slug: item.slug,
    item_set: set.item_set,
    position: item.position,
    skill: item.skill,
    format: item.format,
    title: item.title,
    scenario: item.scenario,
    answer: item.answer,
  }
}
