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

/**
 * All problems with a drafted drill; an empty list means it can be saved as a draft.
 * @param {object} drill        authored-format drill (with status and is_hero already set)
 * @param {object} ctx
 * @param {'find_line'|'approve_block'} ctx.format  the format that was asked for
 * @param {Set<string>} ctx.techniqueIds            ATLAS IDs we know
 * @param {Set<string>} ctx.toolSlugs               tool slugs we know
 * @param {string[]} ctx.packages                   real package names from the source item
 */
export function draftProblems(drill, ctx) {
  const errors = validateDrill(drill)
  if (drill.format !== ctx.format) errors.push(`format must be ${ctx.format}`)
  for (const id of drill.atlas_ids ?? []) if (!ctx.techniqueIds.has(id)) errors.push(`atlas_ids: ${id} is not a MITRE ATLAS technique we know`)
  if (!drill.atlas_ids?.length) errors.push('atlas_ids: give at least one technique')
  for (const slug of drill.tool_slugs ?? []) if (!ctx.toolSlugs.has(slug)) errors.push(`tool_slugs: ${slug} is not one of the listed tools`)
  errors.push(...realNameErrors(drill, ctx.packages))
  const text = [...strings(drill)].join('\n')
  for (const { name, pattern } of DANGEROUS) if (pattern.test(text)) errors.push(`contains ${name}; describe it instead of showing it`)
  return errors
}
