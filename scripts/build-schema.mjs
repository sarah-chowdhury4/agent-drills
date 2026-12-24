// Writes scripts/lib/drill-schema.generated.mjs. Run it after changing schemas/drill.schema.json.
import { readFileSync, writeFileSync } from 'node:fs'
import { compileSchema } from './lib/compile-schema.mjs'

const schema = JSON.parse(readFileSync(new URL('../schemas/drill.schema.json', import.meta.url), 'utf8'))
writeFileSync(new URL('./lib/drill-schema.generated.mjs', import.meta.url), compileSchema(schema))
console.log('Wrote scripts/lib/drill-schema.generated.mjs')
