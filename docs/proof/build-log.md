# Build log: Amplify skill usage

The contest rules require the AWS Agent Toolkit's Amplify skill to be installed and used to build the app. Each line records one session where the coding agent did Amplify work. Screenshots for each entry sit next to this file, named `YYYY-MM-DD-<milestone>.png`.

| Date | Milestone | What the agent did | Amplify commands run | Screenshot |
|---|---|---|---|---|
| 2026-12-12 | M0 | Installed the Amplify skill (v3) for Claude Code, Cursor and OpenCode | `aws agent-toolkit add-skill --skill-name aws-amplify` | [2026-12-12-skill-install.png](2026-12-12-skill-install.png) |
| 2026-12-15 | M0 | Claude Code, using the Amplify skill: scaffolded the Gen 3 fullstack config (Postgres, sign-in, Data API), built locally, then created the app and deployed frontend and backend to `preview` (backend READY, site answered 200) | `aws amplifygen3 app list`, `aws amplifygen3 local init --type fullstack --app agentdrills`, `aws amplifygen3 deploy` | 2026-12-15-M0.png (to add) |
| 2026-12-15 | M0 | Fresh clone of the public repo, following the README: the local backend (gateway, Postgres, auth, Mailpit) started healthy in Docker and the dev server served the app | `aws amplifygen3 local run`, `aws amplifygen3 local status`, `aws amplifygen3 local stop` | |
| 2026-12-15 | M1 | Claude Code, using the Amplify skill: wrote the core migration (8 tables, grants, row level security, an editor-check function), set the sign-in name, built sign-up/sign-in pages, seed and set-editor scripts, and RLS tests; applied and linted locally, deployed to `preview` (1 migration applied), seeded the tools catalog there | `aws amplifygen3 local migration create`, `local run`, `local migration list`, `local db lint`, `local db query`, `local backend user create/delete`, `aws amplifygen3 deploy`, `aws amplifygen3 backend info` | |
