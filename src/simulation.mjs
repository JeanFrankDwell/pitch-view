import { timeCN } from './engine.mjs'
const day = (at) => timeCN(at).slice(0, 10)
const best = (p) => p.indexOf(Math.max(...p))
const valid = (p) =>
  Array.isArray(p) &&
  p.length === 3 &&
  p.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) &&
  Math.abs(p.reduce((s, x) => s + x, 0) - 1) < 1e-7
const money = (x) => Math.round(x * 100) / 100

export function simulation(db, enabled) {
  db.exec(`CREATE TABLE IF NOT EXISTS independent_simulations(
 day TEXT PRIMARY KEY,event TEXT UNIQUE NOT NULL REFERENCES independent_predictions(event),body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS independent_decisions(day TEXT PRIMARY KEY,at INTEGER,reason TEXT);`)
  function select(board, now) {
    const d = day(now)
    if (db.prepare('SELECT 1 FROM independent_simulations WHERE day=?').get(d)) return
    const skip = (reason) =>
      db.prepare('INSERT OR REPLACE INTO independent_decisions VALUES(?,?,?)').run(d, now, reason)
    if (!enabled()) return skip('模拟已暂停')
    if (
      !board?.success ||
      !Number.isSafeInteger(board.at) ||
      board.at > now ||
      now - board.at >= 600000
    )
      return skip('未取得新鲜赛程')
    const candidates = []
    const find = db.prepare(
      'SELECT body FROM independent_predictions WHERE event=? AND result IS NULL',
    )
    for (const m of board.events) {
      const event = m.league + '-' + m.id + '-' + m.kick
      const stored = find.get(event)
      if (!stored) continue
      const e = JSON.parse(stored.body),
        z = e.estimate
      if (
        e.version !== '7.2' ||
        day(e.at) !== d ||
        e.at > now ||
        now - e.at >= 600000 ||
        e.kick <= now + 15 * 60000 ||
        e.kick > now + 86400000
      )
        continue
      if (
        !z?.form ||
        !z.standings ||
        !valid(z.p) ||
        !valid(z.prior) ||
        !valid(z.market) ||
        e.odds?.length !== 3 ||
        !e.odds.every((x) => Number.isFinite(x) && x > 1)
      )
        continue
      const i = best(z.p)
      if (z.p[i] < 0.45) continue
      candidates.push({
        event,
        at: now,
        first: e.at,
        day: d,
        stake: 2,
        h: e.h,
        a: e.a,
        league: e.league,
        start: e.start,
        kick: e.kick,
        i,
        p: z.p,
        prior: z.prior,
        market: z.market,
        odd: e.odds[i],
        means: z.means,
      })
    }
    candidates.sort(
      (a, b) => b.p[b.i] - a.p[a.i] || a.kick - b.kick || a.event.localeCompare(b.event),
    )
    const t = candidates[0]
    if (!t) return skip(board.events.length ? '没有符合全部条件的新预测' : '暂无未来 24 小时赛事')
    t.count = candidates.length
    db.prepare('INSERT OR IGNORE INTO independent_simulations VALUES(?,?,?)').run(
      d,
      t.event,
      JSON.stringify(t),
    )
  }
  function report() {
    const tickets = db
      .prepare(
        'SELECT s.body,p.result FROM independent_simulations s JOIN independent_predictions p USING(event) ORDER BY s.day',
      )
      .all()
      .map((x) => {
        const t = JSON.parse(x.body)
        if (!x.result) return t
        const r = JSON.parse(x.result)
        if (r.void) return { ...t, void: true, paid: t.stake, net: 0 }
        const hit = t.i === r.i,
          paid = hit ? money(t.stake * t.odd) : 0
        return { ...t, hit, paid, net: money(paid - t.stake), ft: r.ft, actual: r.i }
      })
    const decisions = db
      .prepare(
        'SELECT d.* FROM independent_decisions d LEFT JOIN independent_simulations s USING(day) WHERE s.event IS NULL',
      )
      .all()
    return { tickets, decisions }
  }
  return { select, report }
}
export function compareModels(rows) {
  const stats = ['p', 'prior', 'market'].map((key) => ({ key, n: 0, hits: 0, brier: 0 }))
  for (const { estimate: z, i } of rows) {
    if (!stats.every((x) => valid(z[x.key]))) continue
    for (const t of stats) {
      const p = z[t.key]
      t.n++
      t.hits += Number(best(p) === i)
      t.brier += p.reduce((sum, v, j) => sum + (v - Number(j === i)) ** 2, 0)
    }
  }
  for (const t of stats) if (t.n) t.brier /= t.n
  return stats
}
