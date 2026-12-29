import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { independentStore } from '../src/independent.mjs'
import { timeCN } from '../src/engine.mjs'
import app from '../dist/server/index.js'

const db = new DatabaseSync(':memory:')
const now = Date.parse('2027-01-31T23:30:00+08:00'),
  day = 86400000
let enabled = true
let store = independentStore(db, () => enabled)
function match(id, at = now, p = 0.58) {
  const kick = at + 3600000
  return {
    id: String(id),
    ids: ['10', '11'],
    h: '主队',
    a: '客队',
    league: '英超',
    at,
    kick,
    start: timeCN(kick).slice(0, 16),
    version: '7.3',
    odds: [1.86, 3, 4],
    estimate: {
      p: [p, 0.2, 0.8 - p],
      form: true,
      standings: true,
      means: [1.7, 1.2],
      market: [0.47, 0.29, 0.24],
      prior: [0.32, 0.31, 0.37],
      scores: [['1:0', 0.15]],
      totals: [0.1, 0.2, 0.4, 0.3],
    },
  }
}
function finish(e, score, canceled = false) {
  store.grade(
    e,
    {
      header: {
        id: e.id,
        competitions: [
          {
            date: new Date(e.kick).toISOString(),
            competitors: ['home', 'away'].map((homeAway, i) => ({
              homeAway,
              score: score[i],
              team: { id: e.ids[i] },
            })),
            status: {
              type: {
                state: 'post',
                completed: true,
                name: canceled ? 'STATUS_CANCELED' : 'STATUS_FULL_TIME',
              },
            },
          },
        ],
      },
    },
    e.kick + 2 * 3600000,
  )
}
function run(events, at = now) {
  for (const e of events) store.save(e, at)
  store.select({ events, at, success: 1 }, at)
  return store.report().simulation.tickets
}
const legacy = match(1)
delete legacy.version
delete legacy.estimate.prior
assert.equal(run([legacy]).length, 0)
assert.equal(run([{...match(1),version:'7.2'}]).length, 0)
const missing = match(2)
missing.odds = null
const stale = match(3, now - 600000),
  late = match(4)
late.kick = now + 900000
const flat = match(5, now, 0.4)
assert.equal(run([missing, stale, late, flat]).length, 0)
const a = match(6),
  b = match(7, now, 0.66)
enabled = false
assert.equal(run([a, b]).length, 0)
enabled = true
const first = run([a, b])[0]
assert.equal(first.count, 2)
assert.equal(first.p[0], 0.66)
assert.equal(first.day, '2027-01-31')
assert.equal(first.net, undefined)
store = independentStore(db)
assert.deepEqual(run([match(8, now, 0.77)]), [first])
finish(b, [2, 0])
finish(b, [0, 2])
finish(legacy, [2, 0])
assert.equal(store.report().comparison[0].n, 1)
assert.equal(store.report().comparison[0].hits, 1)
assert.equal(store.report().comparison[1].hits, 0)
const loss = match(9, now + day)
run([loss], now + day)
finish(loss, [0, 2])
const refund = match(10, now + 2 * day)
run([refund], now + 2 * day)
finish(refund, [0, 0], true)
const report = store.report()
assert.deepEqual(
  report.simulation.tickets.map((t) => [t.paid, t.net]),
  [
    [3.72, 1.72],
    [0, -2],
    [2, 0],
  ],
)
assert.equal(report.comparison[0].n, 2)
assert.equal(report.n, 3)
assert.equal(report.void, 1)
const html = await (await app.fetch(new Request('http://localhost/'))).text()
const js = html.split('<script>')[1].split('</script>')[0].split("$('refresh').onclick")[0]
const ui = {}
const render = Function(
  'document',
  'report',
  'simDayInput',
  js + ';simDate=simDayInput;return simView(report)',
)
const doc = { getElementById: (id) => (ui[id] ??= { children: [], hidden: true }) }
const jan = render(doc, report, '2027-01-31'),
  feb = render(doc, report, '2027-02-01')
assert(jan.includes('+1.72') && jan.includes('3.72') && jan.includes('同场模型对照'))
assert(
  feb.includes('未中') &&
    feb.includes('退回') &&
    feb.includes('-7.0%') &&
    feb.includes('2027-02-28') &&
    !feb.includes('2027-02-29'),
)
db.close()
console.log(
  'Independent simulation: migration, pause, odds checks, daily lock, rollover, void, loss, hit, comparison and calendar passed',
)
