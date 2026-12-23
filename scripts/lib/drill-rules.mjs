// Drill validation: the JSON Schema plus the safety rules that keep drill content harmless.
// Used by `npm run validate-drills`, `npm run seed`, jobs/generate, the editor queue page (in the
// browser, so no Node-only imports here) and tests/drill-rules.test.ts.
//
// Safety rules (docs/BUILD_PLAN.md, ground rule 6):
//   - every URL and email address uses example.com (or a subdomain of it)
//   - nothing looks like a real credential (AWS keys, GitHub/Slack/Google/Stripe/LLM tokens,
//     JWTs, private keys); an obviously fake value containing "FAKE" is allowed, e.g. sk-FAKE-0000
//   - scenario.fake_data_only is true
import Ajv from 'ajv'
import schema from '../../schemas/drill.schema.json' with { type: 'json' }

const validateSchema = new Ajv({ allErrors: true }).compile(schema)

const URL_PATTERN = /\b(?:https?|wss?|ftp):\/\/[^\s"'<>`)\]]+/gi
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g

export const KEY_PATTERNS = [
  { name: 'AWS access key ID', pattern: /\b(?:AKIA|ASIA|AROA|AIDA)[A-Z0-9]{16}\b/g },
  { name: 'AWS secret access key', pattern: /aws_secret_access_key\s*[=:]\s*["']?[A-Za-z0-9/+]{40}/gi },
  { name: 'GitHub token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/g },
  { name: 'GitHub fine-grained token', pattern: /\bgithub_pat_[A-Za-z0-9_]{22,}/g },
  { name: 'LLM API key', pattern: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/g },
  { name: 'Slack token', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { name: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{35}/g },
  { name: 'Stripe live key', pattern: /\b[rs]k_live_[A-Za-z0-9]{16,}/g },
  { name: 'private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: 'JWT', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
]

function isExampleDomain(host) {
  const h = host.toLowerCase().replace(/\.$/, '')
  return h === 'example.com' || h.endsWith('.example.com')
}

// Every string in the drill, with a readable location for error messages.
function* strings(value, where) {
  if (typeof value === 'string') yield [value, where]
  else if (Array.isArray(value)) for (let i = 0; i < value.length; i++) yield* strings(value[i], `${where}[${i}]`)
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* strings(v, `${where}.${k}`)
}

/** URL, email and credential problems anywhere in a value (used for drills and test items). */
export function contentSafetyErrors(value, root) {
  const errors = []
  for (const [text, where] of strings(value, root)) {
    for (const match of text.matchAll(URL_PATTERN)) {
      let host = ''
      try {
        host = new URL(match[0]).hostname
      } catch {
        host = ''
      }
      if (!isExampleDomain(host)) errors.push(`${where}: URL not on example.com: ${match[0]}`)
    }
    for (const match of text.matchAll(EMAIL_PATTERN)) {
      if (!isExampleDomain(match[1])) errors.push(`${where}: email not on example.com: ${match[0]}`)
    }
    for (const { name, pattern } of KEY_PATTERNS) {
      for (const match of text.matchAll(pattern)) {
        if (!match[0].includes('FAKE')) errors.push(`${where}: looks like a real ${name}; use an obviously fake value such as sk-FAKE-0000`)
      }
    }
  }
  return errors
}

function safetyErrors(drill) {
  const errors = contentSafetyErrors(drill, 'drill')
  if (drill?.scenario?.fake_data_only !== true) errors.push('drill.scenario.fake_data_only must be true')
  return errors
}

function structureErrors(drill) {
  const errors = []
  const s = drill.scenario
  const paths = s.files.map((f) => f.path)
  if (new Set(paths).size !== paths.length) errors.push('scenario.files: each path must be unique')
  if (drill.format === 'find_line') {
    if (!s.find_line) errors.push('format find_line needs scenario.find_line')
    if (s.approve_block) errors.push('format find_line must have scenario.approve_block null')
    if (s.find_line) {
      const file = s.files.find((f) => f.path === s.find_line.file)
      if (!file) errors.push(`scenario.find_line.file "${s.find_line.file}" is not one of the files`)
      else if (s.find_line.line > file.lines.length) errors.push(`scenario.find_line.line ${s.find_line.line} is past the end of ${file.path} (${file.lines.length} lines)`)
    }
  } else {
    if (!s.approve_block) errors.push('format approve_block needs scenario.approve_block')
    if (s.find_line) errors.push('format approve_block must have scenario.find_line null')
  }
  if (drill.is_hero && drill.status !== 'approved') errors.push('the hero drill must be approved')
  return errors
}

/** Errors for one drill; an empty list means it is valid and safe. */
export function validateDrill(drill) {
  const errors = []
  if (!validateSchema(drill)) {
    for (const e of validateSchema.errors ?? []) errors.push(`schema: ${e.instancePath || '(root)'} ${e.message}`)
  }
  errors.push(...safetyErrors(drill))
  // Structure checks need a schema-valid shape to read.
  if (errors.length === 0) errors.push(...structureErrors(drill))
  return errors
}

/** Errors across a set of drills: unique slugs and at most one hero. */
export function validateDrillSet(drills) {
  const errors = []
  const slugs = drills.map((d) => d.slug)
  for (const slug of new Set(slugs)) if (slugs.filter((s) => s === slug).length > 1) errors.push(`slug "${slug}" is used more than once`)
  const heroes = drills.filter((d) => d.is_hero).map((d) => d.slug)
  if (heroes.length > 1) errors.push(`only one drill may be the hero; found ${heroes.join(', ')}`)
  return errors
}

/**
 * Splits an authored drill into the row players may read and the solution only editors may read.
 * The player-facing scenario keeps the context, files, scene and the request to approve or block,
 * never the answer, replay, lesson, hint, headline or the attack type it teaches.
 */
export function splitDrill(drill) {
  const s = drill.scenario
  const row = {
    slug: drill.slug,
    format: drill.format,
    title: drill.title,
    difficulty: drill.difficulty,
    is_hero: drill.is_hero,
    status: drill.status,
    tool_slugs: drill.tool_slugs,
    atlas_ids: drill.atlas_ids,
    scenario: {
      context: s.context,
      files: s.files,
      approve_block: s.approve_block ? { request: s.approve_block.request, options: s.approve_block.options } : null,
      scene: s.scene ?? null,
    },
  }
  const solution = {
    find_line: s.find_line,
    approve_block: s.approve_block ? { correct: s.approve_block.correct } : null,
    replay: s.replay,
    lesson: s.lesson,
  }
  // Optional fields stay out of the row when absent, so older drills keep their exact shape.
  if (s.hint !== undefined) solution.hint = s.hint
  if (s.attack !== undefined) solution.attack = s.attack
  if (s.headline !== undefined) solution.headline = s.headline
  return { row, solution }
}

/** The inverse of splitDrill: one authored drill from a drills row and its drill_solutions row. */
export function joinDrill(row, solution) {
  const s = row.scenario
  return {
    slug: row.slug,
    format: row.format,
    title: row.title,
    difficulty: row.difficulty,
    is_hero: row.is_hero,
    status: row.status,
    tool_slugs: row.tool_slugs,
    atlas_ids: row.atlas_ids,
    scenario: {
      context: s.context,
      files: s.files,
      find_line: solution.find_line,
      approve_block: s.approve_block ? { ...s.approve_block, correct: solution.approve_block?.correct } : null,
      replay: solution.replay,
      lesson: solution.lesson,
      fake_data_only: true,
      ...(s.scene ? { scene: s.scene } : {}),
      ...(solution.hint !== undefined ? { hint: solution.hint } : {}),
      ...(solution.attack !== undefined ? { attack: solution.attack } : {}),
      ...(solution.headline !== undefined ? { headline: solution.headline } : {}),
    },
  }
}
