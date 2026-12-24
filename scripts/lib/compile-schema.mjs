// Turns schemas/drill.schema.json into plain validation code (drill-schema.generated.mjs). Ajv normally
// builds that code while running, which the site's Content-Security-Policy forbids in the browser, where
// the editor page checks drafts. `npm run build-schema` writes the file; a test fails if it is out of date.
import Ajv from 'ajv'
import standaloneCode from 'ajv/dist/standalone/index.js'

const HELPERS = {
  // Drills are plain JSON, so two values are equal when their keys and values are.
  'ajv/dist/runtime/equal': `const equal = (a, b) => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]));
};`,
  'ajv/dist/runtime/ucs2length': `const ucs2length = (s) => [...s].length;`,
}

export function compileSchema(schema) {
  const ajv = new Ajv({ allErrors: true, code: { source: true, esm: true } })
  const write = standaloneCode.default ?? standaloneCode
  let code = write(ajv, ajv.compile(schema))
  // Ajv loads its small helpers with require(), which isn't available in a module: use our own copies.
  const used = new Set()
  code = code.replace(/require\("([^"]+)"\)\.default/g, (_, path) => {
    if (!HELPERS[path]) throw new Error(`compile-schema.mjs has no copy of ${path}`)
    used.add(path)
    return path.split('/').pop()
  })
  const helpers = [...used].map((path) => HELPERS[path]).join('\n')
  return `// Generated from schemas/drill.schema.json by \`npm run build-schema\`. Don't edit.\n/* eslint-disable */\n${helpers}\n${code}\n`
}
