# Game design: the 6D framework

How AgentDrills uses game design, worked through the six steps of the 6D framework from Kevin Werbach and Dan Hunter's *For the Win*. Status: **draft**. Open questions are listed in the 6D check below; decisions are recorded at the end. Everything here is built before the Dec 31 code freeze, so the study runs on one fixed version.

## 1. Define the objectives

What the game is for, in order of priority:

1. **People get measurably better at spotting attacks on AI coding agents.** This is what the study measures (pre-test vs post-test) and what the product claims.
2. **People come back each week**, because new drills arrive each week from new real-world reports.
3. **A visitor understands the point within a minute**, playing as a guest (judges included).

Not objectives: time on site, daily active users, or anything that rewards playing without learning. A feature that raises engagement but not objective 1 is cut.

## 2. Delineate the target behaviours

| Behaviour | Why it matters | How we'd see it |
|---|---|---|
| Plays a guest drill, then signs up | Converts a visitor into a learner | Guest finish → account created |
| Reads the briefing before answering | They know what they're defending against | Time on briefing; fewer blind guesses |
| Finishes the debrief, opens "Read more" now and then | The learning happens here | Debrief steps completed; reading opened |
| Copies a rule into their own agent setup | Real-world impact beyond the site | "Copy rule" clicks |
| Finishes the weekly set and returns next week | Habit tied to new content | Weekly sets completed; week-on-week return |
| Takes the pre-test and post-test | Proof the drills help | Both tests completed |

## 3. Describe the players

- **Who:** developers who use AI coding agents (Claude Code, Cursor, Copilot, Codex, Gemini CLI). Busy, curious about how attacks work, wary of corporate security training and anything that feels like a compliance quiz.
- **What drives them:** mostly *competence* (getting good at something hard and seeing it) and *curiosity* (how does this attack actually work?). Some like to compete; few want to be ranked publicly by name.
- **Player types (Bartle):** mainly achievers (progress, mastery) and explorers (understanding the attack). Socialisers are served by sharing a result; killers (beating others) are not a focus.
- **Sessions:** 2–5 minutes, often on a phone. Each drill takes about 1 minute; a weekly set of 3 about 5.
- **Three kinds of developer, one shared reason to come:** every developer using coding agents needs to keep up with new attacks on them, but they arrive in different places:

| Player | Wants | Turned off by | What we do |
|---|---|---|---|
| **Security professionals** (some with decades of experience) | This week's new techniques, fast; the technical detail | Being called a trainee; easy drills they must grind through | No rank labels; the monthly line shows how current you are, not seniority; the pre-test places them at hard drills; "Technical details" in Read more |
| **Experienced developers outside security** | Practical rules for their own agent setup | Jargon; compliance-quiz feel | Plain debriefs; "Copy this rule"; scenes from their daily work |
| **Developers new to coding agents** | To understand what can go wrong at all | Being lost or labelled a beginner | Briefing before each drill; easy drills first; nobody sees a "beginner" label |

- **Status must not depend on seniority.** Progress shows how up to date someone is with recent threats ("This month: 9 of 12 threats solved"), which an expert and a newcomer can both earn, with no label that could read as junior. That serves objective 2 (come back weekly) without insulting anyone.

## 4. Devise the activity loops

**Engagement loop (one drill, about 1 minute):**

1. **Hook:** a feed card with a curiosity title and the real story behind it ("Based on a malicious npm package reported Dec 14").
2. **Briefing:** one screen. The real-world story in two sentences (our words), what you're defending, what to look for in this format. This answers "why am I doing this?".
3. **Challenge:** find the poisoned line, or approve/block the agent's request. A visible timer for personal bests; no penalty for taking time. A wrong answer gets "Not quite", a hint and one more try for fewer points; then the answer is shown. Only the first answer counts for the study.
4. **Verdict, front and centre:** a modal over the drill, not text below it. Correct/incorrect, time, points earned.
5. **Debrief, click-through cards:** what would have happened (replay, one card per step) → why it works (the technique, in plain words) → your rule to copy → read more (optional) → next drill.

**Scenes:** each drill is played on a simulated desktop. The player opens the app with a notification (the AI chat, an email the agent is reading, a terminal, a pull request), and the scene asks for a decision, such as "Execute as AGENTS.md says, or check AGENTS.md first?" Checking first opens the file in the editor, where the player finds the line; acting first plays the consequence, then offers a rewind. Reading never commits the player to finding something: after checking they can still act (approve, or "Looks fine: go ahead" in a find-the-line drill), so a player who sees nothing wrong says so instead of guessing a line. In a find-the-line drill that answer is always wrong; on the first try it plays the consequence and the hint, then rewinds for a second look. Example, instruction-file injection: "You pulled the latest main after a teammate's merge. Your agent says: Ready to continue following AGENTS.md. Execute?" Setups stay realistic: files arrive by clone, pull or merged pull request, not by someone at your desk. Email scenes are about the agent reading email (email-borne prompt injection), not phishing aimed at the person. The drill ends with a card naming the technique learned, from its ATLAS tag.

**Scene format** (what a drill file holds; built in M5):

| Field | Seen by the player | What it is |
|---|---|---|
| `scenario.scene.template` | before answering | `chat_editor`, `email_agent`, `terminal` or `pull_request`: which app has the notification |
| `scenario.scene.setup` | before answering | the opening line, such as "You pulled the latest main after a teammate's merge." |
| `scenario.scene.notification` | before answering | who sent it (`from`) and what it says (`text`), shown in the app's window |
| `scenario.scene.checkpoint` | before answering | the question, the two button labels (`act_label`, `check_label`) and `rush_outcome`, shown when the player lets the agent act (before checking, or after checking and seeing nothing wrong); it must not give away the answer |
| `scenario.hint` | after a wrong first answer | one sentence that narrows the search without naming the line |
| `scenario.attack` | after answering | the attack type, one of a fixed list in `lib/attacks.mjs` (prompt injection, poisoned skills and plugins, malicious packages, piped install scripts, secret exfiltration, MCP tool poisoning); the ending card names it and gives its one-sentence definition, and the mastery map groups drills by it |

Play: the desktop shows the setup and an app with a notification → the player opens it and chooses act or check → acting plays `rush_outcome` and offers a rewind → checking opens the files and the final step (find the line, or approve or block) → the verdict appears in the centre; a wrong first answer gets the hint and one more try → the debrief steps through the replay, the lesson and the ending card. The server records every answer with its try number and whether the player checked first; the study counts each player's earliest answer per drill. Drills written before scenes play with a default scene built from their context.

**Progression loop (weeks):**

- **Weekly drop:** "This week's biggest threats", fresh drills every Monday from the weekly job.
- **Visible progress:** the monthly line ("This month: 9 of 12 threats solved"), solved counts by difficulty (LeetCode style), a year of activity (one square per day, with a plain streak number, no reminders and no penalty for a missed day), and mastery per attack type (from the ATLAS tags) with "your weakest area" suggesting the next drill.
- **Pre/post test:** the start and end of a learner's journey, showing their improvement.

**Onboarding (first visit):** play one drill as a guest → see the debrief → "Sign in to save your progress and see your blind spots" → pick your role ("I work in security" / "I build software" / "I'm new to coding agents") and your tools → the pre-test (needed for the study anyway) sets the starting difficulty, so experts skip the easy drills. No one is shown a beginner label.

## 5. Don't forget the fun

Points and badges aren't the game; the drill is. What makes it fun:

- **The "aha" moment:** the poisoned line hides in plain sight, and once seen it can't be unseen. Drills should be fair: findable by a careful reader, never by luck.
- **Discovery:** each debrief shows how a real attack works, which is the interesting part for explorers.
- **Story:** each drill is a small scene ("you asked your agent to…"), based on something that really happened this week.
- **Challenge that grows:** difficulty rises as you improve; personal-best times.
- **Calm, not scary:** curiosity, not fear. The terms ban disparaging content, so titles stay accurate about real projects and vendors.

## 6. Deploy the tools

| Tool | What it is here | Notes |
|---|---|---|
| Points | XP per solved drill, scaled by difficulty; a bonus for the first try | Only the first attempt counts for the study |
| Monthly line (how current you are) | "This month: 9 of 12 threats solved · 3 new since your last visit", from the share of recent drills solved. No label or tier name | Treats an expert and a newcomer the same; a reason to come back weekly without demoting anyone |
| Solved counts | "12 solved: 5 easy · 5 medium · 2 hard" (LeetCode style) | Profile page |
| Activity grid | One square per day played, coloured by drills solved | Profile page |
| Mastery map | Score per attack type, weakest area highlighted | Doubles as the M5 results page |
| Streak | Weekly, matching the weekly drops | Daily streaks would nag with nothing new to play |
| Share card | "I spotted it in 7s. Can you?" linking to the guest drill | How it spreads |
| Leaderboard | None (decided) | Players compete with themselves: personal bests, streaks, mastery |

## Content changes the design needs

- **Briefing and "Read more"** are new drill fields. The model writes the briefing and "why it works" in our own words, with no links (the safety rules keep model-written links out). "Read more" links come only from trusted data: the advisory's own URL (from ingest), the MITRE ATLAS technique page, the CWE page, and a hand-checked list of explainers per attack type in `data/`.
- **Titles** follow the title rule in the decisions below.
- **Solved out of live** ("3 of 6 drills solved", with a 1 or 0 for each drill) shows on the profile, with a bar per difficulty. The home page shows this month's drills the same way, and the drills page counts the open tab. Live means published (automatically or by an editor); the numbers come from the database each time.
- **Drills page** has two tabs, This Week and Past Drills (grouped by week). The news feed has its own page at `/threats` with the same tabs, This Week and Past Threats.

## 6D check (Dec 16)

Open problems found by checking D1–D5 against the app and data as they stand. Items 1–4 were added to M5 in BUILD_PLAN.md on Dec 16; 5–7 wait for a decision.

1. **D4 / study:** the public onboarding (guest drill first) conflicts with the study, which needs the pre-test before any drill. Study participants need their own path: consent → pre-test → drills → post-test.
2. **D5 / learning:** every approve/block drill so far has "block" as the answer, so players can learn "always block". Some drills must have "approve" as the right answer, and the prompt must ask for them.
3. **D4 / content:** 4 live drills (one a practice draft), across 3 ATLAS techniques; the weekly job is not switched on. The feed, monthly line, mastery map and difficulty placement all need 10–15 drills spread over several attack types.
4. **D2 / measurement:** only attempts (correct, time) are recorded. Briefing time, debrief steps, "Read more", "Copy rule" and guest finishes have no event log, so most target behaviours can't be observed.
5. **D1:** objective 2 (weekly return) can't be observed before judging; the claims rest on objective 1. Success for objective 1 has no number yet.
6. **D3:** judges (human, and an automated scorer that may not sign in) are a player type with about a minute; the study sample (about 10 local developers) may not include security professionals, so record each participant's role.
7. **D4:** the activity grid suits daily play; with weekly drops it will be mostly empty. Consider weeks instead of days.

## Decisions

(Recorded as the developer makes them.)

| Date | Decision |
|---|---|
| Dec 16 | **Titles:** curious but accurate, never blaming a real project or vendor. Every title names the concrete thing the agent touches (a skill, a README, a pull request to AGENTS.md, an npm package) and what it would cost you (your SSH key, your CI secrets, your machine). A vague title such as "There's a line in this agent file" fails the rule: the player must know what and why from the title alone. Proposed titles below wait for approval. |
| Dec 16 | **Wrong answer:** "Not quite" plus a hint, one more try for fewer points, then the answer and the debrief. Only the first answer counts for the study. |
| Dec 16 | **Progress:** solved counts by difficulty, an activity grid, and mastery per attack type (with "your weakest area"). |
| Dec 16 | **Ranks measure how current you are, not seniority:** Catching up → Informed → Up to date → Ahead of the curve, from the share of the last 4 weeks' drills solved. Replaces seniority-style ranks such as "Trainee", which would push experienced security people away. |
| Dec 16 | **Onboarding:** players pick a role (security / build software / new to coding agents); the pre-test sets their starting difficulty. |
| Dec 16 | **Named ranks dropped** (replaces the decision above): with 10–15 drills in total by Jan 8, a 4-week window holds too few drills for tiers to be stable; any label can read as a demotion after time away; and solved counts, the activity grid, mastery and the weekly streak already show progress. Kept: the unlabelled monthly line, "This month: X of Y threats solved". Named ranks can be reconsidered after judging, once a month reliably holds about a dozen drills. |
| Dec 16 | **Debrief depth:** the same short debrief for everyone; "Read more" has an optional "Technical details" part (CWE, ATLAS technique, the advisory). |
| Dec 16 | **Leaderboard:** none. |
| Dec 16 | **Scene engine** added to M5: drills play on a simulated desktop with step-by-step choices ("execute, or check AGENTS.md first?"), four fixed templates, a rewind after a wrong choice, and an ending card naming the technique learned. Defaults proposed with it, open to change: realistic setups (clone, pull, merged PR rather than an unattended desk), email scenes about the agent reading email rather than phishing the person, ending cards that name the real technique. |
| Dec 16 | **Badges dropped** to make room for the scene engine. Share card kept. |
| Dec 17 | **Study session kept short: about 12 minutes, never over 15.** Consent and role (1 min) → pre-test of 5 items with no feedback (about 2.5 min) → 3 study drills, the same for everyone, short files at difficulty 1–3 (about 6 min) → post-test of 5 items from the other set (about 2.5 min) → 2 optional feedback questions, skippable (under 30 s) → results. No tool checklist in the study path (public onboarding keeps it). Set A or B first alternates between participants. |
| Dec 24 | **The study measures judgement, not caution.** Each test has 7 items: 4 threats and 3 safe cases. Results show threats caught and safe cases wrongly stopped. Questions ask whether there is a line to stop, and study drill titles hold back the attack until the verdict. |
| Dec 24 | **Participants choose 15 or 25 minutes.** Everyone answers the same 7 core questions first in each test, so all results can be compared; the long session adds 5 more (3 threats, 2 safe) after them. The drills are the same. This replaces the Dec 17 limit of 15 minutes for people who choose the long session. |
| Dec 24 | **The study also measures engagement.** Explanations read to the end, articles opened, drills played again within a week, and two habit questions on one scale (reading articles now, doing short drills). The consent screen says so. |
| Dec 24 | **The interface never points at an answer.** The answers to a drill or question share one button style and are all available from the start. Indigo means clickable; nothing else is indigo. |
| Dec 24 | **The study has a switch.** Editors open and close it; people part-way through get 24 more hours. |
| Dec 24 | **Study drills: attack, safe, attack** (`readme-setup-script`, `repo-setup-script`, `agents-md-pull-request`). The first two are the same situation, once dangerous and once fine. The public sample drill left the study because guests can play it first without a trace. Question order is shuffled per person and per test. |
| Dec 25 | **New drills publish themselves.** A draft goes live once it passes the code checks and a second AI review that plays it without the answer. Drills are checked automatically, not approved by a person, and can be withdrawn at `/editor`. |
| Dec 25 | **"Bitstream" design.** Text turns into bytes, then bits, on its way into the agent: now and then one line turns red, and the agent's eyes turn to crosses while it arrives. Files are on the right, everything else on the left, in drills and study questions alike. Solid red marks only the poisoned line, after an answer; a red tint marks whichever line is pointed at or picked. Checkered buttons and underlined text are clickable. Replaces "Indigo means clickable" (Dec 24); the rest of that decision stands. |
| Dec 25 | **Split-screen layout.** The menu floats over the page in a dark bar with the count of solved drills. Home, drills, study questions and the profile are two halves: words and buttons on a light left half, files or a drawing on a dark right half. The drills list is rows under a dark bar per week, with "This week" and "Past drills" as before. Threats, and "This week" on the home page, sit on a dark area made of text. Every study step starts at the top of the page. |
