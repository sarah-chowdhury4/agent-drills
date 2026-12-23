// Loads reference data into the backend. Safe to re-run: rows are upserted by their unique key.
// Usage: npm run seed
//   tools   from data/tools.json
//   drills  from data/drills/*.json, validated first; each is split into the row players read
//           (drills) and the answer, replay and lesson only editors read (drill_solutions)
//   assessment items  from data/assessments/set-a.json and set-b.json, validated first; the answer
//           goes to a column players can't read (scored by submit_assessment_answer)
import { readFileSync } from 'node:fs'
import { serviceClient } from './lib/service-client.mjs'
import { loadDrillFiles } from './lib/drill-files.mjs'
import { splitDrill, validateDrill, validateDrillSet } from './lib/drill-rules.mjs'
import { assessmentRow, validateAssessmentPair, validateAssessmentSet } from './lib/assessment-rules.mjs'

function fail(what, error) {
  console.error(`Seeding ${what} failed: ${error.code ?? ''} ${error.message}`)
  process.exit(1)
}

// Validate before touching the backend, so a bad drill never lands half-written.
const files = loadDrillFiles()
const problems = [
  ...files.flatMap(({ file, drill }) => validateDrill(drill).map((e) => `${file}: ${e}`)),
  ...validateDrillSet(files.map((f) => f.drill)),
]
const setA = JSON.parse(readFileSync('data/assessments/set-a.json', 'utf8'))
const setB = JSON.parse(readFileSync('data/assessments/set-b.json', 'utf8'))
problems.push(
  ...validateAssessmentSet(setA, 'A').map((e) => `set-a.json: ${e}`),
  ...validateAssessmentSet(setB, 'B').map((e) => `set-b.json: ${e}`),
  ...validateAssessmentPair(setA, setB),
)
if (problems.length) {
  console.error('Drills or assessments are not valid; nothing was seeded. Run npm run validate-drills for details.')
  for (const p of problems) console.error(`  ${p}`)
  process.exit(1)
}

const backend = serviceClient()

const { tools } = JSON.parse(readFileSync('data/tools.json', 'utf8'))
const toolResult = await backend.from('tools').upsert(tools, { onConflict: 'slug' }).select('slug')
if (toolResult.error) fail('tools', toolResult.error)
console.log(`tools: ${toolResult.data.length} upserted`)

const split = files.map(({ drill }) => splitDrill(drill))
const drillResult = await backend
  .from('drills')
  .upsert(split.map((s) => s.row), { onConflict: 'slug' })
  .select('id, slug')
if (drillResult.error) fail('drills', drillResult.error)
const idBySlug = new Map(drillResult.data.map((d) => [d.slug, d.id]))

const solutions = split.map((s) => ({ drill_id: idBySlug.get(s.row.slug), solution: s.solution }))
const solutionResult = await backend.from('drill_solutions').upsert(solutions, { onConflict: 'drill_id' })
if (solutionResult.error) fail('drill solutions', solutionResult.error)

const approved = split.filter((s) => s.row.status === 'approved').map((s) => s.row.slug)
const publishResult = await backend
  .from('drills')
  .update({ published_at: new Date().toISOString() })
  .in('slug', approved)
  .is('published_at', null)
if (publishResult.error) fail('drill publish dates', publishResult.error)
console.log(`drills: ${drillResult.data.length} upserted (${approved.length} approved)`)

const items = [setA, setB].flatMap((set) => set.items.map((item) => assessmentRow(set, item)))
const itemTable = () => backend.from('assessment_items')
const stored = await itemTable().select('slug, position')
if (stored.error) fail('assessment items', stored.error)
const wanted = new Map(items.map((i) => [i.slug, i.position]))
// Each set's positions are unique, so when questions move, first park the moved ones out of the way.
for (const { slug } of stored.data.filter((r) => wanted.has(r.slug) && wanted.get(r.slug) !== r.position)) {
  const parked = await itemTable().update({ position: wanted.get(slug) + 10 }).eq('slug', slug)
  if (parked.error) fail(`assessment item ${slug} (moving it)`, parked.error)
}
// One request each: together they pass 8 KB, which a firewall may refuse in one body, and if a question's
// text is blocked, the error names it.
for (const item of items) {
  const { error } = await itemTable().upsert(item, { onConflict: 'slug' })
  if (error) fail(`assessment item ${item.slug}`, error)
}
console.log(`assessment items: ${items.length} upserted`)
