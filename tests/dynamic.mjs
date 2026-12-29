import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { independentStore } from '../src/independent.mjs'
import { timeCN } from '../src/engine.mjs'
import app from '../dist/server/index.js'
const kick = Date.parse('2027-02-01T02:30:00+08:00'),
  at = (m) => kick - m * 60000
const db = new DatabaseSync(':memory:')
let store = independentStore(db)
function game(id, mins, p = [0.62, 0.2, 0.18]) {
  return {
    id: String(id),
    version: '7.3',
    ids: ['11', '22'],
    league: '测试联赛',
    start: timeCN(kick).slice(0, 16),
    kick,
    at: at(mins),
    h: '甲',
    a: '乙',
    teams: [{ xi: ['11'], injuries: [] }, {}],
    odds: [1.75, 3, 4],
    estimate: {
      form: true,
      standings: true,
      p,
      prior: [0.6, 0.2, 0.2],
      market: [0.5, 0.3, 0.2],
      scores: [['1:0', 0.2]],
      totals: [0.1, 0.4, 0.3, 0.2],
      means: [1.4, 1.2],
    },
  }
}
function cycle(mins, ...events) {
  const now = at(mins)
  for (const e of events) store.save(e, now)
  store.select({ at: now, success: 1, events }, now)
  return store.report().simulation
}
const old = game(1, 190, [0.21, 0.29, 0.5])
old.version = '7.1'
old.teams[0].xi = null
old.odds = null
delete old.estimate.prior
old.estimate.market = null
store.save(old, old.at)
const weak = game(1, 125, [0.4, 0.3, 0.3]),
  bad = game(2, 125)
bad.odds = null
const empty = cycle(125, weak, bad)
assert.equal(empty.tickets.length, 0)
assert(empty.pool.rows[0].reasons[0].includes('45%'))
assert(empty.pool.rows[1].reasons.includes('三项赔率不全'))
assert(empty.pool.rows[0].notes.includes('主队首发已取得'))
const fresh = game(1, 120)
const picked = cycle(120, fresh)
assert.equal(picked.tickets.length, 1)
const t = picked.tickets[0]
assert.equal(t.first, old.at)
assert.equal(t.at, fresh.at)
assert.equal(t.odd, 1.75)
assert.equal(t.i, 0)
assert.equal(t.day, '2027-02-01')
assert.deepEqual(store.first(old).p, old.estimate.p)
store = independentStore(db)
cycle(119, game(1, 119, [0.25, 0.3, 0.45]))
assert.equal(
  JSON.parse(
    db
      .prepare('SELECT body FROM independent_points WHERE minutes=120 AND event LIKE ?')
      .get('%-1-%').body,
  ).at,
  at(120),
)
for (const m of [60, 30, 15]) {
  const later = game(1, m, [0.3, 0.2, 0.5])
  later.odds = [3, 2, 2]
  cycle(m, later, ...(m === 30 ? [] : [game(2, m)]))
}
assert.deepEqual(store.report().simulation.tickets, [t])
function grade(e) {
  store.grade(
    e,
    {
      header: {
        id: e.id,
        competitions: [
          {
            date: new Date(kick).toISOString(),
            status: { type: { state: 'post', completed: true, name: 'STATUS_FULL_TIME' } },
            competitors: e.ids.map((id, i) => ({
              team: { id },
              homeAway: i ? 'away' : 'home',
              score: String(1 - i),
            })),
          },
        ],
      },
    },
    kick + 7200000,
  )
}
grade(old)
grade(bad)
const r = store.report(),
  s = r.simulation
assert.equal(r.hit, 1)
assert.equal(s.tickets[0].net, 1.5)
assert.equal(s.performance.days[0].n, 2)
assert.equal(s.performance.leagues[0].paired, 2)
assert.deepEqual(
  s.performance.paired.map((x) => [x.n, x.hits]),
  [
    [1, 1],
    [1, 0],
    [1, 0],
    [1, 0],
  ],
)
const html = await (await app.fetch(new Request('http://localhost/'))).text()
const js = html.split('<script>')[1].split('</script>')[0].split("$('refresh').onclick")[0]
const render = Function(
  'document',
  'summary',
  js + ';return dynamicHome(summary)+poolView(summary)',
)
const ui = {}
const v = render({ getElementById: (id) => (ui[id] ??= { children: [] }) }, r)
assert(
  v.includes('联赛表现') &&
    v.includes('测试联赛') &&
    v.includes('120 分钟') &&
    v.includes('已锁定'),
)
db.close()
console.log(
  '7.3 dynamic refresh, prior-day upgrade, first vs locked vs last, checkpoint isolation and UI passed',
)
