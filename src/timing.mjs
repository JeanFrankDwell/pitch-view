import { decode } from './engine.mjs'
const minutes = [120, 60, 30, 15]
const valid = (p) =>
  Array.isArray(p) &&
  p.length === 3 &&
  p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
  Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-5
const top = (p) => p.indexOf(Math.max(...p))
const gap = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])))
function point(row, start, cut) {
  if (!row) return null
  const s = JSON.parse(row.body)
  if (
    s.start !== start ||
    !valid(s.p) ||
    !Number.isFinite(s.feedAt) ||
    s.feedAt > row.at ||
    cut - s.feedAt > 600000
  )
    return null
  const od = s.od?.map(Number)
  const xi = [0, 1].map((i) => (s.xi?.[i]?.length === 11 ? s.xi[i].map(String) : null))
  return {
    at: row.at,
    feedAt: s.feedAt,
    p: s.p,
    base: valid(s.base) ? s.base : null,
    od: od?.length === 3 && od.every((x) => Number.isFinite(x) && x >= 1) ? od : null,
    xi,
  }
}
function changes(prev, x) {
  const notes = []
  if (top(prev.p) !== top(x.p)) notes.push('倾向翻转')
  if (gap(prev.p, x.p) >= 0.03) notes.push('预测波动 ≥3 个百分点')
  if (prev.base && x.base && gap(prev.base, x.base) >= 0.03) notes.push('赔率隐含概率异动')
  for (const i of [0, 1]) {
    const side = i ? '客' : '主',
      a = prev.xi[i],
      b = x.xi[i]
    if (!a && b) notes.push(side + '队首发已获取')
    if (a && b && b.some((id) => !a.includes(id)))
      notes.push(side + '队首发换 ' + b.filter((id) => !a.includes(id)).length + ' 人')
    if (a && !b) notes.push(side + '队名单缺失')
  }
  return notes
}
export function timingReport(db, now = Date.now()) {
  const latest = db
    .prepare(
      'SELECT f.id,f.at,f.body FROM forecasts f JOIN (SELECT id,max(at) at FROM forecasts WHERE at<=? GROUP BY id) x USING(id,at)',
    )
    .all(now)
  const before = db.prepare(
    'SELECT at,body FROM forecasts WHERE id=? AND at BETWEEN ? AND ? ORDER BY at DESC LIMIT 1',
  )
  const result = db.prepare('SELECT body FROM results WHERE id=?')
  const games = []
  for (const row of latest) {
    const { start, h, a, l } = JSON.parse(row.body)
    if (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(start)) continue
    const kick = Date.parse(start.replace(' ', 'T') + ':00+08:00')
    if (!Number.isFinite(kick)) continue
    const raw = kick <= now ? result.get(row.id) : null
    const outcome = raw ? decode(JSON.parse(raw.body)) : null
    const g = { id: row.id, h, a, l, start, kick, ft: outcome?.ft, void: !!outcome?.void }
    if (g.ft) {
      const [x, y] = g.ft.split(':').map(Number)
      g.i = 1 + Math.sign(y - x)
    }
    let prev = null
    g.points = minutes.map((m) => {
      const cut = kick - m * 60000
      if (now < cut) return { pending: true }
      const x = point(before.get(row.id, cut - 600000, cut), start, cut)
      if (!x) return null
      const notes = prev ? changes(prev, x) : []
      prev = x
      return { at: x.at, feedAt: x.feedAt, p: x.p, od: x.od, xi: x.xi.map(Boolean), notes }
    })
    games.push(g)
  }
  games.sort((a, b) => a.kick - b.kick || a.id - b.id)
  return { now, minutes, games }
}
