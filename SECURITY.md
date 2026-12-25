# Security policy

AgentDrills is a training site for spotting attacks on AI coding agents. Please report security problems with the site, its backend or its jobs privately, as described below.

## Reporting a vulnerability

Use GitHub's private reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Only the maintainers see the report.

Please include:

- what you found and where (a page, an API call, a file and line);
- the steps to reproduce it, with the smallest example you can;
- what an attacker could do with it.

Please don't open a public issue, pull request or discussion for a vulnerability until it is fixed.

## What to expect

- An acknowledgement within 3 days.
- An assessment, and a fix date if one is needed, within 7 days.
- Credit in the fix's release notes, if you'd like it.

This is a small project maintained by one person, so these are goals, not guarantees.

## In scope

- The site and its sign-in, sessions and account pages.
- Data access: a player reading or changing another player's data, or anything only editors should do. Access is enforced by row level security in the database (`migrations/`).
- The scheduled jobs in `.github/workflows/` and `jobs/`: the drafting job, the news collector and their AWS access.
- Secrets, tokens or personal data exposed in the repository, the site or its responses.

## Not a vulnerability

- **The drills' contents.** Every drill deliberately shows an attack: a poisoned README, a malicious package, a leaked-key pull request. These are fake, use made-up names and `example.com` addresses, and never run. A drill that teaches something wrong, or that could work as a real attack, is still worth reporting: open an ordinary issue.
- Findings that only come from automated scanners with no working example.
- Rate limits that are higher than you'd like, unless you can show real harm.
- Missing security headers on responses that already carry them (check `next.config.ts` first).

## Testing

Test only against your own account, on the local stack (see the README) where you can. Don't access other people's data, degrade the service, or run automated scans against the public site. Good-faith research that follows this policy is welcome, and we won't pursue it.

## How the site is protected

- **Sign-in:** the hosting platform's managed sign-in. Passwords are hashed by the platform, email must be verified, and sign-in is rate limited.
- **Data:** every table has row level security, and the browser holds only the public key. The jobs that write drafts and news sign their requests with short-lived AWS credentials from GitHub's OIDC login: no stored keys.
- **Browser:** a Content-Security-Policy with Trusted Types (`next.config.ts`, `public/trusted-types.js`), HSTS, frame denial and nosniff.
- **Supply chain:** Dependabot, CodeQL, and GitHub Actions pinned to commit SHAs.
- **Model output:** drafted drills are checked against a schema and content rules, then by a second AI review that treats the drill's text as data. Drills that pass are published without a person reading them; an editor can unpublish one at once. A drill whose review fails or can't run is never published.
