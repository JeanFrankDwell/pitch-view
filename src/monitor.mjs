import { timeCN } from './engine.mjs'
const minute = 60000
export function usable(feed, now) {
  return (
    Array.isArray(feed?.rows) &&
    (!feed.source || ['official', 'licensed'].includes(feed.source)) &&
    !feed.fallback &&
    Number.isFinite(feed.at) &&
    feed.at <= now &&
    now - feed.at < 10 * minute
  )
}
export function monitor(feed, now, history, interval, failures = {}) {
  const oddsAt = feed?.at || 0,
    good = usable(feed, now) && !failures.schedule
  const late = !!history && now - history > Math.max(25, 15 + interval * 2) * minute
  const alerts = []
  if (!good)
    alerts.push(
      failures.schedule ? '赛程接口失败，暂停新增' : '赛程未取得、过期或时间异常，暂停新增',
    )
  if (failures.results || late) alerts.push(failures.results ? '赛果更新失败' : '赛果同步超时')
  const rows = (feed?.rows || [])
    .filter((m) => m.start > timeCN(now).slice(0, 16))
    .map((m) => {
      const close = m.start <= timeCN(now + 45 * minute).slice(0, 16)
      const quote = [m.od?.h, m.od?.d, m.od?.a].every((x) => Number.isFinite(+x) && +x >= 1)
      const t = Date.parse(m.od?.updateDate + 'T' + m.od?.updateTime + '+08:00')
      const s = m.squad,
        inj = s?.sides.filter((x) => x.info).length || 0,
        xi = s?.sides.filter((x) => x.xi).length || 0
      const flags = []
      if (!quote) flags.push('胜平负报价不全')
      else if (!Number.isFinite(t)) flags.push('无变价时间')
      else if (t > now + minute) flags.push('变价时间异常')
      else if (now - t >= 6 * 3600000) flags.push('报价 ≥6 小时未变')
      if (s?.injError) flags.push('伤停请求失败')
      else if (inj < 2) flags.push('伤停资料不全')
      if (s?.lineError) flags.push('首发请求失败')
      else if (close && xi < 2) flags.push('临场首发不全')
      if (
        Object.values(m.sales || {}).some(
          (x) =>
            x.status === 'Conflict' ||
            !x.status ||
            (x.status === 'Selling' && (x.pass == null || x.single == null)),
        )
      )
        flags.push('资格字段缺失或冲突')
      return {
        id: m.id,
        h: m.h,
        a: m.a,
        start: m.start,
        day: m.date,
        sales: m.sales,
        pass: m.pass,
        single: m.single,
        quote,
        changed: quote && Number.isFinite(t) ? t : null,
        close,
        inj,
        xi,
        injError: !!s?.injError,
        lineError: !!s?.lineError,
        flags,
      }
    })
    .sort((a, b) => a.start.localeCompare(b.start))
  const count = (f) => rows.filter(f).length
  const missing = count((x) => !x.quote),
    errors = count((x) => x.injError || x.lineError),
    near = count((x) => x.close && x.xi < 2)
  if (missing) alerts.push(missing + ' 场报价不全')
  if (errors) alerts.push(errors + ' 场名单请求失败')
  if (near) alerts.push(near + ' 场临场首发不全')
  return { now, good, oddsAt, history, late, failures: { ...failures }, alerts, rows }
}
export function drift(reviews) {
  const valid = (p) =>
    Array.isArray(p) &&
    p.length === 3 &&
    p.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) &&
    Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-5
  const rows = reviews
    .filter((x) => valid(x.p) && valid(x.base) && [0, 1, 2].includes(x.i) && x.start)
    .sort((a, b) => b.start.localeCompare(a.start) || b.at - a.at)
  function window(a) {
    function stats(k) {
      const hits = a.filter((x) => x[k].indexOf(Math.max(...x[k])) === x.i).length
      return {
        hits,
        brier:
          a.reduce((s, x) => s + x[k].reduce((v, p, i) => v + (p - Number(i === x.i)) ** 2, 0), 0) /
          a.length,
      }
    }
    return {
      n: a.length,
      from: a.at(-1).start,
      to: a[0].start,
      model: stats('p'),
      base: stats('base'),
    }
  }
  const recent = rows.length ? window(rows.slice(0, 30)) : null,
    previous = rows.length >= 60 ? window(rows.slice(30, 60)) : null
  const alerts = []
  if (previous) {
    if (previous.model.hits - recent.model.hits >= 3)
      alerts.push('近 30 场命中率下降至少 10 个百分点')
    if (recent.model.brier - previous.model.brier >= 0.03 - 1e-10)
      alerts.push('近 30 场布里尔分数上升至少 0.03')
  }
  return { n: rows.length, recent, previous, alerts }
}
