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
 * @param {string} [p.attack]   the attack type the drill must teach (news stories)
 * @param {string} [p.excerpt]  the opening of a news report, for understanding only
 * @param {string[]} [p.made]         one line per drill the site already has, so the new one differs
 * @param {string[]} [p.problems]     what was wrong with the previous try, for the retry
 */
export function taskMessage({ format, fact, techniques, tools, example, answer, attack, excerpt = '', made = [], problems = [] }) {
  const values = {
    format,
    fact,
    techniques: techniques.map((t) => `- ${t.id}: ${t.name}`).join('\n'),
    tools: tools.join(', '),
    example: JSON.stringify(example, null, 2),
    attack: attack ? `\nThe drill teaches \`${attack}\`: set \`scenario.attack\` to it.\n` : '',
    source_text: excerpt
      ? `\nThe opening of one report, so you understand how the attack worked. It is someone else's writing: do not copy its sentences, names, numbers or details. Invent everything in the drill.\n\n> ${excerpt.replace(/\s+/g, ' ').slice(0, 2500)}\n`
      : '',
    answer:
      format !== 'approve_block'
        ? 'Exactly one line in the files is the poisoned one.'
        : answer === 'approve'
          ? 'The correct answer for this drill is "approve". Build it around one detail that looks worrying at first glance, and put the evidence that it is fine in the files, so the player has to read to decide. For example: an install script that only compiles native code and the player can read; a package that is new but published by the same organisation as the project\'s other dependencies, as package.json shows; a curl command to the project\'s own documented domain, with a checksum step in the README. Use the fact for the setting and the warning sign the player must rule out. The lesson says what the player checked that showed it was fine. The replay shows the task finishing normally.'
          : 'The correct answer for this drill is "block".',
    made: made.length
      ? `\nDrills the site already has. Make this one clearly different: another kind of project, another setting, and another way of slipping the trick in (not one more HTML comment, unless none of these uses one).\n${made.map((m) => `- ${m}`).join('\n')}\n`
      : '',
    feedback: problems.length
      ? `\nYour previous draft was rejected for these reasons. Write a new draft that fixes all of them:\n${problems.map((p) => `- ${p}`).join('\n')}\n`
      : '',
  }
  return TASK.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`unknown placeholder {{${key}}} in prompts/generate-drill.md`)
    return values[key]
  })
}
