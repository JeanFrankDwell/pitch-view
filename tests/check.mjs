import app from '../dist/server/index.js'
import assert from 'node:assert/strict'
const r = await app.fetch(new Request('http://localhost/'))
assert.equal(r.status, 200)
const html = await r.text()
const js = html.split('<script>')[1].split('</script>')[0]
const { seed, model, prefs, percent } = Function(
  js.split('function marketView')[0] + ';return {seed,model,prefs,percent}',
)()
for (let m of seed.rows) {
  let u = model(m)
  if (!u.p) continue
  assert.equal(
    percent(u.p).reduce((a, b) => a + b),
    100,
  )
  prefs[m.id] = { adj: 1 }
  assert(model(m).p[0] > u.p[0])
}
console.log(
  seed.rows.length,
  'fixtures',
  seed.rows.filter((m) => model(m).p).length,
  'predictions',
  seed.rows.filter((m) => model(m).sc.length).length,
  'scores',
)
global.fetch = async () => Response.json({ success: true, value: { matchInfoList: [] } })
assert.equal(
  (await (await app.fetch(new Request('http://localhost/api/matches'))).json()).rows.length,
  0,
)
import { predict, choose, settle, codes } from '../src/engine.mjs'
new Function(js)
for (let m of seed.rows)
  for (let arr of predict(m).markets)
    if (arr.length) assert(Math.abs(arr.reduce((s, x) => s + x.p, 0) - 1) < 1e-8)
let at = Date.parse(seed.rows[0].date + 'T12:00:00+08:00'),
  feed = { at, rows: seed.rows.map((m) => ({ ...m, pass: codes })) }
let sample = choose(feed, at)
assert(sample && sample.legs[0].id !== sample.legs[1].id)
assert(!choose(feed, at + 700000))
assert(!choose({ at, rows: feed.rows.slice(0, 1) }, at))
function result(id, score = '1:1') {
  return { matchId: id, poolStatus: 'Payout', sectionsNo999: score, sectionsNo1: '0:1' }
}
for (let [i, k] of ['d', 'a', 's01s01', 's2', 'ad'].entries()) {
  let t = {
    stake: 2,
    legs: [
      { id: 1, i, k, odd: 1.5, line: '-1', keys: ['s01s01'] },
      { id: 2, i: 0, k: 'd', odd: 2, keys: [] },
    ],
  }
  settle(t, [result(1)], at)
  assert.equal(t.net, undefined)
  assert(t.legs[0].result.hit)
  for (let [score, net] of [
    ['1:1', 4],
    ['取消', 1],
    ['2:0', -2],
  ]) {
    let c = structuredClone(t)
    settle(c, [result(2, score)], at)
    assert.equal(c.net, net)
    settle(c, [result(2, '2:0')], at + 10000)
    assert.equal(c.net, net)
    assert.equal(c.closed, at)
  }
}
console.log('All market, settlement and duplicate checks passed')
import { lineup, injuries, analyze } from '../src/squad.mjs'
const players = Array.from({ length: 11 }, (_, i) => ({
  personId: i + 1,
  personName: 'P' + i,
  starterFlag: 1,
}))
const entry = {
  value: {
    gmMatchId: 22,
    homeTeamId: 1,
    awayTeamId: 1,
    homeTeamShortName: 'A',
    awayTeamShortName: 'B',
    homePlayerStats: players,
    awayPlayerStats: players,
  },
}
const xi = lineup(entry, 22, 'home', 1, 'A')
assert.equal(xi.list.length, 11)
assert.equal(lineup(entry, 23, 'home', 1, 'A'), null)
assert.equal(lineup(entry, 22, 'away', 2, 'C'), null)
const entry2 = {
  value: {
    home: {
      sportteryTeamId: 1,
      injuriesAndSuspensionsList: [{ ...players[0], injuryFlag: 1, startedMatchCnt: 9 }],
    },
  },
}
let info = injuries(entry2, 'home', 1)
assert.equal(injuries(entry2, 'home', 2), null)
assert(analyze(info, null, null).loss > 0)
assert.equal(analyze(info, xi, null).loss, 0)
players.pop()
assert.equal(lineup(entry, 22, 'home', 1, 'A'), null)
console.log('Squad checks passed')
import { archive } from '../src/archive.mjs'
const db = archive(':memory:')
db.recalc(seed.rows[0].date)
let rows = structuredClone(feed.rows).map((m) => ({ ...m, single: ['HAD'] }))
db.capture({ at, rows }, at)
let firstRecords = db.books()
assert.equal(firstRecords.length, 9)
assert(firstRecords.every((b) => b[sample.day]))
assert.equal(firstRecords[1][sample.day].legs.length, 1)
assert.notEqual(...firstRecords[8][sample.day].legs.map((l) => l.i))
db.capture({ at, rows }, at + 10000)
assert.deepEqual(db.books(), firstRecords)
db.add(rows.map((m) => ({ ...result(m.id), matchDate: m.start.slice(0, 10) })))
db.grade(sample.day)
assert.deepEqual(db.books(), firstRecords)
const later = structuredClone(rows)
const single = firstRecords[1][sample.day].legs[0]
let target = later.find((m) => m.id === single.id)
target.od[single.k] = 12.5
let handicap = firstRecords[3][sample.day].legs[0]
later.find((m) => m.id === handicap.id).line.goalLine = Number(handicap.line) + 2
db.capture({ at: at + 60000, rows: later }, at + 60000)
let traced = db.books()
let follow = traced[1][sample.day].legs[0]
assert.equal(follow.latest.odd, 12.5)
assert.equal(follow.odd, single.odd)
assert.equal(traced[3][sample.day].legs[0].latest.status, '让球数已变')
db.capture({ at: at + 30000, rows }, at + 30000)
assert.deepEqual(db.books(), traced)
db.grade('2099-12-31')
assert(db.books().every((b) => b[sample.day].net != null))
let reviewed = db.dashboard()
assert.equal(reviewed.reviews.length, rows.length)
const before = db.books()[1][sample.day]
const corrected = single.k === 'd' ? '1:0' : single.k === 'h' ? '2:0' : '0:1'
db.add([result(single.id, corrected)])
db.grade('2099-12-31')
const updated = db.books()[1][sample.day]
assert.equal(updated.changes[0].net, before.net)
assert.notEqual(updated.net, before.net)
assert.equal(updated.paid, single.k === 'd' ? 0 : Math.round(single.odd * 200) / 100)
db.grade('2099-12-31')
assert.deepEqual(db.books()[1][sample.day], updated)
console.log('Original SP, changed handicap, corrections and repeat checks passed')
db.finish(sample.day, 'test')
db.close()
console.log('All 9 strategies, first observation and next day settlement passed')
import { venueMatch, newsItems } from '../src/context.mjs'
let home = { start: '2026-12-31 03:30', h: '曼联', a: '桑德兰', ac: 'SUN' }
let ev = {
  date: '2026-12-30T19:30Z',
  competitions: [
    {
      venue: { city: 'Manchester' },
      competitors: ['MAN', 'SUN'].map((abbreviation, i) => ({
        homeAway: i ? 'away' : 'home',
        team: { abbreviation },
      })),
    },
  ],
}
assert(venueMatch(home, [ev]))
assert.equal(venueMatch({ ...home, ac: 'OTHER' }, [ev]), null)
assert.equal(venueMatch(home, [ev, ev]), null)
assert.equal(
  newsItems(home, {
    relatedNews: [
      { title: '其他球队赛前信息', releaseDate: '2026-12-29 13:00', contPath: '/jczx/1.html' },
    ],
  }).length,
  0,
)
import { evaluate } from '../src/rating.mjs'
import { externalMarkets } from '../src/context.mjs'
import fs from 'node:fs'
let history = JSON.parse(fs.readFileSync('fixtures/seasons.json'))
let eval1 = evaluate(history, '2026-12-30').report
assert(eval1.tests.length >= 500)
for (const row of eval1.tests) {
  assert.equal(row.probs.length, 6)
  for (const p of row.probs) {
    assert(p.every((x) => x > 0 && x < 1))
    assert(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-8)
  }
}
const modified = history.map((r) =>
  r.matchDate === eval1.cut ? { ...r, sectionsNo999: '9:0' } : r,
)
let eval2 = evaluate(modified, '2026-12-30').report
assert.deepEqual(eval1.mix, eval2.mix)
assert.deepEqual(
  eval1.tests.filter((x) => x.d === eval1.cut).map((x) => x.probs),
  eval2.tests.filter((x) => x.d === eval1.cut).map((x) => x.probs),
)
const market = externalMarkets({
  odds: [
    {
      moneyline: {
        home: { close: { odds: '-150' } },
        draw: { close: { odds: '+350' } },
        away: { close: { odds: '+250' } },
      },
    },
  ],
})
assert(Math.abs(market.current.values[0] - 5 / 3) < 1e-8)
assert.equal(market.open.p, null)
console.log('6 distributions, same-day isolation and external prices passed')
import { temperature } from '../src/rating.mjs'
assert.equal(eval1.temp, eval2.temp)
for (const row of eval1.tests) {
  assert.equal(
    row.calibrated.indexOf(Math.max(...row.calibrated)),
    row.probs[5].indexOf(Math.max(...row.probs[5])),
  )
  assert(Math.abs(row.calibrated.reduce((s, p) => s + p, 0) - 1) < 1e-9)
}
assert.deepEqual(temperature([0.5, 0.25, 0.25], 1), [0.5, 0.25, 0.25])
const profiles = evaluate(history, '2026-12-30').profiles
assert.equal(
  profiles.reduce((s, t) => s + t.total[0], 0),
  eval1.played * 2,
)
for (const t of profiles) {
  assert(t.games.length <= 10)
  assert.equal(t.elo, t.games[0].elo)
  t.total.forEach((x, i) => assert.equal(x, t.home[i] + t.away[i]))
}
assert.equal(analyze(info, xi, null).info.list[0].marginal, 0)
assert.equal(analyze(null, null, null).loss, 0)
const capped = analyze(
  { list: Array.from({ length: 6 }, (_, id) => ({ id, starts: 12 })) },
  null,
  null,
)
assert.equal(capped.loss, 0.065)
assert(capped.info.list.every((p) => p.marginal === 0))
console.log('Team records, calibration train split and squad cap passed')
import { timingReport } from '../src/timing.mjs'
import { DatabaseSync } from 'node:sqlite'
const sim = new DatabaseSync(':memory:')
sim.exec(
  'CREATE TABLE forecasts(id INTEGER,at INTEGER,body TEXT,PRIMARY KEY(id,at));CREATE TABLE results(id INTEGER PRIMARY KEY,body TEXT)',
)
const kick = Date.parse('2026-12-31T00:30:00+08:00')
const eleven = Array.from({ length: 11 }, (_, i) => i + 1)
function snap(id, min, extra = {}) {
  const at = kick - min * 60000
  sim
    .prepare('INSERT INTO forecasts VALUES(?,?,?)')
    .run(
      id,
      at,
      JSON.stringify({
        start: '2026-12-31 00:30',
        h: '主',
        a: '客',
        od: [2, 3, 4],
        feedAt: at,
        p: [0.5, 0.3, 0.2],
        base: [0.5, 0.3, 0.2],
        ...extra,
      }),
    )
}
for (const id of [1, 2, 3, 4, 5]) {
  snap(id, 130)
  sim
    .prepare('INSERT INTO results VALUES(?,?)')
    .run(id, JSON.stringify(result(id, id === 5 ? '取消' : '2:0')))
}
snap(1, 121)
snap(1, 119, { p: [0.2, 0.1, 0.7] })
snap(1, 60, { xi: [eleven, null] })
snap(1, 30, { xi: [eleven.slice().reverse(), eleven] })
snap(1, 15, { xi: [[12, ...eleven.slice(1)], eleven], p: [0.2, 0.1, 0.7], base: [0.3, 0.2, 0.5] })
snap(2, 60, { feedAt: kick - 71 * 60000 })
snap(2, 29)
snap(3, 120)
snap(3, 59, { start: '2026-12-31 00:35' })
snap(4, 15, { p: [0, 0, 0] })
const early = timingReport(sim, kick - 60 * 60000).games[0]
assert(!early.ft && early.points[2].pending)
const finalTiming = timingReport(sim, kick + 7200000)
const [one, two, three, four, five] = finalTiming.games.sort((a, b) => a.id - b.id)
assert.equal(one.points[0].at, kick - 121 * 60000)
assert.deepEqual(one.points[1].notes, ['主队首发已获取'])
assert.deepEqual(one.points[2].notes, ['客队首发已获取'])
assert(one.points[3].notes.includes('主队首发换 1 人') && one.points[3].notes.includes('倾向翻转'))
assert(
  one.i === 0 &&
    two.points[0] &&
    !two.points[1] &&
    !two.points[2] &&
    !three.points[0] &&
    !four.points[3] &&
    five.void &&
    !five.ft,
)
sim.close()
console.log('Four cutoffs, late arrivals, stale feeds, postponed fixtures and XI changes passed')

import { assess, limits } from '../src/risk.mjs'
const limited = archive(':memory:')
const policyRows = structuredClone(feed.rows).map((m) => ({ ...m, single: ['HAD'] }))
limited.capture({ at, rows: policyRows }, at, { daily: 0, perMatch: 1 })
assert.equal(limited.screening(sample.day).used, 0)
assert(limited.books().every((b) => !b[sample.day]))
limited.capture({ at, rows: policyRows }, at + 1, { daily: 4, perMatch: 1 })
const cap = limited.screening(sample.day)
assert.equal(cap.used, 4)
assert(cap.matches.every((m) => m.uses <= 1))
assert(cap.decisions[2].reason.includes('额度'))
const saved = limited.books()
limited.capture({ at, rows: policyRows }, at + 2, { daily: 2, perMatch: 1 })
assert.deepEqual(limited.books(), saved)
assert.equal(limited.screening(sample.day).used, 4)
limited.capture({ at, rows: policyRows }, at + 1, { daily: 18, perMatch: 9 })
assert.deepEqual(limited.books(), saved)
limited.close()
const lineupRows = policyRows
  .slice(0, 2)
  .map((m) => ({
    ...m,
    start: new Date(at + 8 * 3600000 + 25 * 60000).toISOString().slice(0, 16).replace('T', ' '),
  }))
const runCheck = (items) => assess({ at, rows: items }, at, [])
assert(!runCheck(lineupRows).added.length)
const shocks = policyRows.slice(0, 2).map((m) => ({
  ...m,
  trail: [
    { at: at - 10000, base: [0.35, 0.35, 0.3] },
    { at, base: [0.47, 0.23, 0.3] },
  ],
}))
assert(runCheck(shocks).report.matches.every((x) => x.reasons.includes('半小时内指数异动')))
const split = policyRows
  .slice(0, 2)
  .map((m) => ({
    ...m,
    rating: { lab: { probs: [[0.65, 0.2, 0.15], ...Array(4).fill([0.3, 0.3, 0.4])] } },
  }))
assert(!runCheck(split).added.length)
const quota = runCheck(policyRows)
assert(quota.report.matches.every((m) => m.uses <= 3))
assert(quota.added.every((t) => t.chance >= t.policy.floor))
const flat = policyRows
  .slice(0, 2)
  .map((m) => ({
    ...m,
    od: { h: 3, d: 3, a: 3 },
    pass: ['HAD'],
    line: {},
    scores: {},
    goals: {},
    half: {},
    r: '',
    s: '',
    form: [[], []],
    rating: null,
  }))
assert(runCheck(flat).report.decisions[0].reason.includes('门槛'))
assert(!runCheck(flat).added.length)
console.log(
  'Daily cap, pause, repeated fixtures, late XI, odds swings, disagreement and probability floors passed',
)
import { monitor, usable, drift } from '../src/monitor.mjs'
assert(usable(feed, at))
for (const altered of [{ fallback: true }, { at: at + 1 }, { at: at - 600000 }, { at: null }]) {
  const invalid = { ...feed, ...altered }
  assert(!usable(invalid, at))
  const blocked = archive(':memory:')
  blocked.capture(invalid, at)
  assert.equal(blocked.dashboard().snapshots, 0)
  assert(!blocked.screening(sample.day))
  blocked.close()
}
const state = monitor(
  {
    at,
    rows: lineupRows.map((m) => ({
      ...m,
      squad: { sides: [{}, {}], injError: true },
      od: { ...m.od, updateDate: sample.day, updateTime: '01:00:00' },
    })),
  },
  at,
  at - 3600000,
  5,
)
assert(
  state.good &&
    state.late &&
    state.rows.every((x) => x.injError && x.close && x.flags.includes('报价 ≥6 小时未变')),
)
assert(!monitor(feed, at, 0, 5, { schedule: true }).good)
const stream = Array.from({ length: 60 }, (_, i) => ({
  start: new Date(at + i * 86400000).toISOString(),
  at,
  i: 0,
  p: i >= 57 ? [0.2, 0.3, 0.5] : [0.7, 0.2, 0.1],
  base: [0.6, 0.2, 0.2],
}))
assert(!drift(stream.slice(1)).alerts.length)
assert.equal(drift(stream).alerts.length, 2)
assert.equal(drift(stream).recent.model.hits, 27)
assert.equal(drift(stream.map((x) => ({ ...x, p: x.base }))).alerts.length, 0)
assert.equal(drift([...stream, { ...stream[0], p: null }]).n, 60)
const request = new Request('http://localhost/api/matches')
const realClock = Date.now
try {
  Date.now = () => realClock() + 90000
  global.fetch = async () => {
    throw Error('offline')
  }
  const cached = await app.fetch(request)
  assert.equal(cached.status, 503)
  assert.equal((await cached.json()).fallback, true)
  global.fetch = async () => Response.json({ success: true, value: { matchInfoList: [] } })
  assert.equal((await app.fetch(request)).status, 200)
} finally {
  Date.now = realClock
}
console.log(
  'Source failure, recovery, stale feed, lineup coverage and matched 30-game windows passed',
)
const perms = Function(
  fs.readFileSync('src/handler.mjs', 'utf8').split('let cache')[0] + ';return permissions',
)()
const pool = {
  poolCode: 'HAD',
  poolStatus: 'Selling',
  allUp: 0,
  single: 0,
  bettingAllup: 1,
  bettingSingle: 1,
}
const closed = perms([pool]),
  opened = perms([{ ...pool, allUp: '1', single: 1 }])
assert.deepEqual(closed.pass, [])
assert.deepEqual(closed.single, [])
assert.deepEqual(opened.pass, ['HAD'])
assert.deepEqual(opened.single, ['HAD'])
assert.deepEqual(perms([{ ...pool, allUp: 1, poolStatus: 'Stop' }]).pass, [])
assert.deepEqual(perms([{ ...pool, allUp: true }]).pass, [])
assert.deepEqual(perms([pool, { ...pool, allUp: 1 }]).pass, [])
assert.equal(perms([{ ...pool, allUp: null }]).sales.HAD.pass, null)
const replay = archive(':memory:')
function simulate(perm, delta) {
  const rows = structuredClone(feed.rows).map((m) => ({ ...m, ...perm }))
  replay.capture({ at: at + delta, rows }, at + delta)
}
simulate(closed, 0)
simulate(closed, 1000)
assert.equal(replay.screening(sample.day).used, 0)
assert.equal(replay.events().filter((x) => x.day === sample.day).length, 1)
simulate(opened, 2000)
assert(replay.screening(sample.day).used > 0)
assert.equal(replay.events().filter((x) => x.day === sample.day).length, 2)
const locked = replay.books().map((b) => b[sample.day]?.at)
simulate(closed, 3000)
assert.deepEqual(
  replay.books().map((b) => b[sample.day]?.at),
  locked,
)
replay.close()
console.log('Sales flags, conflicts, reopening and existing records passed')
