const top = (p) => p.indexOf(Math.max(...p))
export const windows = [120, 60, 30, 15]
function diff(a, b, key) {
  const first = a?.[key],
    last = b?.[key]
  if (!first || !last) return null
  return last.map((v, i) => v - first[i])
}
export function changes(first, e) {
  const notes = []
  const delta = diff(first.estimate, e.estimate, 'p')
  if (delta && top(first.estimate.p) !== top(e.estimate.p)) notes.push('倾向改变')
  const odds = diff(first, e, 'odds')
  if (!first.odds && e.odds) notes.push('补齐赔率')
  if (first.odds && !e.odds) notes.push('当前缺报价')
  for (const i of [0, 1]) {
    const a = first.teams?.[i],
      b = e.teams?.[i],
      side = i ? '客队' : '主队'
    if (!a?.xi && b?.xi) notes.push(side + '首发已取得')
    if (a?.xi && !b?.xi) notes.push(side + '首发信息缺失')
    if (a?.xi && b?.xi && a.xi.some((x) => !b.xi.includes(x))) notes.push(side + '首发名单变化')
    if (!a?.injuries && b?.injuries) notes.push(side + '伤停资料已补齐')
    if (a?.injuries && !b?.injuries) notes.push(side + '伤停资料缺失')
    if (a?.injuries && b?.injuries) {
      const old = new Set(a.injuries.map((x) => x.name))
      if (b.injuries.some((x) => !old.has(x.name))) notes.push(side + '新增伤停记录')
      if (a.injuries.some((x) => !b.injuries.some((y) => y.name === x.name)))
        notes.push(side + '伤停记录减少')
    }
  }
  return { delta, odds, notes }
}
export function dynamicStore(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS independent_points(event TEXT,minutes INTEGER,at INTEGER,body TEXT,PRIMARY KEY(event,minutes));
 CREATE TABLE IF NOT EXISTS independent_pool(day TEXT PRIMARY KEY,at INTEGER,body TEXT)`)
  const put = db.prepare(
    'INSERT INTO independent_points VALUES(?,?,?,?) ON CONFLICT(event,minutes) DO UPDATE SET at=excluded.at,body=excluded.body WHERE excluded.at>independent_points.at',
  )
  function record(key, e, now, feedAt) {
    const point = JSON.stringify({ p: e.estimate.p, odds: e.odds, at: now, feedAt })
    put.run(key, 0, now, point)
    for (const m of windows) {
      const cutoff = e.kick - m * 60000
      if (now <= cutoff && feedAt >= cutoff - 600000) put.run(key, m, now, point)
    }
  }
  function save(pool) {
    db.prepare('INSERT OR REPLACE INTO independent_pool VALUES(?,?,?)').run(
      pool.day,
      pool.at,
      JSON.stringify(pool),
    )
  }
  function latest() {
    const row = db.prepare('SELECT body FROM independent_pool ORDER BY at DESC LIMIT 1').get()
    return row ? JSON.parse(row.body) : null
  }
  return { record, save, latest }
}
export function performance(db) {
  const rows = db
    .prepare(
      `SELECT event,json_object('league',json_extract(body,'$.league'),'start',json_extract(body,'$.start'),'estimate',json_extract(body,'$.estimate')) body,result FROM independent_predictions WHERE result IS NOT NULL ORDER BY kick DESC`,
    )
    .all()
  const byEvent = new Map()
  for (const x of rows) {
    if (!byEvent.has(x.event)) {
      const e = JSON.parse(x.body),
        r = JSON.parse(x.result)
      byEvent.set(x.event, { e, r, points: {} })
    }
  }
  for (const x of db
    .prepare(
      'SELECT t.event,t.minutes,t.body FROM independent_points t JOIN independent_predictions p USING(event) WHERE p.result IS NOT NULL',
    )
    .iterate()) {
    if (byEvent.has(x.event)) byEvent.get(x.event).points[x.minutes] = JSON.parse(x.body)
  }
  const days = new Map(),
    leagues = new Map(),
    paired = windows.map((m) => ({ m, n: 0, hits: 0, brier: 0 }))
  for (const { e, r, points } of byEvent.values()) {
    if (r.void) continue
    for (const [groups, key] of [
      [days, e.start.slice(0, 10)],
      [leagues, e.league],
    ]) {
      if (!groups.has(key))
        groups.set(key, { key, n: 0, hits: 0, missing: 0, paired: 0, first: 0, last: 0, flips: 0 })
      const s = groups.get(key)
      s.n++
      s.hits += Number(r.hit)
      if (!e.estimate.market || !e.estimate.standings || !e.estimate.form) s.missing++
      if (points[0]) {
        s.paired++
        s.first += Number(r.hit)
        s.last += Number(top(points[0].p) === r.i)
        s.flips += Number(top(points[0].p) !== top(e.estimate.p))
      }
    }
    if (windows.every((m) => points[m]))
      for (const s of paired) {
        const p = points[s.m].p
        s.n++
        s.hits += Number(top(p) === r.i)
        s.brier += p.reduce((a, v, k) => a + (v - Number(k === r.i)) ** 2, 0)
      }
  }
  return { days: [...days.values()], leagues: [...leagues.values()], paired }
}
