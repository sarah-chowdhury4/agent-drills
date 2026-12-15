# Build log: Amplify skill usage

The contest rules require the AWS Agent Toolkit's Amplify skill to be installed and used to build the app. Each line records one session where the coding agent did Amplify work. Screenshots for each entry sit next to this file, named `YYYY-MM-DD-<milestone>.png`.

| Date | Milestone | What the agent did | Amplify commands run | Screenshot |
|---|---|---|---|---|
| 2026-12-12 | M0 | Installed the Amplify skill (v3) for Claude Code, Cursor and OpenCode | `aws agent-toolkit add-skill --skill-name aws-amplify` | [2026-12-12-skill-install.png](2026-12-12-skill-install.png) |
| 2026-12-15 | M0 | Claude Code, using the Amplify skill: scaffolded the Gen 3 fullstack config (Postgres, sign-in, Data API), built locally, then created the app and deployed frontend and backend to `preview` (backend READY, site answered 200) | `aws amplifygen3 app list`, `aws amplifygen3 local init --type fullstack --app agentdrills`, `aws amplifygen3 deploy` | 2026-12-15-M0.png (to add) |
| 2026-12-15 | M0 | Fresh clone of the public repo, following the README: the local backend (gateway, Postgres, auth, Mailpit) started healthy in Docker and the dev server served the app | `aws amplifygen3 local run`, `aws amplifygen3 local status`, `aws amplifygen3 local stop` | |
