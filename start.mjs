import { independentService } from './src/independent.mjs'
import { createSources } from './src/providers.mjs'
import { monitor, usable, drift } from './src/monitor.mjs'
import { contextFor, loadContexts } from './src/context.mjs'
import { refreshSquads } from './src/squad.mjs'
import { settings } from './src/config.mjs'
import { timingSafeEqual } from 'node:crypto'
import http from 'node:http'
import app from './dist/server/index.js'
import { decode, timeCN } from './src/engine.mjs'
import { archive, labels } from './src/archive.mjs'
const local = ['127.0.0.1', 'localhost', '::1'].includes(settings.host)
if (!local && settings.token.length < 24)
  throw Error('Set VIEW_TOKEN (24+ characters) before network access')
const sources = createSources()
const store = archive()
const world = independentService(store.independent)
const port = settings.port
const failures = { schedule: false, results: false }
let quality = drift(store.dashboard().reviews)
function health() {
  const state = monitor(feed, Date.now(), checked, settings.interval, failures)
  return {
    ...state,
    providers: sources.status(),
    reference: world.status().board,
    independent: world.status(),
    activeSource: state.good ? feed.source : null,
    events: store.events(),
    quality,
    working,
    warning,
  }
}
let feed,
  working = false,
  last = 0,
  history = [],
  lastHistory = 0,
  warning = '',
  checked = 0
const date = (t) => timeCN(t).slice(0, 10)
const results = sources.results
function form(id) {
  if (!id) return []
  return history
    .filter((r) => decode(r)?.ft && (id == r.homeTeamId || id == r.awayTeamId))
    .sort((a, b) => b.matchDate.localeCompare(a.matchDate))
    .slice(0, 5)
    .map((r) => {
      let [x, y] = r.sectionsNo999.split(':').map(Number)
      return '负平胜'[1 + Math.sign(x - y) * (id == r.homeTeamId ? 1 : -1)]
    })
}
async function update() {
  if (working) return
  working = true
  warning = ''
  try {
    let now = Date.now(),
      from = date(now - 14 * 86400000),
      today = date(now)
    let need = [
      ...new Set(
        store.books().flatMap((b) =>
          Object.values(b)
            .filter((t) => t.net == null && t.day < today)
            .map((t) => t.day),
        ),
      ),
    ]
    let [raw, hist] = await Promise.allSettled([
      sources.matches(),
      now - lastHistory > 900000 || (need.length && now - lastHistory > 280000)
        ? results(from, today)
        : Promise.resolve(null),
    ])
    failures.schedule = !usable(raw.value, Date.now())
    if (hist.status === 'rejected' || hist.value) failures.results = hist.status === 'rejected'
    if (hist.value) {
      store.add(hist.value)
      store.recalc(today)
      history = hist.value
      lastHistory = now
      checked = now
    }
    if (hist.status === 'rejected') warning = '赛果更新失败，稍后自动重试。'
    if (!history.length)
      history = store
        .all()
        .filter((r) => r.matchDate >= from)
        .sort((a, b) => b.matchDate.localeCompare(a.matchDate))
    if (failures.schedule) {
      warning += '体彩赛程未更新，暂停新增模拟组合。'
    } else {
      const next = raw.value
      for (let m of next.rows) m.form = [form(m.hid), form(m.aid)]
      await refreshSquads(next.rows, history, sources)
      if (usable(next, Date.now())) {
        store.capture(next, Date.now())
        feed = next

        if (!process.argv.includes('--once')) void loadContexts(feed.rows)
      } else {
        failures.schedule = true
        warning += '同步超时，暂停新增。'
      }
    }
    store.grade(today)
    for (let day of need.filter((d) => d < from)) {
      try {
        store.add(await results(day, date(Date.parse(day) + 2 * 86400000)))
        store.grade(today)
      } catch {
        failures.results = true
        warning += '历史赛果回查失败，保留待结算记录。'
        break
      }
    }
    if (hist.value || need.length) quality = drift(store.dashboard().reviews)
  } catch (e) {
    failures.schedule = true
    warning = '同步或写入失败，请检查网络和账本文件。'
    console.error(e.message)
  } finally {
    last = Date.now()
    working = false
    try {
      store.finish(date(last), warning)
    } catch (e) {
      warning += '备份失败。'
      console.error(e.message)
    }
  }
}
if (process.argv.includes('--once')) {
  const existing = await fetch('http://127.0.0.1:' + port + '/api/book', {
    signal: AbortSignal.timeout(4000),
  }).catch(() => null)
  if (!existing?.ok && existing?.status !== 401) await Promise.all([update(), world.update()])
} else
  http
    .createServer(async (req, res) => {
      try {
        const authority = (req.headers.host || '').toLowerCase()
        if (
          ![
            '127.0.0.1:' + port,
            'localhost:' + port,
            '[::1]:' + port,
            ...settings.allowed,
          ].includes(authority)
        ) {
          res.writeHead(403)
          return res.end()
        }
        if (settings.token) {
          let actual = Buffer.from(req.headers.authorization || ''),
            expected = Buffer.from(
              'Basic ' + Buffer.from('muse:' + settings.token).toString('base64'),
            )
          if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
            res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="PitchView"' })
            return res.end()
          }
        }
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Referrer-Policy', 'no-referrer')
        let path = req.url.split('?')[0]
        if (path === '/api/health') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          return res.end(
            JSON.stringify({
              version: '7.3',
              independentBusy: world.status().busy,
              source: usable(feed, Date.now()) && !failures.schedule ? feed.source : null,
              working,
              last,
              checked,
              warning,
              interval: settings.interval,
              rows: feed?.rows?.length || 0,
            }),
          )
        }
        if (path === '/api/independent') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          return res.end(JSON.stringify({ ...world.status(), report: world.report() }))
        }
        if (path === '/api/sources') {
          const reference = world.status().board
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          return res.end(
            JSON.stringify({
              ...sources.status(),
              reference: reference
                ? {
                    at: reference.at,
                    success: reference.success,
                    total: reference.total,
                    count: reference.events.length,
                  }
                : null,
            }),
          )
        }
        if (path === '/api/monitor') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          return res.end(JSON.stringify(health()))
        }
        if (path === '/api/context') {
          let id = new URL(req.url, 'http://localhost').searchParams.get('id'),
            m = feed?.rows.find((x) => String(x.id) === id)
          if (!m) {
            res.writeHead(404)
            return res.end()
          }
          let c = await contextFor(m)
          m.context = c
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          return res.end(JSON.stringify(c))
        }
        if (path === '/api/timing') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          return res.end(JSON.stringify(store.timing()))
        }
        if (path === '/api/review') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          return res.end(
            JSON.stringify({
              ...store.dashboard(),
              monitor: health(),
              independent: world.report(),
            }),
          )
        }
        if (path === '/api/matches' || path === '/api/book') {
          if (Date.now() - last > settings.interval * 60000) void update()
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          return res.end(
            JSON.stringify(
              path === '/api/book'
                ? {
                    monitor: health(),
                    independent: world.report(),
                    skips: store.skipHistory(),
                    screening: store.screening(),
                    book: store.books()[0],
                    books: store.books(),
                    labels,
                    working,
                    warning,
                    checked,
                    interval: settings.interval,
                  }
                : feed
                  ? { ...feed, fallback: failures.schedule }
                  : { loading: true },
            ),
          )
        }
        let r = await app.fetch(new Request('http://localhost/'))
        res.writeHead(r.status, Object.fromEntries(r.headers))
        res.end(await r.text())
      } catch {
        res.writeHead(500)
        res.end()
      }
    })
    .listen(port, settings.host, () => {
      console.log('http://127.0.0.1:' + port)
      void update()
      void world.update()
      setInterval(() => world.update(), settings.interval * 60000)
      setInterval(update, settings.interval * 60000)
    })
