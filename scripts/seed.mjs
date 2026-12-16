// Loads reference data into the backend. Safe to re-run: rows are upserted by their unique key.
// Usage: npm run seed
//   tools   from data/tools.json
//   drills  from data/drills/*.json, validated first; each is split into the row players read
//           (drills) and the answer, replay and lesson only editors read (drill_solutions)
import { readFileSync } from 'node:fs'
import { serviceClient } from './lib/service-client.mjs'
import { loadDrillFiles } from './lib/drill-files.mjs'
import { splitDrill, validateDrill, validateDrillSet } from './lib/drill-rules.mjs'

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
if (problems.length) {
  console.error('Drills are not valid; nothing was seeded. Run npm run validate-drills for details.')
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
