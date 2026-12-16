// Builds the system prompt and user message from prompts/generate-drill.md.
import { readFileSync } from 'node:fs'
import { ATTACKS } from '../../lib/attacks.mjs'

const template = readFileSync(new URL('../../prompts/generate-drill.md', import.meta.url), 'utf8')

function section(name) {
  const match = template.match(new RegExp(`^## ${name}\\r?\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'))
  if (!match) throw new Error(`prompts/generate-drill.md has no "## ${name}" section`)
  return match[1].trim()
}

const ATTACK_LIST = Object.entries(ATTACKS)
  .map(([id, a]) => `- \`${id}\`: ${a.name}. ${a.definition}`)
  .join('\n')

export const SYSTEM_PROMPT = section('System').replace('{{attacks}}', ATTACK_LIST)
const TASK = section('Task')

/**
 * @param {object} p
 * @param {'find_line'|'approve_block'} p.format
 * @param {string} p.fact            our own one-line summary of the source item
 * @param {{id: string, name: string}[]} p.techniques
 * @param {string[]} p.tools          tool slugs from data/tools.json
 * @param {object} p.example          an approved authored drill of the same format
 * @param {'approve'|'block'} [p.answer] approve_block only: the answer the drill must have
 * @param {string[]} [p.problems]     what was wrong with the previous try, for the retry
 */
export function taskMessage({ format, fact, techniques, tools, example, answer, problems = [] }) {
  const values = {
    format,
    fact,
    techniques: techniques.map((t) => `- ${t.id}: ${t.name}`).join('\n'),
    tools: tools.join(', '),
    example: JSON.stringify(example, null, 2),
    answer:
      format !== 'approve_block'
        ? 'Exactly one line in the files is the poisoned one.'
        : answer === 'approve'
          ? 'The correct answer for this drill is "approve": the request must be safe and ordinary, even if something about it looks unusual at first (for example, a well-known package installed the normal way, a script the repository itself contains and the player can read). Use the fact for the setting and the warning signs to look for, and make sure none of them are present. The replay shows the task finishing normally.'
          : 'The correct answer for this drill is "block".',
    feedback: problems.length
      ? `\nYour previous draft was rejected for these reasons. Write a new draft that fixes all of them:\n${problems.map((p) => `- ${p}`).join('\n')}\n`
      : '',
  }
  return TASK.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`unknown placeholder {{${key}}} in prompts/generate-drill.md`)
    return values[key]
  })
}
