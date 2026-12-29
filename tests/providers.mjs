import assert from 'node:assert/strict'
import { createSources, referenceBoard } from '../src/providers.mjs'
import { usable } from '../src/monitor.mjs'
import { archive } from '../src/archive.mjs'
let now = Date.parse('2026-12-29T18:00:00+08:00')
const settings = { FEED_URL: 'https://provider.invalid/v1', FEED_TOKEN: 'only-for-test' }
const row = {
  matchId: 41,
  businessDate: '2026-12-29',
  matchDate: '2026-12-30',
  matchTime: '01:00:00',
  homeTeamAbbName: 'Home',
  awayTeamAbbName: 'Away',
  matchStatus: 'Selling',
  poolList: [{ poolCode: 'HAD', poolStatus: 'Selling', single: 0, allUp: 1 }],
  had: { h: 2, d: 3, a: 4 },
}
const raw = { success: true, value: { matchInfoList: [{ subMatchList: [row] }] } }
function wrapped(data, at = now) {
  return Response.json({ capturedAt: at, data })
}
let primary = false,
  attempts = 0
const client = createSources(
  settings,
  async (url, o) => {
    assert.equal(o.redirect, 'error')
    if (url.hostname === 'webapi.sporttery.cn') {
      assert(!o.headers.Authorization)
      attempts++
      return primary ? Response.json(raw) : new Response('', { status: 567 })
    }
    assert.equal(url.href, settings.FEED_URL + '/schedule')
    assert.equal(o.headers.Authorization, 'Bearer ' + settings.FEED_TOKEN)
    return wrapped(raw, now - 4000)
  },
  () => now,
)
const feed = await client.matches()
assert.equal(feed.source, 'licensed')
assert.equal(feed.at, now - 4000)
assert.deepEqual(feed.rows[0].pass, ['HAD'])
assert.equal(client.status().checks[0].error, 'HTTP 567')
assert(!JSON.stringify(client.status()).includes(settings.FEED_TOKEN))
primary = true
assert.equal((await client.matches()).source, 'licensed')
assert.equal(attempts, 1)
now += 300001
assert.equal((await client.matches()).source, 'official')
assert.equal(attempts, 2)
const licensed = (request) =>
  createSources({ ...settings, FEED_MODE: 'licensed' }, request, () => now)
for (const response of [
  () => wrapped(raw, now - 600000),
  () => wrapped(raw, now + 1),
  () => wrapped({ success: false }),
  () => wrapped({ success: true, value: { matchInfoList: [{ subMatchList: [row, row] }] } }),
  () => Response.json(raw),
]) {
  await assert.rejects(licensed(response).matches())
}
assert.throws(() => createSources({ FEED_MODE: 'licensed' }))
assert.throws(() => createSources({ FEED_URL: 'http://provider.invalid' }))
const pages = []
const mixed = createSources(
  settings,
  async (url) => {
    const direct = url.hostname === 'webapi.sporttery.cn'
    const page = Number(url.searchParams.get(direct ? 'pageNo' : 'page'))
    pages.push([direct, page])
    if (direct && page === 2) return new Response('', { status: 567 })
    const data = {
      success: true,
      value: { pages: 2, matchResult: [{ matchId: direct ? 9 : page, matchDate: '2026-12-29' }] },
    }
    return direct ? Response.json(data) : wrapped(data)
  },
  () => now,
)
assert.deepEqual(
  (await mixed.results('2026-12-29', '2026-12-30')).map((x) => x.matchId),
  [1, 2],
)
assert.deepEqual(pages, [
  [true, 1],
  [true, 2],
  [false, 1],
  [false, 2],
])
await assert.rejects(
  licensed(() => wrapped({ success: true, value: { gmMatchId: 999 } })).squad(41, true),
)
const board = await referenceBoard(now, async (url) => {
  assert.match(url, /dates=\d{8}$/)
  return Response.json({
    events: [
      {
        id: 'abc',
        date: new Date(now + 3600000).toISOString(),
        status: { type: { state: 'pre' } },
        competitions: [
          {
            competitors: ['home', 'away'].map((side) => ({
              homeAway: side,
              team: { displayName: side },
            })),
          },
        ],
      },
    ],
  })
})
assert.equal(board.events.length, 1)
assert(!usable(board, now))
const db = archive(':memory:')
db.capture({ ...feed, source: 'espn' }, now)
assert.equal(db.dashboard().snapshots, 0)
db.close()
console.log(
  'Provider isolation, HTTP 567 fallback, automatic recovery, timestamp checks and pagination passed',
)
