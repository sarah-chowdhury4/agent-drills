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

The browser never calls the backend's own address. It calls `/backend/rest` and `/backend/auth` on the site, which pass the request on (`app/backend`), because some antivirus programs block the shared `amplify.app` domain that backends run on. For the same reason, sign-up and password reset email a 6-digit code instead of a link. Locally, those emails arrive at http://localhost:8025.

### Check a running app

The health check opens the site, checks its security headers, reads from the Data API, and confirms a guest can't read private data. With no arguments it checks the local stack.

| Windows (PowerShell) | macOS / Linux |
|---|---|
| `.\scripts\health-check.ps1` | `./scripts/health-check.sh` |
| `.\scripts\health-check.ps1 -SiteUrl <site URL> -BackendUrl <backend URL>` | `./scripts/health-check.sh <site URL> <backend URL>` |

For a deployed environment, first set `AMPLIFY_BACKEND_PUBLISHABLE_KEY` to the app's publishable key (the one the browser uses). A backend that has been idle can take up to a minute to answer its first request.

### Study results

`npm run study-report` prints the study's results as Markdown: threats caught and safe cases wrongly stopped before and after the drills, times, and the study drills. It reports totals and medians only. Add `-- --out docs/proof/study-results.md` to save it.

Each test has 7 core questions: 4 threats and 3 safe cases, so a player who suspects everything doesn't score well. People who choose the 25-minute session answer 5 more after them (3 threats, 2 safe). The main scores use the core questions, which everyone answers; the long session is reported separately. Each person sees the questions in their own order. The three study drills are two attacks with a safe case between them. The report counts people who had practised before joining and shows the scores without them.

The report also covers engagement: who read a drill's explanation to the end, who opened an article, who came back for another drill within a week, and how often people say they read articles and would do drills.

The study has no comparison group: a rise shows that people did better after the drills, not that the drills caused it.

The study starts closed. An editor opens and closes it at the top of the review page (`/editor`), with an optional closing time. While it is closed nobody can join, the home page doesn't show its banner, and people already part-way through have 24 hours to finish.

### Deleting an account

People delete their own account in Account settings (`/account`), after entering their password. The account and everything linked to it are erased. Study data stays under a random ID with nothing that identifies the person, so the study report doesn't change (`keep_study_data()` in [migrations](migrations/20261224200000_keep_study_data.sql)). Editor accounts can't be deleted there. Deleting a user with the AWS CLI erases their study data too.

This is the only place the website uses the backend's admin access ([lib/delete-account.ts](lib/delete-account.ts)). It acts only on the account the caller's own session and password belong to.

### Demo account

`npm run demo-account` creates a verified player account for reviewers (default `judge-demo@example.com`, or `-- --email <address>`). The password is random and written only to `local/demo-account.json`, which git ignores; the script never prints it. Run it again with `-- --reset` for a new password. For a deployed backend, set `AMPLIFY_BACKEND_URL` and `AWS_REGION` first, as for `npm run seed`.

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

### Draft drills with Claude on Amazon Bedrock (optional)

```
npm run generate -- --fake-model   # try the pipeline with a canned reply: no AWS, no cost
npm run generate                   # draft up to 3 drills with Bedrock: news stories first, then advisories
npm run generate -- --from news     # only from news stories (npm run news collects them)
npm run generate -- --story TOPIC --hold   # draft one news story and leave it at /editor for a person
npm run generate -- --dry-run      # call Bedrock and print the drafts, save nothing
```

The job sends Claude our one-line summary of an advisory (never the advisory's own text), asks for a drill in the format of `schemas/drill.schema.json`, and checks the reply: example.com addresses only, nothing that looks like a real key, no real package names, no working attack commands, a valid answer. A draft that fails gets one retry; a second failure is logged and never saved. Each run logs its token counts and an estimated cost, and stops starting new drafts once it passes `GENERATE_MAX_COST_USD` (default $1).

**Drills are published automatically, with no person reading them first.** A draft that passes those checks gets a second AI review ([prompts/review-drill.md](prompts/review-drill.md)): it plays the drill without being told the answer, and the code compares the two; then it checks that the explanation matches the files, that only one answer can be defended, and that the wording is fair to any product named. A drill that passes goes live at once. Anything else, including a review that couldn't run, stays a draft at `/editor` with the reason. The reviewer is the same kind of model as the writer, so it can miss a mistake: `/editor` lists every automatically published drill with an **Unpublish** button, which takes it away from players at once and keeps their answers.

To approve every drill by hand instead, set `GENERATE_AUTO_PUBLISH=false` (in `.env`, or as a repository variable for the weekly workflow).

It needs AWS credentials that may call Bedrock (`bedrock:InvokeModel`), access to the model in your AWS account, and the model's inference profile ID in `.env`:

```
BEDROCK_MODEL_ID=us.anthropic.claude-opus-4-6-v1
AWS_REGION=us-east-1
```

Bedrock grants access per model and per account, so check which Claude models yours can call (Bedrock console, Model catalog). The job calls Bedrock's `bedrock-runtime` endpoint, which serves Claude 4.5 and later.

The workflow in `.github/workflows/weekly-drafts.yml` runs ingest and generate every Monday. It stays off until the repository has the variables it lists, including an IAM role it can assume through GitHub's OIDC token. The role needs `bedrock:InvokeModel` on the model and `amplifygen3:Connect` on the backend branch it writes to. Its trust policy should allow only the `main` branch of your repository: check the subject format first with `gh api repos/OWNER/REPO/actions/oidc/customization/sub`, because repositories that use immutable subjects send `repo:OWNER@OWNER_ID/REPO@REPO_ID:ref:refs/heads/main` rather than `repo:OWNER/REPO:ref:refs/heads/main`, and a mismatch fails with "Not authorized to perform sts:AssumeRoleWithWebIdentity".

### Collect the daily news (optional)

`npm run news` reads the security news sites and research blogs in [data/news-sources.json](data/news-sources.json), keeps articles about attacks on AI coding agents and their tools, and shows them on `/threats` (This Week and Past Threats) and at `/feed.xml` as an RSS feed. A keyword filter drops most articles; Claude on Bedrock checks the rest, writes a one-line summary in its own words, and groups articles about the same incident. Sources without a feed are read through [r.jina.ai](https://r.jina.ai). Only headlines, links, dates and the summaries are stored.

```bash
npm run news -- --dry-run      # fetch and filter only; prints the articles Claude would check
npm run news -- --fake-model   # the whole job without AWS: the keyword filter decides
npm run news                   # needs BEDROCK_MODEL_ID; about $0.02-0.07 a run
```

`.github/workflows/daily-news.yml` runs it every day with the same variables and role as the weekly drafts. An optional `JINA_API_KEY` secret raises r.jina.ai's rate limit. Why these sources: [docs/NEWS_SOURCES.md](docs/NEWS_SOURCES.md).

## How the Amplify skill was used

See [docs/proof/](docs/proof/README.md).

## Data sources

- [GitHub Advisory Database](https://github.com/github/advisory-database), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). AgentDrills stores facts from it (IDs, package names, versions, severity, CWE IDs, dates) and links to each advisory.
- [OSV](https://osv.dev), which aggregates advisories from many sources, each under its own licence.
- News headlines and links from the sites in [data/news-sources.json](data/news-sources.json); each story links to the original articles. Article text is never stored or shown, and summaries are written fresh.
- [MITRE ATLAS](https://atlas.mitre.org) technique IDs, names and links, from [atlas-data](https://github.com/mitre-atlas/atlas-data) (Apache-2.0, (c) The MITRE Corporation). MITRE ATLAS is a trademark of The MITRE Corporation.

## Security

Found a security problem? Report it privately: see [SECURITY.md](SECURITY.md), which also sums up how the site is protected.

## License

[MIT](LICENSE)
