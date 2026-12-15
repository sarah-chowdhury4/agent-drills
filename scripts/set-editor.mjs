// Makes an existing user an editor (or a player again with --player).
// Roles are never changed from the app UI. The user must have signed up and verified their email.
// Usage: npm run set-editor -- <user-email> [--player]
import { adminClient, serviceClient } from './lib/service-client.mjs'

const args = process.argv.slice(2)
const email = args.find((a) => !a.startsWith('--'))
const role = args.includes('--player') ? 'player' : 'editor'
if (!email) {
  console.error('Usage: npm run set-editor -- <user-email> [--player]')
  process.exit(1)
}

const { data: found, error: findError } = await adminClient().listUsers({ search: { field: 'email', value: email } })
if (findError) {
  console.error(`Looking up the user failed: ${findError.message}`)
  process.exit(1)
}
const user = found.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())
if (!user) {
  console.error(`No user with the email ${email}. They need to sign up first.`)
  process.exit(1)
}
if (role === 'editor' && !user.emailVerified) {
  console.error(`${email} has not verified their email, so it could belong to someone else. Not changed.`)
  process.exit(1)
}

const { error } = await serviceClient()
  .from('profiles')
  .upsert({ user_id: user.id, role }, { onConflict: 'user_id' })
if (error) {
  console.error(`Setting the role failed: ${error.code ?? ''} ${error.message}`)
  process.exit(1)
}
console.log(`${email} is now ${role === 'editor' ? 'an editor' : 'a player'}.`)
