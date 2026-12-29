import { changes, dynamicStore, performance } from './dynamic.mjs'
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
  const dynamic = dynamicStore(db)
  function select(board, now) {
    db.exec('BEGIN IMMEDIATE')
    try {
      evaluate(board, now)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function evaluate(board, now) {
    const d = day(now)
    if (dynamic.latest()?.at > now) return
    const locked = db.prepare('SELECT event FROM independent_simulations WHERE day=?').get(d)
    const active = enabled()
    const fresh =
      board?.success && Number.isSafeInteger(board.at) && board.at <= now && now - board.at < 600000
    const pool = { day: d, at: now, rows: [], qualified: 0, active, fresh: !!fresh }
    const candidates = []
    const find = db.prepare('SELECT body,result FROM independent_predictions WHERE event=?')
    const used = db.prepare('SELECT day FROM independent_simulations WHERE event=?')
    for (const e of board?.events || []) {
      const event = e.league + '-' + e.id + '-' + e.kick
      const stored = find.get(event)
      const first = stored && JSON.parse(stored.body)
      const z = e.estimate
      const prior = used.get(event)
      const reasons = []
      const ok =
        fresh &&
        e.version === '7.3' &&
        Number.isSafeInteger(e.at) &&
        e.at >= board.at &&
        e.at <= now &&
        now - e.at < 600000
      const same =
        first &&
        first.ids?.length === 2 &&
        e.ids?.length === 2 &&
        first.ids.every((id, k) => id === e.ids[k])
      if (!ok) reasons.push('缺少本轮有效快照')
      if (!same || stored?.result)
        reasons.push(stored?.result ? '已有赛果' : first ? '球队身份不符' : '尚无有效预测')
      if (e.kick <= now + 900000 || e.kick > now + 86400000)
        reasons.push('不在赛前 15 分钟至 24 小时窗口')
      if (!z?.standings) reasons.push('赛季样本不足')
      if (!z?.form) reasons.push('近期比分不足')
      if (
        !valid(z?.market) ||
        e.odds?.length !== 3 ||
        !e.odds.every((x) => Number.isFinite(x) && x > 1)
      )
        reasons.push('三项赔率不全')
      const i = valid(z?.p) ? best(z.p) : null
      if (i === null || !valid(z?.prior)) reasons.push('球队模型数据不足')
      else if (z.p[i] < 0.45) reasons.push('首选概率低于 45%')
      if (prior && prior.day !== d) reasons.push('此前已模拟')
      const row = {
        event,
        id: e.id,
        h: e.h,
        a: e.a,
        league: e.league,
        start: e.start,
        p: z?.p,
        firstP: first?.estimate.p,
        odds: e.odds,
        firstOdds: first?.odds,
        reasons,
        locked: prior?.day === d,
        firstAt: first?.at,
      }
      pool.rows.push(row)
      if (same && ok && !stored.result && i !== null && e.kick > now) {
        dynamic.record(event, e, now, board.at)
        Object.assign(row, changes(first, e))
      }
      if (reasons.length) continue
      candidates.push({
        event,
        day: d,
        stake: 2,
        at: now,
        first: first.at,
        snapshot: e.at,
        version: '7.3',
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
    pool.qualified = candidates.length
    const t = candidates[0]
    if (!locked && active && t) {
      t.count = candidates.length
      db.prepare('INSERT INTO independent_simulations VALUES(?,?,?)').run(
        d,
        t.event,
        JSON.stringify(t),
      )
      pool.rows.find((x) => x.event === t.event).locked = true
    }
    pool.locked = !!locked || !!(active && t)
    if (!pool.locked) {
      const reason = !active
        ? '模拟已暂停'
        : !fresh
          ? '未取得新鲜赛程'
          : pool.rows.length
            ? '本轮未达标，后续同步继续评估'
            : '暂无未来 24 小时赛事'
      db.prepare('INSERT OR REPLACE INTO independent_decisions VALUES(?,?,?)').run(d, now, reason)
    }
    dynamic.save(pool)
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
    return { tickets, decisions, pool: dynamic.latest(), performance: performance(db) }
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
