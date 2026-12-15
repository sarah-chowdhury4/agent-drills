// Loads reference data into the backend. Safe to re-run: rows are upserted by their unique key.
// Usage: npm run seed
import { readFileSync } from 'node:fs'
import { serviceClient } from './lib/service-client.mjs'

const backend = serviceClient()

const { tools } = JSON.parse(readFileSync('data/tools.json', 'utf8'))
const { data, error } = await backend.from('tools').upsert(tools, { onConflict: 'slug' }).select('slug')
if (error) {
  console.error(`Seeding tools failed: ${error.code ?? ''} ${error.message}`)
  process.exit(1)
}
console.log(`tools: ${data.length} upserted`)
