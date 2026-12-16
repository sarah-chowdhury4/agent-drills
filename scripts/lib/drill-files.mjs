// Reads authored drills from disk (Node only; drill-rules.mjs stays browser-safe).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Reads every *.json file in a folder, sorted by name. */
export function loadDrillFiles(dir = 'data/drills') {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({ file: join(dir, f), drill: JSON.parse(readFileSync(join(dir, f), 'utf8')) }))
}
