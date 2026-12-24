// The JSON schema the model's reply is constrained to (structured outputs), derived from
// schemas/drill.schema.json so there is one source of truth.
//
// Structured outputs accept only part of JSON Schema: no string length, numeric range, array
// size or uniqueness constraints, and every object needs additionalProperties: false. Those
// keywords are removed here, and an array const becomes an array of enum values. drill-rules.mjs
// still checks the full schema afterwards, so a reply that breaks one of them is caught and
// retried. `status` and `is_hero` are left out: the job always saves drafts that are not the hero.
// `scene`, `hint` and `attack` are optional in authored drills but required of drafts.
import schema from '../../schemas/drill.schema.json' with { type: 'json' }

const DROP = new Set(['$schema', '$id', 'minLength', 'maxLength', 'minimum', 'maximum', 'minItems', 'maxItems', 'uniqueItems', 'pattern'])
const JOB_FIELDS = ['status', 'is_hero']

function strip(node) {
  if (Array.isArray(node)) return node.map(strip)
  if (!node || typeof node !== 'object') return node
  const out = {}
  for (const [key, value] of Object.entries(node)) {
    if (DROP.has(key)) continue
    // Older models (Claude 4.6 and earlier) reject a const whose value is an array or object.
    // Turn ["approve", "block"] into "an array of those values"; drill-rules still checks the exact list.
    if (key === 'const' && value && typeof value === 'object') {
      if (Array.isArray(value)) Object.assign(out, { type: 'array', items: { enum: [...new Set(value)] } })
      continue
    }
    out[key === 'oneOf' ? 'anyOf' : key] = strip(value)
  }
  return out
}

// Optional in authored drills (older drills have none), required of every new draft.
const DRAFT_REQUIRED = ['scene', 'hint', 'attack']

export function outputSchema() {
  const s = strip(schema)
  for (const f of JOB_FIELDS) delete s.properties[f]
  s.required = s.required.filter((f) => !JOB_FIELDS.includes(f))
  const scenario = s.properties.scenario
  delete scenario.properties.headline // only the hand-written study drills hold their title back
  // A draft always has a scene: keep only the object branch of "null or scene".
  scenario.properties.scene = scenario.properties.scene.anyOf.find((b) => b.type === 'object')
  scenario.required = [...scenario.required, ...DRAFT_REQUIRED]
  return s
}
