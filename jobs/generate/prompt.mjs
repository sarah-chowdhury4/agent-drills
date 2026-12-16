// Builds the system prompt and user message from prompts/generate-drill.md.
import { readFileSync } from 'node:fs'

const template = readFileSync(new URL('../../prompts/generate-drill.md', import.meta.url), 'utf8')

function section(name) {
  const match = template.match(new RegExp(`^## ${name}\\r?\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'))
  if (!match) throw new Error(`prompts/generate-drill.md has no "## ${name}" section`)
  return match[1].trim()
}

export const SYSTEM_PROMPT = section('System')
const TASK = section('Task')

/**
 * @param {object} p
 * @param {'find_line'|'approve_block'} p.format
 * @param {string} p.fact            our own one-line summary of the source item
 * @param {{id: string, name: string}[]} p.techniques
 * @param {string[]} p.tools          tool slugs from data/tools.json
 * @param {object} p.example          an approved authored drill of the same format
 * @param {string[]} [p.problems]     what was wrong with the previous try, for the retry
 */
export function taskMessage({ format, fact, techniques, tools, example, problems = [] }) {
  const values = {
    format,
    fact,
    techniques: techniques.map((t) => `- ${t.id}: ${t.name}`).join('\n'),
    tools: tools.join(', '),
    example: JSON.stringify(example, null, 2),
    feedback: problems.length
      ? `\nYour previous draft was rejected for these reasons. Write a new draft that fixes all of them:\n${problems.map((p) => `- ${p}`).join('\n')}\n`
      : '',
  }
  return TASK.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`unknown placeholder {{${key}}} in prompts/generate-drill.md`)
    return values[key]
  })
}
