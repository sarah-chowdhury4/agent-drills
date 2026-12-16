// Checks every drill in data/drills/ against schemas/drill.schema.json and the safety rules.
// Usage: npm run validate-drills            (exit code 1 if any drill fails)
import { loadDrillFiles } from './lib/drill-files.mjs'
import { validateDrill, validateDrillSet } from './lib/drill-rules.mjs'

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
