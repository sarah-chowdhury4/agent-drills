// The second pass: Claude decides which articles are really about attacks on AI coding agents and
// their tools, writes a one-line summary in its own words, picks an attack type and a topic that
// groups articles about the same incident. Pure functions; the model call is passed in.
import { readFileSync } from 'node:fs'
import { ATTACKS, ATTACK_IDS } from '../../lib/attacks.mjs'

const template = readFileSync(new URL('../../prompts/check-news.md', import.meta.url), 'utf8')

function section(name) {
  const match = template.match(new RegExp(`^## ${name}\\r?\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'))
  if (!match) throw new Error(`prompts/check-news.md has no "## ${name}" section`)
  return match[1].trim()
}

export const BATCH_SIZE = 20
export const SYSTEM_PROMPT = section('System').replace(
  '{{attacks}}',
  Object.entries(ATTACKS)
    .map(([id, a]) => `  - \`${id}\`: ${a.name}`)
    .join('\n'),
)
const TASK = section('Task')

/** The reply schema for structured outputs (only keywords Bedrock accepts; every object closed). */
export function checkSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['articles'],
    properties: {
      articles: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['number', 'relevant', 'summary', 'attack', 'topic'],
          properties: {
            number: { type: 'integer' },
            relevant: { type: 'boolean' },
            summary: { type: 'string' },
            attack: { anyOf: [{ type: 'string', enum: ATTACK_IDS }, { type: 'null' }] },
            topic: { type: 'string' },
          },
        },
      },
    },
  }
}

/**
 * @param {{source: string, title: string, text?: string}[]} articles
 * @param {{topic: string, title: string}[]} topics  relevant topics seen recently, with one headline each
 */
export function checkMessage(articles, topics) {
  const values = {
    topics: topics.length ? topics.map((t) => `- ${t.topic} (${t.title})`).join('\n') : '- none yet',
    articles: articles
      .map((a, i) => `${i + 1}. [${a.source}] ${a.title}\n   ${(a.text ?? '').slice(0, 600) || '(no text)'}`)
      .join('\n\n'),
  }
  return TASK.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`unknown placeholder {{${key}}} in prompts/check-news.md`)
    return values[key]
  })
}

export function slugify(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '')
}

/**
 * Turns the model's reply into one decision per article, in order. An article the reply leaves out
 * or garbles stays unchecked (null) and is tried again next run.
 * @returns {({status: 'relevant'|'irrelevant', summary: string|null, attack: string|null, topic: string|null}|null)[]}
 */
export function decisions(replyText, count) {
  const out = Array(count).fill(null)
  let reply
  try {
    reply = JSON.parse(replyText)
  } catch {
    return out
  }
  for (const a of Array.isArray(reply?.articles) ? reply.articles : []) {
    const i = Number(a?.number) - 1
    if (!Number.isInteger(i) || i < 0 || i >= count || out[i]) continue
    if (a.relevant !== true) {
      out[i] = { status: 'irrelevant', summary: null, attack: null, topic: null }
      continue
    }
    const summary = typeof a.summary === 'string' ? a.summary.replace(/\s+/g, ' ').trim().slice(0, 300) : ''
    const topic = slugify(a.topic)
    if (!summary || !topic || topic === 'none') continue // relevant but unusable: check again next run
    out[i] = { status: 'relevant', summary, attack: ATTACK_IDS.includes(a.attack) ? a.attack : null, topic }
  }
  return out
}
