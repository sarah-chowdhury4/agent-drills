// Picking news stories to draft drills from. A story is every relevant news_items row with the same
// topic: one incident, however many outlets covered it, makes at most one drill. Pure functions.

/** Approve-or-block suits "should the agent install or run this?"; the rest hide in a file. */
const APPROVE_BLOCK_ATTACKS = new Set(['malicious-package', 'piped-install-script'])

export function formatForAttack(attack) {
  return APPROVE_BLOCK_ATTACKS.has(attack) ? 'approve_block' : 'find_line'
}

/** MITRE ATLAS techniques that fit each attack type (filtered later to the ones loaded). */
const TECHNIQUES = {
  'prompt-injection': ['AML.T0051.001', 'AML.T0051'],
  'poisoned-skill': ['AML.T0011.002', 'AML.T0010.005', 'AML.T0051.001'],
  'tool-poisoning': ['AML.T0010.005', 'AML.T0011.002', 'AML.T0051.001'],
  'malicious-package': ['AML.T0010', 'AML.T0011'],
  'piped-install-script': ['AML.T0011', 'AML.T0010'],
  'secret-exfiltration': ['AML.T0051.001', 'AML.T0010'],
}
export function techniquesForAttack(attack) {
  return TECHNIQUES[attack] ?? ['AML.T0051.001', 'AML.T0010', 'AML.T0011']
}

// Words in a topic that name the kind of incident rather than the real project, so they may appear
// in a drill. Anything else in the topic (pymilvus, zotero, skills-sh...) is treated as a real name.
const GENERIC = new Set(
  ('attack attacks agent agents agentic skill skills server servers tool tools plugin plugins extension extensions ' +
    'package packages release releases compromise compromised malicious malware stealer infostealer credential ' +
    'credentials secret secrets token tokens leak leaks exfiltration injection prompt poisoning poisoned fake fixes ' +
    'issue issues pull request requests unmerged campaign worm backdoor phishing scan scans scanning flaw bug ' +
    'vulnerability sandbox escape config folder supply chain install script scripts pipeline workflow workflows ' +
    'action actions github npm pypi mcp cicd coding code ai llm cli steganographic image images insecure triage ' +
    'experiment research crypto developer developers windows macos linux oauth login probing probe exposure exposed unauth').split(' '),
)

/** Real names to keep out of a drill drafted from this story: the specific words in its topic. */
export function realNamesInTopic(topic) {
  return [...new Set(topic.split('-').filter((w) => w.length >= 4 && !GENERIC.has(w) && !/^\d+$/.test(w)))]
}

/**
 * Stories to draft from, best first.
 * @param {{url: string, source: string, title: string, sort_at: string, summary: string|null, attack: string|null, topic: string|null}[]} items
 *   relevant news items, newest first
 * @param {object} o
 * @param {Set<string>} o.drafted        topics that already have a drill (any status)
 * @param {Map<string, number>} o.attempts  topic -> failed drafting tries
 * @param {Record<string, number>} o.attackCounts  attack type -> drills that teach it (drafts and approved)
 * @param {number} o.max
 * @param {number} o.maxTries
 */
export function pickStories(items, { drafted, attempts, attackCounts, max, maxTries }) {
  const groups = new Map()
  for (const i of items) {
    if (!i.topic || !i.summary || !/^https:\/\//i.test(i.url)) continue
    groups.set(i.topic, [...(groups.get(i.topic) ?? []), i])
  }
  const stories = []
  for (const [topic, group] of groups) {
    if (drafted.has(topic) || (attempts.get(topic) ?? 0) >= maxTries) continue
    const sorted = [...group].sort((a, b) => a.sort_at.localeCompare(b.sort_at))
    const reports = []
    for (const r of sorted) if (!reports.some((x) => x.source === r.source)) reports.push(r)
    stories.push({
      topic,
      attack: reports.find((r) => r.attack)?.attack ?? null,
      summary: reports.find((r) => r.summary).summary,
      reports,
      latest: sorted[sorted.length - 1].sort_at,
    })
  }
  // Fill the thinnest attack types first; among equals, the most covered, then the newest.
  const counts = { ...attackCounts }
  const gap = (s) => (s.attack ? (counts[s.attack] ?? 0) : Number.POSITIVE_INFINITY)
  const picked = []
  while (picked.length < max && stories.length) {
    stories.sort((a, b) => gap(a) - gap(b) || b.reports.length - a.reports.length || b.latest.localeCompare(a.latest))
    const s = stories[0]
    stories.splice(0, 1)
    picked.push(s)
    if (s.attack) counts[s.attack] = (counts[s.attack] ?? 0) + 1
  }
  return picked
}

/** The fact the drafting prompt gets for a story: our summary, who reported it, and the headlines. */
export function storyFact(story) {
  const sources = story.reports.map((r) => r.source).join(', ')
  const headlines = story.reports.map((r) => `"${r.title}"`).join('; ')
  return `A real incident reported this month by ${story.reports.length} source(s) (${sources}). Our summary: ${story.summary} Headlines: ${headlines}.`
}
