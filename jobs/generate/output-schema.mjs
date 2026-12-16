// The JSON schema the model's reply is constrained to (structured outputs), derived from
// schemas/drill.schema.json so there is one source of truth.
//
// Structured outputs accept only part of JSON Schema: no string length, numeric range, array
// size or uniqueness constraints, and every object needs additionalProperties: false. Those
// keywords are removed here; drill-rules.mjs still checks the full schema afterwards, so a reply
// that breaks one of them is caught and retried. `status` and `is_hero` are left out: the job
// always saves drafts that are not the hero.
import schema from '../../schemas/drill.schema.json' with { type: 'json' }

const DROP = new Set(['$schema', '$id', 'minLength', 'maxLength', 'minimum', 'maximum', 'minItems', 'maxItems', 'uniqueItems', 'pattern'])
const JOB_FIELDS = ['status', 'is_hero']

function strip(node) {
  if (Array.isArray(node)) return node.map(strip)
  if (!node || typeof node !== 'object') return node
  const out = {}
  for (const [key, value] of Object.entries(node)) {
    if (DROP.has(key)) continue
    out[key === 'oneOf' ? 'anyOf' : key] = strip(value)
  }
  return out
}

export function outputSchema() {
  const s = strip(schema)
  for (const f of JOB_FIELDS) delete s.properties[f]
  s.required = s.required.filter((f) => !JOB_FIELDS.includes(f))
  return s
}
