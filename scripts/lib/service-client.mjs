// A service_role client for scripts (bypasses RLS). Never import this from app code.
// Local stack: run inside `aws amplifygen3 local run`, or set AMPLIFY_BACKEND_URL=http://localhost:3001.
// Deployed: set AMPLIFY_BACKEND_URL to the environment's backend URL and AWS_REGION to its region;
// your AWS credentials (for example from `aws login`) sign the requests.
import { readFileSync } from 'node:fs'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'

export function backendUrl() {
  let url = process.env.AMPLIFY_BACKEND_URL
  if (!url) {
    // Fall back to the local stack this checkout started (amplify.local.json is git-ignored).
    try {
      url = JSON.parse(readFileSync('amplify.local.json', 'utf8'))?.local?.endpoint
    } catch {
      // no local stack recorded
    }
  }
  if (!url) {
    console.error('No backend found. Start the local stack with `aws amplifygen3 local run`, or set AMPLIFY_BACKEND_URL.')
    process.exit(1)
  }
  return url.replace(/\/+$/, '')
}

export function serviceClient() {
  return createClient(backendUrl(), { awsCredentialsProvider: fromNodeProviderChain() })
}

export function adminClient() {
  return createServerAdmin({ baseUrl: `${backendUrl()}/auth` })
}
