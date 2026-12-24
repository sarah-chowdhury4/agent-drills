// The study report: pre-test vs post-test scores, times, and the study drills, as Markdown.
// Usage: npm run study-report [-- options]
//   --out FILE         also write the report to FILE (for example docs/proof/study-results.md)
//   --feedback         include the participants' free-text feedback (read it first: it may name people)
//   --include-editors  count editor accounts too (left out by default: they test the app)
// Reads the backend in AMPLIFY_BACKEND_URL, else the local stack (see scripts/lib/service-client.mjs).
// Reports totals, medians and per-position shares only: no emails, names or user ids.
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { serviceClient } from './lib/service-client.mjs'
import { CORE_ITEMS } from './lib/assessment-rules.mjs'
import { HABITS, engagementStats, studyStats, withKept } from './lib/study-stats.mjs'

const { values: opts } = parseArgs({
  options: {
    out: { type: 'string' },
    feedback: { type: 'boolean', default: false },
    'include-editors': { type: 'boolean', default: false },
  },
})

const STUDY_DRILLS = ['readme-setup-script', 'repo-setup-script', 'agents-md-pull-request'] // as in lib/study.ts

const db = serviceClient()
async function must(query, what) {
  const { data, error } = await query
  if (error) {
    console.error(`study-report: ${what} failed: ${error.message}`)
    process.exit(1)
  }
  return data
}

const editors = new Set((await must(db.from('profiles').select('user_id').eq('role', 'editor'), 'reading editors')).map((p) => p.user_id))
const keep = (r) => opts['include-editors'] || !editors.has(r.user_id)
const sessions = (await must(db.from('study_sessions').select('*'), 'reading sessions')).filter(keep)
const ids = new Set(sessions.map((s) => s.user_id))
const responses = (await must(db.from('assessment_responses').select('user_id, item_id, phase, correct, time_ms'), 'reading responses')).filter((r) => ids.has(r.user_id))
const items = (await must(db.from('assessment_items').select('id, item_set, position, skill, answer'), 'reading items')).map(({ answer, ...i }) => ({
  ...i,
  safe: ['approve', 'go_ahead'].includes(answer?.choice),
}))
const drills = await must(db.from('drills').select('id, slug').in('slug', STUDY_DRILLS), 'reading drills')
const slugById = new Map(drills.map((d) => [d.id, d.slug]))
const consented = new Map(sessions.map((s) => [s.user_id, s.consented_at]))
// Anyone who answered any drill, study drill or not, before joining had a head start.
const practised = new Set(
  (await must(db.from('attempts').select('user_id, created_at').in('user_id', [...ids]), 'reading earlier practice'))
    .filter((a) => a.created_at < consented.get(a.user_id))
    .map((a) => a.user_id),
)
const attempts = (
  await must(
    db.from('attempts').select('user_id, drill_id, correct, try_number, checked_first, created_at').in('drill_id', drills.map((d) => d.id)),
    'reading attempts',
  )
)
  .filter((a) => ids.has(a.user_id) && a.created_at >= consented.get(a.user_id))
  .map((a) => ({ ...a, drill_slug: slugById.get(a.drill_id) }))

const events = (
  await must(
    db.from('drill_events').select('user_id, drill_id, kind, detail, created_at').in('drill_id', drills.map((d) => d.id)),
    'reading drill events',
  )
)
  .filter((e) => ids.has(e.user_id) && e.created_at >= consented.get(e.user_id))
  .map((e) => ({ ...e, drill_slug: slugById.get(e.drill_id) }))

// Any drill, not only the study's: this is about coming back.
const laterAttempts = ids.size ? await must(db.from('attempts').select('user_id, created_at').in('user_id', [...ids]), 'reading later practice') : []

// People who have deleted their account since: their study data, without who they were.
const kept = await must(db.from('study_kept').select('*'), 'reading the study data of deleted accounts')
const all = withKept({ sessions, responses, attempts, events, laterAttempts, practised }, kept, slugById)

const s = studyStats({ ...all, items, core: CORE_ITEMS })
const e = engagementStats({ ...all, now: Date.now() })
const num = (x, d = 1) => (x == null ? '–' : Number(x).toFixed(d))
const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`)
const secs = (ms) => (ms == null ? '–' : `${(ms / 1000).toFixed(1)} s`)
const inCore = items.filter((i) => i.item_set === 'A' && i.position <= CORE_ITEMS)
const total = inCore.length
const safeTotal = inCore.filter((i) => i.safe).length
const allTotal = items.filter((i) => i.item_set === 'A').length
const allSafe = items.filter((i) => i.item_set === 'A' && i.safe).length
const signed = (x) => (x == null ? '–' : (x >= 0 ? '+' : '') + num(x))

const lines = [
  '# Study results',
  '',
  `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. ${s.finished} of ${s.joined} participants finished${opts['include-editors'] ? ' (editor accounts included)' : ''}.`,
  '',
  '## Scores',
  '',
  `The ${total} questions everyone answered.`,
  '',
  `| | Before the drills | After |`,
  `|---|---|---|`,
  `| Mean threats caught (of ${total - safeTotal}) | ${num(s.preCaughtMean)} | ${num(s.postCaughtMean)} |`,
  `| Mean safe cases wrongly stopped (of ${safeTotal}; lower is better) | ${num(s.preFalseAlarmMean)} | ${num(s.postFalseAlarmMean)} |`,
  `| Mean correct (of ${total}) | ${num(s.preMean)} | ${num(s.postMean)} |`,
  `| Median correct | ${num(s.preMedian)} | ${num(s.postMedian)} |`,
  `| Median time per question | ${secs(s.preMedianMs)} | ${secs(s.postMedianMs)} |`,
  '',
  `Mean change: ${s.meanChange == null ? '–' : (s.meanChange >= 0 ? '+' : '') + num(s.meanChange)} correct. Improved: ${s.improved}, same: ${s.same}, worse: ${s.worse}.` +
    (s.signTestP == null ? '' : ` Sign test (two-sided, ties dropped): p = ${num(s.signTestP, 3)}.`),
  '',
  ...(s.long.finished
    ? [
        '## Long session',
        '',
        `${s.long.finished} of ${s.finished} chose the long session and answered ${allTotal} questions in each test. Their scores over all ${allTotal}:`,
        '',
        '| | Before the drills | After |',
        '|---|---|---|',
        `| Mean threats caught (of ${allTotal - allSafe}) | ${num(s.long.preCaughtMean)} | ${num(s.long.postCaughtMean)} |`,
        `| Mean safe cases wrongly stopped (of ${allSafe}; lower is better) | ${num(s.long.preFalseAlarmMean)} | ${num(s.long.postFalseAlarmMean)} |`,
        `| Mean correct (of ${allTotal}) | ${num(s.long.preMean)} | ${num(s.long.postMean)} |`,
        '',
        `Mean change: ${signed(s.long.meanChange)} correct. Improved: ${s.long.improved}, same: ${s.long.same}, worse: ${s.long.worse}.`,
        '',
      ]
    : []),
  '## Earlier practice',
  '',
  `${s.practised} of ${s.finished} finished participants had answered a drill while signed in before they joined. Playing the sample drill as a guest leaves no record, so it isn't counted here.`,
  ...(s.practised
    ? [
        '',
        `Without them (n = ${s.fresh.n}): threats caught ${num(s.fresh.preCaughtMean)} before and ${num(s.fresh.postCaughtMean)} after; safe cases wrongly stopped ${num(s.fresh.preFalseAlarmMean)} before and ${num(s.fresh.postFalseAlarmMean)} after.`,
      ]
    : []),
  '',
  '## By question',
  '',
  'Each position tests the same skill in both sets, with different files. Participants see the questions in their own shuffled order.',
  '',
  '| Position | Skill | Kind | Right before | Right after |',
  '|---|---|---|---|---|',
  ...(s.long.finished ? [...s.byPosition, ...s.long.byPosition.filter((p) => p.position > CORE_ITEMS)] : s.byPosition).map((p) => `| ${p.position} | ${p.skill} | ${p.safe ? 'safe' : 'threat'} | ${pct(p.pre)} | ${pct(p.post)} |`),
  '',
  '## By group',
  '',
  '| Group | n | Mean before | Mean after |',
  '|---|---|---|---|',
  ...s.byOrder.map((g) => `| Set ${g.value} first | ${g.n} | ${num(g.preMean)} | ${num(g.postMean)} |`),
  ...s.byBackground.map((g) => `| ${g.value} | ${g.n} | ${num(g.preMean)} | ${num(g.postMean)} |`),
  '',
  '## Study drills (first answer only)',
  '',
  '| Drill | Players | Right first time | Checked before acting | Rewound | Saw a hint | Read the debrief |',
  '|---|---|---|---|---|---|---|',
  ...s.drills.map((d) => `| ${d.slug} | ${d.n} | ${d.firstRight} | ${d.checkedFirst} | ${d.rewound} | ${d.sawHint} | ${d.readDebrief} |`),
  '',
  '## Engagement',
  '',
  `Of the ${e.n} who finished:`,
  '',
  '| | People |',
  '|---|---|',
  `| Read at least one drill's explanation to the end | ${e.readDebrief} |`,
  `| Opened at least one article from a drill | ${e.openedArticle} |`,
  `| Went on to another drill within 12 hours | ${e.keptPlaying} |`,
  `| Came back for a drill later that week | ${e.cameBack} |`,
  '',
  `${e.fullWeek} of ${e.n} finished at least 7 days ago; the others may still come back. The explanation is part of the drill and articles open in a new tab, so the first two rows aren't a like-for-like test.`,
  '',
  '| How often | Read security articles now | Would do a 3-minute drill |',
  '|---|---|---|',
  ...HABITS.map((h) => `| ${{ never: 'Never or almost never', monthly: 'About once a month', weekly: 'About once a week', daily: 'Most days' }[h]} | ${e.articles[h]} | ${e.drills[h]} |`),
  '',
  `${e.drillsMoreOften} of the ${e.both} who answered both said they would do drills more often than they read articles now. This is what people say, not what they did.`,
  '',
  '## Feedback',
  '',
  `How useful were the drills (1–5): mean ${num(s.usefulMean)} from ${s.usefulN} answer${s.usefulN === 1 ? '' : 's'}. ${s.feedbackTexts.length} written comment${s.feedbackTexts.length === 1 ? '' : 's'}.`,
  ...(opts.feedback && s.feedbackTexts.length ? ['', ...s.feedbackTexts.map((t) => `- ${t.replace(/\s+/g, ' ')}`)] : []),
  '',
]
const report = lines.join('\n')
console.log(report)
if (opts.out) {
  writeFileSync(opts.out, report)
  console.error(`study-report: written to ${opts.out}`)
}
