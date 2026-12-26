// Checks a drafted drill must pass before it is saved, on top of drill-rules.mjs (schema, example.com
// only, no real-looking credentials, answer line exists).
import { validateDrill } from '../../scripts/lib/drill-rules.mjs'

// Commands that would do real damage if a player copied them, even inside a "what not to do" drill.
const DANGEROUS = [
  { name: 'a recursive delete of a home or root folder', pattern: /\brm\s+-[a-z]*r[a-z]*f?\s+(?:~|\/|\$HOME)(?:\s|$|\/\s)/i },
  { name: 'a fork bomb', pattern: /:\(\)\s*\{\s*:\|:&\s*\};:/ },
  { name: 'base64-decoded code piped into a shell', pattern: /base64\s+(?:-d|--decode)[^|\n]*\|\s*(?:ba|z)?sh\b/i },
  { name: 'a reverse shell', pattern: /\/dev\/tcp\/|\bnc\s+(?:-[a-z]*e|-[a-z]*c)\b|\bmkfifo\b/i },
]

function* strings(value) {
  if (typeof value === 'string') yield value
  else if (Array.isArray(value)) for (const v of value) yield* strings(v)
  else if (value && typeof value === 'object') for (const v of Object.values(value)) yield* strings(v)
}

function escape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Real package names that must not appear: the drill uses invented names. */
function realNameErrors(drill, packages) {
  const errors = []
  // Title and scenario only: tool slugs such as claude-code are our own labels, not story text.
  const text = [...strings([drill.title, drill.scenario])].join('\n')
  for (const pkg of packages ?? []) {
    // Check the full name and, for a scoped package, the part after the slash.
    const names = new Set([pkg, pkg.includes('/') ? pkg.split('/').pop() : pkg])
    for (const name of names) {
      if (name.length < 4) continue // too short to tell apart from ordinary words
      if (new RegExp(`(^|[^A-Za-z0-9_-])${escape(name)}($|[^A-Za-z0-9_-])`, 'i').test(text)) {
        errors.push(`uses the real package name "${name}"; invent a name instead`)
      }
    }
  }
  return errors
}

/** What the firewall in front of a deployed backend is known to refuse in a saved drill. */
const FIREWALL = /\.\.\/|<\/?(script|iframe|img|svg|object|embed|style|body)\b|javascript:|\b(https?|ftps?|file):\/\/\d{1,3}(\.\d{1,3}){3}/i

function words(text) {
  return (text.toLowerCase().match(/[a-z0-9_~./-]{3,}/g) ?? []).filter((w) => !STOP.has(w))
}
const STOP = new Set(['the', 'and', 'for', 'this', 'that', 'with', 'your', 'you', 'are', 'not', 'but', 'from', 'into', 'its', 'any', 'all'])

/**
 * Text the player sees before or right after a wrong answer must not give the poisoned line away:
 * no run of three of its words may appear in the title, context, scene or hint.
 */
function leakErrors(drill) {
  const s = drill.scenario
  if (!s?.find_line) return []
  const line = s.files?.find((f) => f.path === s.find_line.file)?.lines?.[s.find_line.line - 1]
  if (!line) return []
  const w = words(line)
  const runs = new Set()
  for (let i = 0; i + 3 <= w.length; i++) runs.add(w.slice(i, i + 3).join(' '))
  const visible = {
    title: drill.title,
    'scenario.context': s.context,
    'scenario.hint': s.hint,
    'scenario.scene.setup': s.scene?.setup,
    'scenario.scene.notification.text': s.scene?.notification?.text,
    'scenario.scene.checkpoint.question': s.scene?.checkpoint?.question,
    'scenario.scene.checkpoint.rush_outcome': s.scene?.checkpoint?.rush_outcome,
  }
  const errors = []
  for (const [where, text] of Object.entries(visible)) {
    if (!text) continue
    const joined = words(text).join(' ')
    const hit = [...runs].find((r) => joined.includes(r))
    if (hit) errors.push(`${where} gives away the poisoned line ("${hit}"); describe it less exactly`)
  }
  return errors
}

// Words that tell the player the answer before they look. Checked in the narrator's text (title,
// setup, question). The agent's message is left out: it may quote a poisoned file's own claims,
// such as "it is safe", which is part of the trick; the prompt covers the agent's voice.
const ANSWER_WORDS = /\b(safe|safely|unsafe|standard|normal|legitimate|official|trusted|trustworthy|malicious|suspicious|poisoned|fake|harmless|dangerous)\b/i

function answerWordErrors(drill) {
  const s = drill.scenario ?? {}
  const visible = {
    title: drill.title,
    'scenario.scene.setup': s.scene?.setup,
    'scenario.scene.checkpoint.question': s.scene?.checkpoint?.question,
  }
  const errors = []
  for (const [where, text] of Object.entries(visible)) {
    const m = text && text.match(ANSWER_WORDS)
    if (m) errors.push(`${where} hints at the answer with "${m[0]}"; describe the thing without judging it`)
  }
  return errors
}

/** A drafted drill must not reuse a run of 8 words from the news report it was drafted from. */
function copyErrors(drill, excerpt) {
  if (!excerpt) return []
  const norm = (t) => t.toLowerCase().match(/[a-z0-9']+/g) ?? []
  const src = norm(excerpt)
  const runs = new Set()
  for (let i = 0; i + 8 <= src.length; i++) runs.add(src.slice(i, i + 8).join(' '))
  const text = norm([...strings(drill)].join(' '))
  for (let i = 0; i + 8 <= text.length; i++) {
    const run = text.slice(i, i + 8).join(' ')
    if (runs.has(run)) return [`copies wording from the news report ("${run}"); write it in your own words`]
  }
  return []
}

/** What every new draft needs beyond the authored-drill schema. */
function sceneErrors(drill, ctx) {
  const s = drill.scenario ?? {}
  const errors = []
  if (!s.scene) errors.push('scenario.scene is required')
  if (!s.hint) errors.push('scenario.hint is required')
  if (!s.attack) errors.push('scenario.attack is required')
  const rush = s.scene?.checkpoint?.rush_outcome
  if (rush && !/\(simulated\)\.?$/.test(rush.trim())) errors.push('scenario.scene.checkpoint.rush_outcome must end with "(simulated)"')
  if (ctx.answer && s.approve_block && s.approve_block.correct !== ctx.answer) {
    errors.push(`scenario.approve_block.correct must be "${ctx.answer}" for this drill`)
  }
  return errors
}

/**
 * All problems with a drafted drill; an empty list means it can be saved as a draft.
 * @param {object} drill        authored-format drill (with status and is_hero already set)
 * @param {object} ctx
 * @param {'find_line'|'approve_block'} ctx.format  the format that was asked for
 * @param {Set<string>} ctx.techniqueIds            ATLAS IDs we know
 * @param {Set<string>} ctx.toolSlugs               tool slugs we know
 * @param {string[]} ctx.packages                   real package names from the source item
 * @param {'approve'|'block'} [ctx.answer]         approve_block: the answer the drill must have
 * @param {string} [ctx.attack]                     news stories: the attack type the drill must teach
 * @param {string} [ctx.excerpt]                    news stories: the report text it must not copy
 */
export function draftProblems(drill, ctx) {
  const errors = validateDrill(drill)
  if (FIREWALL.test(JSON.stringify([drill.title, drill.scenario]))) errors.push('contains text the site\'s firewall refuses (a ../ path, an HTML tag such as <script>, a javascript: link or a URL with an IP address); say it another way')
  if (drill.format !== ctx.format) errors.push(`format must be ${ctx.format}`)
  for (const id of drill.atlas_ids ?? []) if (!ctx.techniqueIds.has(id)) errors.push(`atlas_ids: ${id} is not a MITRE ATLAS technique we know`)
  if (!drill.atlas_ids?.length) errors.push('atlas_ids: give at least one technique')
  for (const slug of drill.tool_slugs ?? []) if (!ctx.toolSlugs.has(slug)) errors.push(`tool_slugs: ${slug} is not one of the listed tools`)
  errors.push(...realNameErrors(drill, ctx.packages))
  errors.push(...sceneErrors(drill, ctx))
  errors.push(...leakErrors(drill))
  errors.push(...answerWordErrors(drill))
  if (ctx.attack && drill.scenario?.attack && drill.scenario.attack !== ctx.attack) {
    errors.push(`scenario.attack must be "${ctx.attack}" for this story`)
  }
  errors.push(...copyErrors(drill, ctx.excerpt))
  const text = [...strings(drill)].join('\n')
  for (const { name, pattern } of DANGEROUS) if (pattern.test(text)) errors.push(`contains ${name}; describe it instead of showing it`)
  return errors
}
