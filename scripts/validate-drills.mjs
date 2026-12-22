// Checks every drill in data/drills/ against schemas/drill.schema.json and the safety rules, then
// the pre/post-test sets in data/assessments/ (when checking the default folder).
// Usage: npm run validate-drills            (exit code 1 if anything fails)
import { readFileSync } from 'node:fs'
import { loadDrillFiles } from './lib/drill-files.mjs'
import { validateDrill, validateDrillSet } from './lib/drill-rules.mjs'
import { validateAssessmentPair, validateAssessmentSet } from './lib/assessment-rules.mjs'

const dir = process.argv[2] ?? 'data/drills'
const files = loadDrillFiles(dir)
let failed = 0
for (const { file, drill } of files) {
  const errors = validateDrill(drill)
  if (errors.length) {
    failed++
    console.log(`FAIL ${file}`)
    for (const e of errors) console.log(`     ${e}`)
  } else {
    console.log(`PASS ${file}`)
  }
}
const setErrors = validateDrillSet(files.map((f) => f.drill))
for (const e of setErrors) console.log(`FAIL ${dir}: ${e}`)
if (failed || setErrors.length) process.exit(1)
console.log(`${files.length} drills valid`)

if (!process.argv[2]) {
  const sets = {}
  for (const name of ['A', 'B']) {
    const file = `data/assessments/set-${name.toLowerCase()}.json`
    sets[name] = JSON.parse(readFileSync(file, 'utf8'))
    const errors = validateAssessmentSet(sets[name], name)
    console.log(`${errors.length ? 'FAIL' : 'PASS'} ${file}`)
    for (const e of errors) console.log(`     ${e}`)
    if (errors.length) failed++
  }
  const pairErrors = failed ? [] : validateAssessmentPair(sets.A, sets.B)
  for (const e of pairErrors) console.log(`FAIL data/assessments: ${e}`)
  if (failed || pairErrors.length) process.exit(1)
  console.log('test sets A and B valid and matched')
}
