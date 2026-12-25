# Submission answers (draft)

Answers for the Amplify Your Ideas submission, ready to paste. Fill in every `TODO` before submitting. The demo account's login goes into the submission form only, never into this file.

## Checklist from the official terms

| Requirement | Status | Where |
|---|---|---|
| AWS Agent Toolkit with the Amplify skill, installed and used to build the app; the competition page asks for proof of both | Evidence collected; two screenshots to add | [docs/proof/](proof/README.md) |
| Web app with an Amplify front end, on the Amplify free tier, live and public | TODO | LIVE-APP-URL |
| Public GitHub repo with an OSI-approved licence and a README | TODO | https://github.com/sarah-chowdhury4/agent-drills |
| Demo video under 3 minutes, competition named out loud, description starts with `#AWSAmplifyCompetition`, public | TODO | VIDEO-URL |
| Article of 500+ words published on AWS Builder Center | TODO | ARTICLE-URL |
| Exactly one category tag on the Builder Center project | TODO | CATEGORY-TAG |
| Original app, not published before | Yes | Built during the contest window |

## Project title

AgentDrills

## One-line description

AgentDrills turns this week's attacks on AI coding agents into 5-minute drills played inside a realistic repo, matched to the tools your team actually uses.

## Description

TODO: 2–3 short paragraphs. Cover the problem (agent tools are being attacked, and security training still means a yearly phishing video), what a drill is (spot the poisoned line in a realistic file, then watch what the agent would have done), how drills are made (advisories, then MITRE ATLAS labels, then Amazon Bedrock drafts, then automatic checks and a second AI review, with an editor able to withdraw any drill), and the results from the study (RESULTS).

## Category

CATEGORY-TAG (`#workplace-efficiency` unless a buyer confirms interest by Jan 5; then possibly `#commercial-potential`)

## Links

- Live app: LIVE-APP-URL
- Try a drill with no account: LIVE-APP-URL/try
- Repository: https://github.com/sarah-chowdhury4/agent-drills
- Demo video: VIDEO-URL
- Article: ARTICLE-URL

## How judges can try it

- With no account: open LIVE-APP-URL and choose "Try a drill".
- With the demo account: the login is given in the submission form.

## AWS services used

| Service | Used for |
|---|---|
| AWS Amplify (Gen 3, Basic plan) | Hosting, sign-in with player and editor roles, Postgres, the Data API |
| Amazon Bedrock | Drafting drills from news and advisories in weekly batches, and reviewing each one before it is published |
| TODO: the scheduler chosen in research | The weekly ingest and generation run |

## Running cost

Amplify Basic plan: $0. Bedrock: TODO per month (from the generation logs).

## Proof the Amplify skill was used

See [docs/proof/](proof/README.md): the install, the skill's use during the build, and the deployments.
