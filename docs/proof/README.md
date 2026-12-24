# Proof for the Amplify Your Ideas submission

The [competition page](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas) (read Dec 25, 2026) asks every submission for "proof that the Amplify skill was installed in the AWS Agent Toolkit, and used to build your app". It doesn't say what form the proof takes. This folder holds what we have.

## 1. The skill was installed

| File | What it shows |
|---|---|
| [2026-12-12-skill-install.png](2026-12-12-skill-install.png) | The terminal on Dec 12: `aws agent-toolkit add-skill --skill-name aws-amplify` installs version 3 for Claude Code, Cursor and OpenCode |
| [skill-installed.txt](skill-installed.txt) | The AWS CLI's own list of installed skills on Dec 25, with the version |

## 2. The skill was used to build the app

| File | What it shows |
|---|---|
| [skill-usage.csv](skill-usage.csv) | Taken from Claude Code's session log, Dec 15 to 24: the moment the skill was loaded, each of its reference files the agent opened, and every `aws amplifygen3` command it ran, with times in UTC |
| [build-log.md](build-log.md) | What the agent built in each session, and the Amplify commands it used |

The skill was loaded on Dec 15 at 05:44 UTC. The first deployment followed at 05:55 UTC. Since then the log holds 237 Amplify commands (24 of them `deploy`) and 29 readings of 22 of the skill's reference files.

How to read the CSV: it covers the main Claude Code session only, so other tools' work isn't in it. Commands are cut to their verbs, without names, options or queries. It lists commands that were started, including ones that failed. Help pages are left out.

## 3. The app runs on AWS Amplify

| File | What it shows |
|---|---|
| [deployments.txt](deployments.txt) | The app, its backend and all 20 deployments from Dec 15 to 25, from `aws amplifygen3 app get` and `deployment list` |
| [2026-12-15-M0.png](2026-12-15-M0.png), [2026-12-15-M1-sign-in.png](2026-12-15-M1-sign-in.png) | The preview site on Dec 15 |
| [2026-12-25-preview-live.png](2026-12-25-preview-live.png) | The preview site on Dec 25 |

## Still to add

- [ ] A screenshot of the coding agent running an Amplify command, such as the production deploy.
- [ ] A screenshot of the app in the AWS console showing the Basic (free) plan, with the account number hidden. Nothing here shows the plan yet.
- [ ] After the production deploy: a screenshot of the public site, and a new `deployments.txt`.
