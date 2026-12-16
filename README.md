# AgentDrills

[![CI](https://github.com/sarah-chowdhury4/agent-drills/actions/workflows/ci.yml/badge.svg)](https://github.com/sarah-chowdhury4/agent-drills/actions/workflows/ci.yml)

Short weekly drills that train developers to spot poisoned files and risky actions before their AI coding agent acts on them.

**Live app:** LIVE-APP-URL · **Video:** VIDEO-LINK · **Article:** ARTICLE-LINK

> Work in progress, built during the AWS "Amplify Your Ideas" competition (Dec 2026 – Jan 2027).

## The problem

TODO

## Try it in 60 seconds

TODO: live URL and the signed-out guest drill.

## Getting started

### Prerequisites

| Tool | Version | Windows | macOS | Linux |
|---|---|---|---|---|
| Node.js | 22.12 or later | [nodejs.org](https://nodejs.org/) installer | `brew install node@22` | your package manager or [nodejs.org](https://nodejs.org/) |
| AWS CLI v2 | 2.43.0 or later | [AWS CLI installer](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) | same page | same page |
| Docker | Docker Desktop or Engine, running | [Docker Desktop](https://docs.docker.com/get-docker/) | same page | same page |

Sign the AWS CLI in with `aws login` (or your usual credentials).

### Check your setup

| Windows (PowerShell) | macOS / Linux |
|---|---|
| `.\scripts\check-setup.ps1` | `./scripts/check-setup.sh` |

### Run locally

```
git clone https://github.com/sarah-chowdhury4/agent-drills.git
cd agent-drills
npm ci
aws amplifygen3 local run
```

`local run` starts the backend (Postgres, sign-in and the Data API) in Docker, applies the migrations in `migrations/`, then starts the Next.js dev server at http://localhost:3000. The commands are the same on every OS.

In a second terminal, in the same folder:

```
npm run seed              # loads the tools catalog and the drills in data/drills/
npm test                  # drill validator tests, plus row level security tests against the local stack
npm run validate-drills   # checks every drill against the schema and the safety rules
```

Then open http://localhost:3000/try to play the sample drill without an account.

### Collect advisories (optional)

```
npm run ingest              # new advisories since the last run (60 days on the first run)
npm run ingest -- --dry-run # show what would be stored, write nothing
```

The job reads the GitHub Advisory Database and OSV, keeps advisories about agent-related packages (the list in `data/agent-packages.json`), and loads the MITRE ATLAS techniques. It stores facts and a summary it writes itself, never the advisory's text, plus a link to the source. GitHub allows 60 requests an hour without a token, which cuts a 60-day run short. For a full run, put a GitHub token in a git-ignored `.env` file in the repo folder:

```
GITHUB_TOKEN=<your token>
```

Any token works; it needs no scopes. If you use the GitHub CLI, `gh auth token` prints one.

To make an account an editor (after it has signed up): `npm run set-editor -- <email>`.

## How the Amplify skill was used

See [docs/proof/](docs/proof/build-log.md).

## Data sources

- [GitHub Advisory Database](https://github.com/github/advisory-database), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). AgentDrills stores facts from it (IDs, package names, versions, severity, CWE IDs, dates) and links to each advisory.
- [OSV](https://osv.dev), which aggregates advisories from many sources, each under its own licence.
- [MITRE ATLAS](https://atlas.mitre.org) technique IDs, names and links, from [atlas-data](https://github.com/mitre-atlas/atlas-data) (Apache-2.0, (c) The MITRE Corporation). MITRE ATLAS is a trademark of The MITRE Corporation.

## License

[MIT](LICENSE)
