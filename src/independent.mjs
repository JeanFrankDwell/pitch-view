import { simulation, compareModels } from './simulation.mjs'
import { leagueMap } from './context.mjs'
import { teamNames } from './team-names.mjs'
import { referenceBoard } from './providers.mjs'

export const displayTeam = (id, name) => teamNames.get(String(id)) || name
const num = (v) => (/^\d{1,2}$/.test(String(v)) ? Number(v) : null)
const cap = (x, min, max) => Math.max(min, Math.min(max, x))
const top = (p) => p.indexOf(Math.max(...p))
const normalize = (p) => p.map((v) => v / p.reduce((s, x) => s + x, 0))
function identity(e, summary) {
  const c = summary?.header?.competitions?.[0]
  if (!c || String(summary.header.id) !== e.id || !Array.isArray(c.competitors)) return null
  const sides = ['home', 'away'].map((side) => c.competitors.find((x) => x.homeAway === side))
  if (!sides.every((x, i) => x && String(x.team?.id ?? x.id) === e.ids[i])) return null
  return { c, sides }
}
function teamProfile(id, record, s, now) {
  const table = s?.standings?.groups
    ?.flatMap((g) => g.standings?.entries || [])
    .find((t) => String(t.id) === id)
  const stat = (k) => table?.stats?.find((x) => x.name === k)?.value
  const played = num(stat('gamesPlayed')),
    points = stat('points')
  const wdl = /^(\d+)-(\d+)-(\d+)$/
    .exec(record || '')
    ?.slice(1)
    .map(Number)
  const games = wdl?.reduce((a, b) => a + b, 0)
  const ppg =
    played > 0 && Number.isFinite(points)
      ? points / played
      : games
        ? (3 * wdl[0] + wdl[1]) / games
        : null
  const recent = []
  for (const g of s?.lastFiveGames?.find((x) => String(x.team?.id) === id)?.events || []) {
    const h = String(g.homeTeamId) === id
    const x = num(g.homeTeamScore),
      y = num(g.awayTeamScore)
    if (
      (!h && String(g.awayTeamId) !== id) ||
      x === null ||
      y === null ||
      !(Date.parse(g.gameDate) < now)
    )
      continue
    recent.push(h ? [x, y] : [y, x])
  }
  const players =
    s?.rosters
      ?.find((x) => String(x.team?.id) === id)
      ?.roster?.filter((x) => x.starter === true && x.athlete?.id && x.athlete.displayName) || []
  const xi =
    players.length === 11 && new Set(players.map((x) => String(x.athlete.id))).size === 11
      ? players.map((x) => x.athlete.displayName)
      : null
  const missing = s?.injuries?.find((x) => String(x.team?.id) === id)?.injuries
  const injuries = Array.isArray(missing)
    ? missing
        .filter((x) => x.athlete?.displayName)
        .map((x) => ({
          name: x.athlete.displayName,
          status:
            x.status?.type?.description ||
            x.status?.name ||
            (typeof x.status === 'string' ? x.status : '记录在列'),
        }))
    : null
  return {
    rank: stat('rank') ?? null,
    ppg,
    played: played ?? games ?? 0,
    recent: recent.slice(0, 5),
    xi,
    injuries,
  }
}
// A single normalized score grid supplies every output, including the 7+ bucket.
export function estimate(teams, odds) {
  const [h, a] = teams
  const market =
    odds?.length === 3 && odds.every((n) => Number.isFinite(n) && n > 1)
      ? normalize(odds.map((n) => 1 / n))
      : null
  const standings = teams.every((t) => Number.isFinite(t.ppg) && t.played >= 3)
  const form = teams.every((t) => t.recent.length >= 2)
  if (!standings && !form && !market) return null
  const delta = standings ? cap(h.ppg - a.ppg, -2, 2) * 0.21 : 0
  const rate = (t, k) =>
    (t.recent.reduce((s, g) => s + g[k], 0) + 6 * 1.32) / (6 + t.recent.length) / 1.32
  const goals = (base, t, o, d) =>
    cap(base * Math.exp(d) * (form ? Math.sqrt(rate(t, 0) * rate(o, 1)) : 1), 0.35, 3.9)
  const means = [goals(1.46, h, a, delta), goals(1.17, a, h, -delta)]
  const pmf = means.map((m) => {
    const p = [Math.exp(-m)]
    for (let j = 1; j <= 15; j++) p.push((p[j - 1] * m) / j)
    return normalize(p)
  })
  const grid = [],
    prior = [0, 0, 0],
    p = [0, 0, 0],
    totals = Array(8).fill(0)
  pmf[0].forEach((u, x) =>
    pmf[1].forEach((v, y) => {
      const i = 1 + Math.sign(y - x)
      prior[i] += u * v
      grid.push({ x, y, i, w: u * v })
    }),
  )
  const weight = market ? (standings || form ? 0.45 : 1) : 0
  for (const g of grid) {
    if (market) g.w *= 1 - weight + (weight * market[g.i]) / prior[g.i]
    p[g.i] += g.w
    totals[Math.min(g.x + g.y, 7)] += g.w
  }
  const scores = grid
    .sort((a, b) => b.w - a.w)
    .slice(0, 3)
    .map((g) => [g.x + ':' + g.y, g.w])
  return {
    p,
    totals,
    scores,
    market,
    weight,
    standings,
    form,
    prior: standings || form ? prior : null,
    means,
  }
}
export function fixture(e, s, now) {
  if (
    !(e.kick > now) ||
    e.ids?.length !== 2 ||
    !e.ids?.every((id) => /^\d+$/.test(id)) ||
    e.ids[0] === e.ids[1] ||
    !/^\d+$/.test(e.id)
  )
    return null
  const checked = identity(e, s)
  if (checked && (checked.c.status?.type?.state !== 'pre' || Date.parse(checked.c.date) !== e.kick))
    return null
  const teams = e.ids.map((id, i) => teamProfile(id, e.records?.[i], checked ? s : null, now))
  return {
    ...e,
    version: '7.2',
    h: displayTeam(e.ids[0], e.h),
    a: displayTeam(e.ids[1], e.a),
    teams,
    estimate: estimate(teams, e.odds),
    at: now,
  }
}
export function verdict(e, summary, now) {
  const hit = identity(e, summary)
  if (!hit || now < e.kick) return null
  const { c, sides } = hit,
    t = c.status?.type
  if (
    ['STATUS_CANCELED', 'STATUS_CANCELLED', 'STATUS_POSTPONED', 'STATUS_ABANDONED'].includes(
      t?.name,
    ) ||
    (Number.isFinite(Date.parse(c.date)) && Date.parse(c.date) !== e.kick)
  )
    return { void: true }
  if (
    t?.completed !== true ||
    t.state !== 'post' ||
    t.name !== 'STATUS_FULL_TIME' ||
    Date.parse(c.date) !== e.kick
  )
    return null
  const [x, y] = sides.map((v) => num(v.score))
  if (x == null || y == null) return null
  const i = 1 + Math.sign(y - x),
    ft = x + ':' + y
  return {
    ft,
    i,
    hit: top(e.estimate.p) === i,
    exact: e.estimate.scores[0][0] === ft,
    total: top(e.estimate.totals) === Math.min(x + y, 7),
  }
}
export function independentStore(db, enabled = () => true) {
  let cached = null
  db.exec(
    'CREATE TABLE IF NOT EXISTS independent_predictions (event TEXT PRIMARY KEY,kick INTEGER NOT NULL,body TEXT NOT NULL,result TEXT,checked INTEGER DEFAULT 0);CREATE INDEX IF NOT EXISTS independent_pending ON independent_predictions(result,kick)',
  )
  const sim = simulation(db, enabled)
  const key = (e) => e.league + '-' + e.id + '-' + e.kick
  function save(e, now) {
    if (
      !e?.estimate ||
      !Number.isFinite(e.at) ||
      !Number.isFinite(e.kick) ||
      e.at > now ||
      now >= e.kick ||
      now - e.at >= 600000
    )
      return false
    cached = null
    return (
      db
        .prepare('INSERT OR IGNORE INTO independent_predictions(event,kick,body) VALUES(?,?,?)')
        .run(key(e), e.kick, JSON.stringify(e)).changes === 1
    )
  }
  function pending(now) {
    return db
      .prepare(
        'SELECT body FROM independent_predictions WHERE result IS NULL AND kick<=? AND checked<? ORDER BY checked,kick LIMIT 24',
      )
      .all(now - 90 * 60000, now - 14 * 60000)
      .map((x) => JSON.parse(x.body))
  }
  function grade(e, summary, now) {
    const result = verdict(e, summary, now)
    if (result) cached = null
    db.prepare(
      'UPDATE independent_predictions SET checked=?,result=? WHERE event=? AND result IS NULL',
    ).run(now, result ? JSON.stringify(result) : null, key(e))
  }
  function report() {
    if (cached) return cached
    const rows = db
      .prepare('SELECT body,result FROM independent_predictions ORDER BY kick DESC')
      .all()
    const counts = { pending: 0, void: 0, n: 0, hit: 0, exact: 0, total: 0, brier: 0 }
    const experiments = []
    const recent = [],
      waiting = []
    for (const row of rows) {
      if (!row.result) {
        counts.pending++
        if (waiting.length < 100) {
          const e = JSON.parse(row.body)
          waiting.push({
            start: e.start,
            at: e.at,
            h: e.h,
            a: e.a,
            p: e.estimate.p,
            score: e.estimate.scores[0][0],
            goals: top(e.estimate.totals),
          })
        }
        continue
      }
      const r = JSON.parse(row.result)
      if (r.void) {
        counts.void++
        continue
      }
      const e = JSON.parse(row.body)
      experiments.push({ estimate: e.estimate, i: r.i })
      counts.n++
      for (const k of ['hit', 'exact', 'total']) counts[k] += Number(r[k])
      counts.brier += e.estimate.p.reduce((s, v, i) => s + (v - Number(i === r.i)) ** 2, 0)
      if (recent.length < 100)
        recent.push({
          start: e.start,
          at: e.at,
          h: e.h,
          a: e.a,
          league: e.league,
          p: e.estimate.p,
          score: e.estimate.scores[0][0],
          goals: top(e.estimate.totals),
          ...r,
        })
    }
    if (counts.n) counts.brier /= counts.n
    return (cached = {
      ...counts,
      recent,
      waiting,
      simulation: sim.report(),
      comparison: compareModels(experiments),
    })
  }
  function first(e) {
    const stored = db.prepare('SELECT body FROM independent_predictions WHERE event=?').get(key(e))
    if (!stored) return null
    const { at, estimate: z } = JSON.parse(stored.body)
    return { at, p: z.p, score: z.scores[0][0], goals: top(z.totals) }
  }
  function select(board, now) {
    sim.select(board, now)
    cached = null
  }
  return { save, pending, grade, report, first, select }
}

export function independentService(store, request = globalThis.fetch, clock = Date.now) {
  let board = null,
    busy = false,
    error = false,
    unavailable = 0
  const cache = new Map()
  async function detail(e) {
    const key = e.id + ':' + e.kick
    const prior = cache.get(key)
    if (
      prior &&
      prior.until > clock() &&
      e.kick > clock() &&
      (e.kick - clock() >= 90 * 60000 || clock() - prior.at < 240000)
    )
      return prior.data
    try {
      const r = await request(
        'https://site.api.espn.com/apis/site/v2/sports/soccer/' +
          leagueMap[e.league] +
          '/summary?event=' +
          e.id,
        { signal: AbortSignal.timeout(8500) },
      )
      if (!r.ok) throw Error()
      const data = await r.json()
      if (!identity(e, data)) throw Error()
      if (e.kick > clock())
        cache.set(key, {
          data,
          at: clock(),
          until: clock() + (e.kick - clock() < 90 * 60000 ? 240000 : 1800000),
        })
      return data
    } catch {
      unavailable++
      return null
    }
  }
  async function update() {
    if (busy) return
    busy = true
    error = false
    unavailable = 0
    try {
      for (const [k, v] of cache) if (v.until <= clock()) cache.delete(k)
      const raw = await referenceBoard(clock(), request)
      const events = []
      const queue = [
        ...raw.events.map((e) => ({ e })),
        ...store.pending(clock()).map((e) => ({ e, prior: true })),
      ]
      async function worker() {
        while (queue.length) {
          const { e, prior } = queue.shift()
          if (!/^\d+$/.test(e.id) || !leagueMap[e.league]) continue
          const data = await detail(e)
          if (prior) {
            store.grade(e, data, clock())
            continue
          }
          if (clock() - raw.at >= 600000) continue
          let prediction
          try {
            prediction = fixture(e, data, clock())
          } catch {
            unavailable++
            prediction = fixture(e, null, clock())
          }
          if (!prediction) continue
          store.save(prediction, clock())
          prediction.first = store.first(e)
          events.push(prediction)
        }
      }
      await Promise.all(Array.from({ length: 4 }, worker))
      board = { ...raw, events: events.sort((a, b) => a.kick - b.kick) }
      store.select(board, clock())
      error = !raw.success
    } catch {
      error = true
    } finally {
      busy = false
    }
  }
  function status() {
    const stale = !board || clock() - board.at >= 600000 || error
    return {
      busy,
      error,
      unavailable,
      stale,
      board: board && {
        ...board,
        events: stale ? [] : board.events.filter((e) => e.kick > clock()),
      },
    }
  }
  return { update, status, report: store.report }
}
