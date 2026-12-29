import { independentStore } from './independent.mjs'
import { usable } from './monitor.mjs'
import { assess, limits, defaults } from './risk.mjs'
import { timingReport } from './timing.mjs'
import path from 'node:path'
import { settings } from './config.mjs'
import fs from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { evaluate } from './rating.mjs'
import { codes, predict, settle, timeCN, decode } from './engine.mjs'
export const labels = [
  '综合 2 串 1',
  '胜平负单场',
  '胜平负 2 串 1',
  '让球 2 串 1',
  '进球数 2 串 1',
  '比分 2 串 1',
  '半全场 2 串 1',
  '赔率基准 2 串 1',
  '混合玩法 2 串 1',
]
export function archive(file = path.join(settings.data, 'pitch.sqlite')) {
  const dir = path.dirname(file)
  if (file !== ':memory:') fs.mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS results(id INTEGER PRIMARY KEY, body TEXT);
 CREATE TABLE IF NOT EXISTS forecasts(id INTEGER,at INTEGER,day TEXT,body TEXT,PRIMARY KEY(id,at));
 CREATE TABLE IF NOT EXISTS saleEvents(day TEXT,at INTEGER,body TEXT,PRIMARY KEY(day,at));
 CREATE TABLE IF NOT EXISTS screening(day TEXT PRIMARY KEY,at INTEGER,body TEXT);
 CREATE TABLE IF NOT EXISTS picks(day TEXT,strategy INTEGER,body TEXT,PRIMARY KEY(day,strategy));
 CREATE TABLE IF NOT EXISTS follow(day TEXT,strategy INTEGER,leg INTEGER,at INTEGER,body TEXT,PRIMARY KEY(day,strategy,leg));
 CREATE TABLE IF NOT EXISTS grades(day TEXT,strategy INTEGER,body TEXT,PRIMARY KEY(day,strategy));
 CREATE TABLE IF NOT EXISTS versions(day TEXT PRIMARY KEY,body TEXT);
 CREATE TABLE IF NOT EXISTS labversions(day TEXT PRIMARY KEY,body TEXT);
 CREATE TABLE IF NOT EXISTS runs(at INTEGER PRIMARY KEY,info TEXT);`)
  let q = (s) => db.prepare(s),
    all = () =>
      q('SELECT body FROM results ORDER BY id')
        .all()
        .map((x) => JSON.parse(x.body))
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      fn()
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function add(rows) {
    let put = q(
      'INSERT INTO results VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body WHERE body!=excluded.body',
    )
    tx(() => {
      for (let r of rows) if (+r.matchId && decode(r)) put.run(+r.matchId, JSON.stringify(r))
    })
  }
  if (!q('SELECT count(*) n FROM results').get().n)
    add(JSON.parse(fs.readFileSync('fixtures/seasons.json')))
  let insert = q('INSERT OR IGNORE INTO picks VALUES(?,?,?)')
  const old = path.join(dir, '模拟账本.json')
  if (file !== ':memory:' && fs.existsSync(old))
    for (let t of Object.values(JSON.parse(fs.readFileSync(old, 'utf8'))))
      insert.run(t.day, 0, JSON.stringify(t))
  let rating, currentDay
  function recalc(today) {
    rating = evaluate(all(), today)
    currentDay = today
    let { tests, ...r } = rating.report
    q('INSERT OR IGNORE INTO labversions VALUES(?,?)').run(
      today,
      JSON.stringify({
        ...r,
        version: '7.3',
        base: r.scores[0].brier,
        candidate: r.scores[5].brier,
        active: r.enabled ? 0.25 : 0,
        n: tests.length,
      }),
    )
  }
  recalc(timeCN(Date.now()).slice(0, 10))
  function grade(today) {
    let rows = all(),
      put = q(
        'INSERT INTO grades VALUES(?,?,?) ON CONFLICT(day,strategy) DO UPDATE SET body=excluded.body',
      )
    tx(() => {
      for (let r of q(
        'SELECT p.day,p.strategy,p.body,g.body prev FROM picks p LEFT JOIN grades g USING(day,strategy) WHERE p.day<?',
      ).all(today)) {
        const t = JSON.parse(r.body),
          prev = r.prev && JSON.parse(r.prev)
        if (!t.legs?.length) continue
        settle(t, rows, Date.now())
        if (prev) {
          if (t.legs.some((l, i) => !l.result && prev.legs[i].result)) continue
          const results = (x) => x.legs.map((l) => l.result)
          if (JSON.stringify(results(t)) === JSON.stringify(results(prev))) continue
          if (prev.net != null)
            t.changes = [
              ...(prev.changes || []),
              { at: t.closed, net: prev.net, results: results(prev) },
            ]
        }
        put.run(t.day, r.strategy, JSON.stringify(t))
      }
    })
  }
  // Reprice only the original selection. Never substitute a new favourite or handicap.
  function track(current, now, feedAt) {
    const put = q(
      'INSERT INTO follow VALUES(?,?,?,?,?) ON CONFLICT(day,strategy,leg) DO UPDATE SET at=excluded.at,body=excluded.body WHERE excluded.at>follow.at',
    )
    for (const row of q(
      "SELECT day,strategy,p.body FROM picks p LEFT JOIN grades g USING(day,strategy) WHERE g.body IS NULL OR json_extract(g.body,'$.net') IS NULL",
    ).all()) {
      const t = JSON.parse(row.body)
      if (feedAt <= (t.feedAt ?? t.at) || now <= t.at) continue
      t.legs.forEach((l, j) => {
        const latest = current.get(String(l.id))
        if (!latest || l.result || l.start !== latest.m.start) return
        const { m, u } = latest
        const status =
          l.i === 1 && Number(l.line) !== Number(m.line.goalLine)
            ? '让球数已变'
            : !(row.strategy === 1 ? m.single : m.pass)?.includes(codes[l.i])
              ? '未开放原玩法'
              : ''
        const item = u.markets[l.i]?.find((x) => x.k === l.k)
        const p = row.strategy === 7 ? u.base?.[['h', 'd', 'a'].indexOf(l.k)] : item?.p
        const point = {
          feedAt,
          xi: m.squad?.sides.map((s) => s.xi?.list.map((p) => p.id) ?? null),
          inj: m.squad?.sides.map(
            (s) => s.info?.list.filter((p) => !p.returned).map((p) => p.id) ?? null,
          ),
        }
        if (status || !item || !Number.isFinite(p)) point.status = status || '原选项暂无报价'
        else Object.assign(point, { odd: item.odd, p })
        put.run(row.day, row.strategy, j, now, JSON.stringify(point))
      })
    }
  }
  function recordSales(feed, now) {
    const groups = new Map()
    for (const m of feed.rows) {
      if (!m.sales || !m.date || m.start <= timeCN(now).slice(0, 16)) continue
      if (!groups.has(m.date)) groups.set(m.date, [])
      groups.get(m.date).push(m)
    }
    for (const [day, rows] of groups) {
      const body = JSON.stringify({
        total: rows.length,
        pass: rows.filter((m) => m.pass.length).length,
        single: rows.filter((m) => m.single.includes('HAD')).length,
      })
      const last = q('SELECT at,body FROM saleEvents WHERE day=? ORDER BY at DESC LIMIT 1').get(day)
      if (!last || (last.at < now && last.body !== body))
        q('INSERT INTO saleEvents VALUES(?,?,?)').run(day, now, body)
    }
  }
  function events() {
    return q('SELECT day,at,body FROM saleEvents ORDER BY at DESC,day DESC LIMIT 20')
      .all()
      .map((x) => ({ day: x.day, at: x.at, ...JSON.parse(x.body) }))
  }
  function capture(feed, now, policy = file === ':memory:' ? defaults : limits(dir)) {
    const today = timeCN(now).slice(0, 10)
    if (currentDay !== today) recalc(today)
    if (!usable(feed, now)) return
    let put = q('INSERT OR IGNORE INTO forecasts VALUES(?,?,?,?)'),
      trail = q('SELECT at,body FROM forecasts WHERE id=? ORDER BY at')
    tx(() => {
      const current = new Map()
      for (let m of feed.rows) {
        if (m.start <= timeCN(now).slice(0, 16)) continue
        m.rating = rating.features(m)
        let u = predict(m),
          v = {
            version: '7.3',
            models: m.rating.lab?.probs,
            feedAt: feed.at,
            source: feed.source,
            injSource: m.squad?.injSource,
            lineSource: m.squad?.lineSource,
            p: u.p,
            base: u.base,
            od: [m.od.h, m.od.d, m.od.a],
            top: u.markets.map((a) => a[0]),
            h: m.h,
            a: m.a,
            l: m.l,
            start: m.start,
            inj: m.squad?.sides.map((s) =>
              s.info?.list.filter((p) => !p.returned).map((p) => p.id),
            ),
            shift: m.squad?.shift,
            xi: m.squad?.sides.map((s) => s.xi?.list.map((p) => p.id)),
            active: m.rating.active,
          }
        current.set(String(m.id), { m, u })
        put.run(m.id, now, m.date, JSON.stringify(v))
        m.trail = trail.all(m.id).map((r) => {
          let x = JSON.parse(r.body)
          return { at: r.at, od: x.od, p: x.p, base: x.base, xi: x.xi, inj: x.inj }
        })
      }
      track(current, now, feed.at)
      if (q('SELECT at FROM screening WHERE day=?').get(today)?.at >= now) return
      recordSales(feed, now)
      const prior = []
      for (const x of q('SELECT strategy,body FROM picks WHERE day=?').all(today))
        prior[x.strategy] = JSON.parse(x.body)
      const { added, report } = assess(feed, now, prior, policy)
      for (const t of added) insert.run(today, t.strategy, JSON.stringify(t))
      q('INSERT OR REPLACE INTO screening VALUES(?,?,?)').run(today, now, JSON.stringify(report))
    })
  }
  function screening(day = timeCN(Date.now()).slice(0, 10)) {
    const row = q('SELECT body FROM screening WHERE day=?').get(day)
    return row ? JSON.parse(row.body) : null
  }
  function skipHistory() {
    return Object.fromEntries(
      q('SELECT day,body FROM screening ORDER BY day')
        .all()
        .map(({ day, body }) => {
          const s = JSON.parse(body)
          return [day, { at: s.at, decisions: s.decisions.map((d) => d.reason || null) }]
        }),
    )
  }
  function books() {
    let result = labels.map(() => ({}))
    for (let x of q(
      'SELECT day,strategy,coalesce(g.body,p.body) body FROM picks p LEFT JOIN grades g USING(day,strategy) ORDER BY day',
    ).all())
      result[x.strategy][x.day] = JSON.parse(x.body)
    for (const x of q('SELECT * FROM follow').all()) {
      const l = result[x.strategy]?.[x.day]?.legs[x.leg]
      if (l) l.latest = { at: x.at, ...JSON.parse(x.body) }
    }
    return result
  }
  function dashboard() {
    const byId = new Map(all().map((r) => [+r.matchId, r])),
      reviews = []
    for (let { id, at, day, body, final } of q(
      'SELECT f.*,t.final FROM forecasts f JOIN (SELECT id,MIN(at) first,MAX(at) final FROM forecasts GROUP BY id) t ON t.id=f.id AND f.at=t.first ORDER BY at DESC',
    ).all()) {
      let x = JSON.parse(body),
        r = decode(byId.get(id))
      if (!r?.ft || !x.p) continue
      let [a, b] = r.ft.split(':').map(Number)
      let end = JSON.parse(q('SELECT body FROM forecasts WHERE id=? AND at=?').get(id, final).body)
      reviews.push({
        ...x,
        at,
        day,
        ft: r.ft,
        i: 1 + Math.sign(b - a),
        final,
        end: end.p,
        endXi: end.xi,
        endShift: end.shift,
        modelEnd: end.models,
      })
    }
    return {
      screening: screening(),
      timing: timingReport(db),
      labels,
      profiles: rating.profiles,
      books: books(),
      reviews,
      report: rating.report,
      versions: q(
        'SELECT day,body FROM labversions UNION ALL SELECT day,body FROM versions ORDER BY day DESC LIMIT 15',
      )
        .all()
        .map((x) => ({ day: x.day, ...JSON.parse(x.body) })),
      snapshots: q('SELECT COUNT(*) n FROM forecasts').get().n,
      runs: q('SELECT * FROM runs ORDER BY at DESC LIMIT 5').all(),
    }
  }
  function finish(day, msg) {
    q('INSERT OR REPLACE INTO runs VALUES(?,?)').run(Date.now(), msg || '同步成功')
    if (file !== ':memory:') {
      fs.mkdirSync(path.join(dir, 'backups'), { recursive: true })
      let dest = path.join(dir, 'backups', day + '.sqlite')
      if (!fs.existsSync(dest)) q('VACUUM INTO ?').run(dest)
    }
  }
  return {
    independent: independentStore(
      db,
      () => process.env.INDEPENDENT_SIM !== '0' && (file === ':memory:' || limits(dir).daily > 0),
    ),
    events,
    skipHistory,
    screening,
    timing: () => timingReport(db),
    add,
    all,
    grade,
    capture,
    books,
    dashboard,
    finish,
    recalc,
    close: () => db.close(),
  }
}
