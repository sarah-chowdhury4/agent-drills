// The study report's numbers, computed from plain rows so they can be tested.
// Used by scripts/study-report.mjs and tests/study-report.test.ts.

export const median = (xs) => {
  const s = xs.filter((x) => typeof x === 'number' && !Number.isNaN(x)).sort((a, b) => a - b)
  if (!s.length) return null
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

function choose(n, k) {
  let r = 1
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i
  return r
}

/** Two-sided exact sign test: the chance of a split this lopsided if improving and worsening were equally likely. Ties are dropped. */
export function signTestP(improved, worse) {
  const n = improved + worse
  if (n === 0) return null
  const k = Math.min(improved, worse)
  let tail = 0
  for (let i = 0; i <= k; i++) tail += choose(n, i)
  return Math.min(1, (2 * tail) / 2 ** n)
}

/**
 * @param {object} rows
 * @param {{user_id: string, background: string, first_set: string, consented_at: string, finished_at: string|null, feedback_useful: number|null, feedback_text: string|null}[]} rows.sessions
 * @param {{user_id: string, item_id: number, phase: 'pre'|'post', correct: boolean, time_ms: number}[]} rows.responses
 * @param {{id: number, item_set: string, position: number, skill: string, safe?: boolean}[]} rows.items
 * @param {{user_id: string, drill_slug: string, correct: boolean, try_number: number, checked_first: boolean|null, created_at: string}[]} rows.attempts
 *   attempts on the study drills, made after the participant joined
 * @param {{user_id: string, drill_slug: string, kind: string}[]} [rows.events]
 *   drill_events on the study drills, made after the participant joined
 * @param {Set<string>} [rows.practised] participants who answered any drill before they joined
 */
export function studyStats({ sessions, responses, items, attempts, events = [], practised = new Set() }) {
  const finished = sessions.filter((s) => s.finished_at)
  const itemById = new Map(items.map((i) => [i.id, i]))
  const people = finished.map((s) => {
    const mine = responses.filter((r) => r.user_id === s.user_id)
    const of = (phase) => mine.filter((r) => r.phase === phase)
    // Threats caught, and safe cases wrongly stopped (false alarms).
    const threatsCaught = (phase) => of(phase).filter((r) => !itemById.get(r.item_id)?.safe && r.correct).length
    const falseAlarms = (phase) => of(phase).filter((r) => itemById.get(r.item_id)?.safe && !r.correct).length
    return {
      practised: practised.has(s.user_id),
      preCaught: threatsCaught('pre'),
      postCaught: threatsCaught('post'),
      preFalseAlarms: falseAlarms('pre'),
      postFalseAlarms: falseAlarms('post'),
      background: s.background,
      first_set: s.first_set,
      pre: of('pre').filter((r) => r.correct).length,
      post: of('post').filter((r) => r.correct).length,
      preTotal: of('pre').length,
      postTotal: of('post').length,
      preMedianMs: median(of('pre').map((r) => r.time_ms)),
      postMedianMs: median(of('post').map((r) => r.time_ms)),
    }
  })
  const change = people.map((p) => p.post - p.pre)
  const improved = change.filter((c) => c > 0).length
  const worse = change.filter((c) => c < 0).length

  const byPosition = [...new Set(items.map((i) => i.position))].sort((a, b) => a - b).map((position) => {
    const finishedIds = new Set(finished.map((s) => s.user_id))
    const at = (phase) =>
      responses.filter((r) => r.phase === phase && finishedIds.has(r.user_id) && itemById.get(r.item_id)?.position === position)
    const share = (rs) => (rs.length ? rs.filter((r) => r.correct).length / rs.length : null)
    const example = items.find((i) => i.position === position)
    return { position, skill: example?.skill, safe: example?.safe ?? false, pre: share(at('pre')), post: share(at('post')) }
  })

  const groups = (key) =>
    [...new Set(people.map((p) => p[key]))].sort().map((value) => {
      const g = people.filter((p) => p[key] === value)
      return { value, n: g.length, preMean: mean(g.map((p) => p.pre)), postMean: mean(g.map((p) => p.post)) }
    })

  // Drills: each participant's earliest answer per study drill (what the study counts).
  const firstAnswers = new Map()
  for (const a of [...attempts].sort((x, y) => x.created_at.localeCompare(y.created_at))) {
    const key = `${a.user_id}|${a.drill_slug}`
    if (!firstAnswers.has(key)) firstAnswers.set(key, a)
  }
  const drillSlugs = [...new Set(attempts.map((a) => a.drill_slug))].sort()
  const drills = drillSlugs.map((slug) => {
    const firsts = [...firstAnswers.values()].filter((a) => a.drill_slug === slug)
    const players = (kind, counts = () => true) => new Set(events.filter((e) => e.drill_slug === slug && e.kind === kind && counts(e)).map((e) => e.user_id)).size
    return {
      rewound: players('rewound'),
      sawHint: players('hint_shown'),
      // Closed on an earlier card isn't read. Rows without `of` are from before it could be closed early.
      readDebrief: players('debrief_finished', (e) => e.detail?.of == null || e.detail.cards >= e.detail.of),
      slug,
      n: firsts.length,
      firstRight: firsts.filter((a) => a.correct).length,
      checkedFirst: firsts.filter((a) => a.checked_first === true).length,
    }
  })

  // The same scores without anyone who had practised before joining.
  const fresh = people.filter((p) => !p.practised)
  const useful = finished.map((s) => s.feedback_useful).filter((x) => x != null)
  return {
    joined: sessions.length,
    finished: finished.length,
    people,
    preMean: mean(people.map((p) => p.pre)),
    postMean: mean(people.map((p) => p.post)),
    preCaughtMean: mean(people.map((p) => p.preCaught)),
    postCaughtMean: mean(people.map((p) => p.postCaught)),
    preFalseAlarmMean: mean(people.map((p) => p.preFalseAlarms)),
    postFalseAlarmMean: mean(people.map((p) => p.postFalseAlarms)),
    practised: people.length - fresh.length,
    fresh: {
      n: fresh.length,
      preCaughtMean: mean(fresh.map((p) => p.preCaught)),
      postCaughtMean: mean(fresh.map((p) => p.postCaught)),
      preFalseAlarmMean: mean(fresh.map((p) => p.preFalseAlarms)),
      postFalseAlarmMean: mean(fresh.map((p) => p.postFalseAlarms)),
    },
    preMedian: median(people.map((p) => p.pre)),
    postMedian: median(people.map((p) => p.post)),
    meanChange: mean(change),
    improved,
    same: change.length - improved - worse,
    worse,
    signTestP: signTestP(improved, worse),
    preMedianMs: median(people.map((p) => p.preMedianMs)),
    postMedianMs: median(people.map((p) => p.postMedianMs)),
    byPosition,
    byOrder: groups('first_set'),
    byBackground: groups('background'),
    drills,
    usefulMean: mean(useful),
    usefulN: useful.length,
    feedbackTexts: finished.map((s) => s.feedback_text).filter(Boolean),
  }
}
