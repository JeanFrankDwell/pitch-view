import assert from 'node:assert/strict'
import { archive } from '../src/archive.mjs'
import { independentService, displayTeam, fixture, estimate, verdict } from '../src/independent.mjs'
import app from '../dist/server/index.js'
const kick = Date.parse('2027-01-01T00:30:00+08:00')
let now = kick - 3600000
const ids = ['359', '388']
const sides = ['home', 'away'].map((homeAway, i) => ({
  homeAway,
  team: { id: ids[i], displayName: i ? 'Coventry City' : 'Arsenal' },
  score: i ? '1' : '2',
  records: [{ type: 'total', summary: i ? '2-2-6' : '6-2-2' }],
}))
const event = {
  id: '101',
  date: new Date(kick).toISOString(),
  competitions: [{ competitors: sides }],
  status: { type: { state: 'pre' } },
}
const summary = {
  header: {
    id: '101',
    competitions: [{ date: event.date, competitors: sides, status: { type: { state: 'pre' } } }],
  },
  rosters: [
    {
      team: { id: ids[0] },
      roster: Array.from({ length: 11 }, (_, i) => ({
        starter: true,
        athlete: { id: i + 1, displayName: 'Player' + i },
      })),
    },
  ],
  injuries: [
    { team: { id: ids[1] }, injuries: [{ athlete: { displayName: '<Player>' }, status: 'Out' }] },
  ],
}
const db = archive(':memory:')
const client = independentService(
  db.independent,
  async (u) => Response.json(u.includes('summary?') ? summary : { events: [event] }),
  () => now,
)
await client.update()
const e = client.status().board.events[0]
assert.equal(e.h, '阿森纳')
assert.equal(displayTeam('unknown', 'Club'), 'Club')
assert.equal(e.teams[0].xi.length, 11)
assert.equal(e.teams[1].xi, null)
assert.equal(e.teams[0].injuries, null)
assert.equal(e.teams[1].injuries[0].status, 'Out')
assert.equal(client.report().pending, 1)
assert(!db.independent.save(e, kick))
assert.equal(fixture(e, summary, kick), null)
assert.equal(estimate([{ recent: [] }, { recent: [] }], null), null)
for (const odds of [null, [2, 3, 4]]) {
  const z = estimate(e.teams, odds)
  for (const p of [z.p, z.totals]) assert(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-9)
  assert(z.scores[0][1] >= z.scores[1][1])
}
const base = estimate([{ recent: [] }, { recent: [] }], [2, 3, 4])
assert(base.p.every((p, i) => Math.abs(p - base.market[i]) < 1e-10))
const html = await (await app.fetch(new Request('http://localhost/'))).text()
const js = html.split('<script>')[1].split('</script>')[0].split("$('refresh').onclick")[0]
const ui = {}
const render = Function(
  'document',
  'state',
  'stats',
  js + ';return worldPanel(state)+worldHistory(stats)',
)
const view = () =>
  render(
    { getElementById: (id) => (ui[id] ??= { children: [] }) },
    client.status(),
    client.report(),
  )
const live = Function(
  'document',
  'state',
  'stats',
  'Date',
  js + ';return worldPanel(state)+worldHistory(stats)',
)(
  { getElementById: (id) => (ui[id] ??= { children: [] }) },
  client.status(),
  client.report(),
  class extends Date {
    static now() {
      return now
    }
  },
)
assert(
  live.includes('首次存档') &&
    live.includes('阿森纳') &&
    live.includes('&lt;Player&gt;') &&
    !live.includes('<Player>'),
)
now += 300000
sides[0].records[0].summary = '1-0-9'
await client.update()
const second = client.status().board.events[0]
assert.notDeepEqual(second.estimate.p, e.estimate.p)
assert.deepEqual(second.first.p, e.estimate.p)
assert.equal(client.report().pending, 1)
now = kick + 7200000
assert.equal(verdict(e, summary, now), null)
summary.header.competitions[0].status.type = {
  state: 'post',
  name: 'STATUS_FULL_TIME',
  completed: true,
}
const mismatch = structuredClone(summary)
mismatch.header.competitions[0].competitors.reverse()
assert.equal(verdict(e, mismatch, now).ft, '2:1')
mismatch.header.competitions[0].competitors[0].team.id = '999'
assert.equal(verdict(e, mismatch, now), null)
const delayed = structuredClone(summary)
delayed.header.competitions[0].date = new Date(kick + 86400000).toISOString()
assert(verdict(e, delayed, now).void)
await client.update()
assert.equal(client.report().n, 1)
assert.equal(client.report().pending, 0)
assert.equal(client.report().recent[0].ft, '2:1')
assert.deepEqual(client.report().recent[0].p, e.estimate.p)
assert(view().includes('2:1'))
await client.update()
assert.equal(client.report().n, 1)
assert.equal(db.dashboard().snapshots, 0)
assert(db.books().every((b) => Object.keys(b).length === 0))
db.close()
console.log(
  'Independent ESPN mode: normalized distributions, first lock, missing squads, rollover, reschedule, final score, UI and ledger isolation passed',
)
