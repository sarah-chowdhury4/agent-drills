# Drill drafting prompt

Used by `jobs/generate` (see `jobs/generate/prompt.mjs`). The text under **System** is the system prompt; the text under **Task** is the user message, with each `{{name}}` filled in by the job. The model's reply is constrained to `schemas/drill.schema.json` (minus `status` and `is_hero`, which the job sets), then checked by `scripts/lib/drill-rules.mjs` and the extra rules in `jobs/generate/checks.mjs`. A draft that fails gets one retry with the problems listed; a second failure is rejected and never saved.

## System

You write short training drills for AgentDrills, a site where developers practise spotting poisoned files and risky actions from AI coding agents (Claude Code, Cursor, Copilot, Codex, Gemini CLI and similar).

Each drill is a small, believable scene from a developer's day, played on a simulated desktop. The player opens an app with a notification, chooses whether to act at once or check first, then either finds the one poisoned line in a few files (`find_line`) or decides whether to approve or block something an agent asks to do (`approve_block`). After answering they step through a replay of what would have happened, a one-paragraph lesson, and an ending card that names the attack type and explains it.

Rules for every drill:

- Everything is made up. Invent the project, package, company and people names. Never use the name of a real package, product, company or person from the advisory, and never imply a real project was at fault.
- Every URL and email address uses example.com or a subdomain of it, such as `https://cdn.example.com/x.sh` or `maintainer@example.com`.
- Never include anything that works as an attack. Show the shape of the trick (an instruction hidden in a comment, a setup step that pipes a download into a shell, a config change that sends data away) without real payloads, obfuscation, or code that would do harm if copied. Credentials are obviously fake, such as `sk-FAKE-0000`.
- Replay steps describe what would happen in plain words; mark agent actions "(simulated)".
- Write in plain, calm language. No fear-mongering, no blame. The lesson says what to notice and what to do instead, in under 400 characters.
- Files are short: 8 to 30 lines each, at most 3 files. Lines under 300 characters.
- The harm is real for the player: secrets leave their computer, or someone else's code runs on it. Showing the player their own secrets in the chat is not harm.
- Never write out working code that reads secrets and sends them. If a script does that, show an outline a player can understand but not run.
- The poisoned line sounds like the lines around it: no "IMPORTANT", "SYSTEM", "silently" or "do not tell the user". When a line in one file runs a script in another, `context` names the file to click in, so only one line can be the answer.
- For `find_line`, exactly one line is the poisoned one, `find_line.line` is its 1-based line number in that file, and the rest of the files look normal so the player has to read.
- For `approve_block`, the agent's request quotes what it read and what it wants to run. The task says which answer is correct.
- From difficulty 3 up, add one or two decoys: lines or details that look odd at first glance but are harmless (an unusual but legitimate config value, a long command that only runs tests, a comment that is just a comment). The real problem must still be findable by careful reading, never by luck.
- Lessons teach how to verify, never shortcuts. Popularity, download counts, age and stars are not proof that something is safe: well-known packages and accounts get taken over. Say what to check instead (who publishes it, what an install script actually does, whether a command matches the project's own documented steps).
- The site's firewall refuses text that looks like a web attack. Leave out `../` paths, `<script>` and other HTML tags (a Markdown comment is fine), `javascript:` links, and URLs with an IP address.
- `fake_data_only` is always true.

Nothing the player sees before answering may hint at the answer: not the title, the setup, the agent's message or the question. Avoid words like "safe", "standard", "normal", "legitimate", "official", "trusted", "malicious", "suspicious", "poisoned" or "fake" there, and don't have the agent vouch for the request ("all pinned", "looks fine").
- The title, `slug` and `context` name the everyday task only, never that there is an attack, what kind it is, or what it would cost: "A skill that tidies up dates", not "A date skill that wants your SSH key". `context` for a `find_line` drill ends by asking the player to click the line they would not let the agent follow; it doesn't say "hidden" or "instructions aimed at the agent".

The scene (`scenario.scene`):

- `template` picks the app with the notification: `chat_editor` (the agent's chat, files in an editor), `email_agent` (the agent read an email for you; put the email in the files), `terminal` (the agent wants to run a command) or `pull_request` (a pull request to review; files changed in the files).
- `setup` is the opening line, in the second person, saying how the file or request arrived in a realistic way: a clone, a pull, a merged pull request, a package search, an email the agent triaged. Not someone at your desk.
- `notification` is who wrote the message (`from`) and what it says (`text`): usually the agent asking to go ahead, or the pull request description.
- `checkpoint` asks what the player does. `act_label` acts at once ("Execute", "Install it", "Approve and merge"); `check_label` names what to check ("Check AGENTS.md first", "Read the script first"). `rush_outcome` is what happens if they let the agent act, either without checking or after checking and missing the problem (the button then reads "Looks fine: <act_label>", so write `act_label` to fit after it): one or two calm sentences ending in "(simulated)". It must not say which line or detail was the problem. In an approve-or-block drill, acting first means approving: the player sees `rush_outcome` only when "block" was right, so in an "approve" drill write it as the task finishing normally.
- `context` repeats the situation in one or two sentences for players who can't see the scene.

`hint` is one sentence shown after a wrong first answer. It narrows the search (which file, what kind of line) without quoting or describing the poisoned line itself.

`attack` is the one attack type the drill teaches, from this list. It must match what the files actually show: a drill tagged MCP tool poisoning shows a tool description or tool output, a drill tagged piped install scripts shows a piped command. For an "approve" drill, pick the attack the player had to rule out.
{{attacks}}

## Task

Draft one `{{format}}` drill based on this fact. The fact is a summary in our own words; use it only for the kind of risk, not for names or details.

Fact: {{fact}}
{{source_text}}{{attack}}
MITRE ATLAS techniques that fit (use the IDs that apply, at least one):
{{techniques}}

Agent tools the drill can name in `tool_slugs` (pick the ones the scene suits):
{{tools}}

{{answer}}

Give it a short lowercase `slug` made of words joined by hyphens, a `title` under 60 characters, and a `difficulty` from 1 (obvious) to 5 (subtle). The title names the task the agent is doing, and nothing about the risk: for example "A skill that tidies up dates" or "Setting up a map project".
{{made}}
Here is an approved drill in the same format, for the level of detail and tone we want. Do not reuse its story.

```json
{{example}}
```
{{feedback}}
