// Creates the demo account judges sign in with: a verified player (not an editor), with a strong
// random password. The password is written only to local/demo-account.json (git-ignored) and is
// never printed, so it can't end up in a terminal log or a screenshot.
//
// Usage: npm run demo-account -- [--email <address>] [--reset]
//   --email   the account's address (default judge-demo@example.com; example.com receives no mail,
//             which is fine: the account is created already verified)
//   --reset   the account exists: give it a new password and sign out its sessions
// Reads the backend in AMPLIFY_BACKEND_URL, else the local stack (see scripts/lib/service-client.mjs).
// For a deployed backend, set AMPLIFY_BACKEND_PUBLISHABLE_KEY too and the script also checks that
// the account can sign in.
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { adminClient, backendUrl, serviceClient } from './lib/service-client.mjs'

const { values: opts } = parseArgs({
  options: { email: { type: 'string', default: 'judge-demo@example.com' }, reset: { type: 'boolean', default: false } },
})
const email = opts.email.trim().toLowerCase()
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error(`demo-account: "${opts.email}" is not an email address.`)
  process.exit(1)
}

const url = backendUrl()
const admin = adminClient()
const password = randomBytes(18).toString('base64url') // 24 characters, about 144 bits

const found = await admin.listUsers({ search: { field: 'email', value: email } })
if (found.error) {
  console.error(`demo-account: looking up ${email} failed: ${found.error.message}`)
  process.exit(1)
}
let user = found.data.users.find((u) => u.email?.toLowerCase() === email)

if (user && !opts.reset) {
  console.log(`${email} already exists. Its password is in local/demo-account.json from when it was made.`)
  console.log('To give it a new password: npm run demo-account -- --reset')
  process.exit(0)
}
if (user) {
  const set = await admin.setUserPassword({ userId: user.id, newPassword: password })
  if (set.error) {
    console.error(`demo-account: setting the new password failed: ${set.error.message}`)
    process.exit(1)
  }
  await admin.revokeUserSessions({ userId: user.id })
} else {
  const created = await admin.createUser({ email, password, name: 'Demo judge', data: { emailVerified: true } })
  if (created.error || !created.data.user) {
    console.error(`demo-account: creating ${email} failed: ${created.error?.message}`)
    process.exit(1)
  }
  user = created.data.user
}

// Always a player: judges see what every player sees.
const profile = await serviceClient().from('profiles').upsert({ user_id: user.id, role: 'player' }, { onConflict: 'user_id' })
if (profile.error) {
  console.error(`demo-account: setting the profile failed: ${profile.error.message}`)
  process.exit(1)
}

mkdirSync('local', { recursive: true })
writeFileSync(
  'local/demo-account.json',
  JSON.stringify({ backend: url, email, password, role: 'player', updated_at: new Date().toISOString() }, null, 2) + '\n',
  { mode: 0o600 },
)
console.log(`${opts.reset ? 'New password set for' : 'Created'} ${email} (a verified player).`)
console.log('The password is in local/demo-account.json (git-ignored). Copy it from there into the submission form.')

// Check the account signs in, the way the browser does.
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? (/^http:\/\/(localhost|127\.0\.0\.1):/.test(url) ? 'hpk_v1.local' : '')
if (!key) {
  console.log('Skipped the sign-in check: set AMPLIFY_BACKEND_PUBLISHABLE_KEY to run it.')
} else {
  const client = createClient(url, key)
  const signIn = await client.auth.signIn.email({ email, password })
  if (signIn.error) {
    console.error(`demo-account: the sign-in check failed: ${signIn.error.message}`)
    process.exit(1)
  }
  const role = await client.from('profiles').select('role').single()
  console.log(`Sign-in check passed (role: ${role.data?.role ?? 'unknown'}).`)
  await client.auth.signOut()
}
