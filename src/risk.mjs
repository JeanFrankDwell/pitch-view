import fs from 'node:fs'
import path from 'node:path'
import { choose, timeCN } from './engine.mjs'

export const defaults = { daily: 18, perMatch: 3 }
export const floors = [0.3, 0.5, 0.24, 0.18, 0.045, 0.012, 0.09, 0.24, 0.18]
export function limits(dir) {
  const file = path.join(dir, 'risk.json')
  try {
    const val = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    if (
      !Number.isInteger(val.daily) ||
      val.daily < 0 ||
      val.daily > 18 ||
      val.daily % 2 ||
      !Number.isInteger(val.perMatch) ||
      val.perMatch < 1 ||
      val.perMatch > 9
    )
      throw Error()
    return { daily: val.daily, perMatch: val.perMatch }
  } catch (e) {
    return e.code === 'ENOENT'
      ? defaults
      : { ...defaults, daily: 0, error: 'risk.json 配置无效，暂停新增组合' }
  }
}
function guard(m, now) {
  const why = [],
    lab = m.rating?.lab?.probs
  if (
    !m.id ||
    !m.h ||
    !m.a ||
    !Number.isFinite(Date.parse(m.start.replace(' ', 'T') + ':00+08:00'))
  )
    why.push('对阵资料不全')
  if (![m.od.h, m.od.d, m.od.a].every((v) => Number.isFinite(+v) && +v >= 1))
    why.push('胜平负报价不全')
  if (
    m.start <= timeCN(now + 45 * 60000).slice(0, 16) &&
    !m.squad?.sides?.every((s) => s.xi?.list?.length === 11)
  )
    why.push('临场首发不全')
  if (lab?.[0]) {
    const k = lab[0].indexOf(Math.max(...lab[0])),
      alts = lab.slice(1, 5)
    if (
      lab[0][k] >= 0.5 &&
      alts.filter((v) => v.indexOf(Math.max(...v)) !== k).length >= 2 &&
      lab[0][k] - alts.reduce((s, v) => s + v[k], 0) / 4 >= 0.1
    )
      why.push('模型分歧较大')
  }
  const trail = (m.trail || []).filter((x) => x.at <= now && x.at >= now - 1800000 && x.base)
  if (
    trail.length > 1 &&
    trail.some((x) => x.base.some((p, i) => Math.abs(p - trail.at(-1).base[i]) >= 0.05))
  )
    why.push('半小时内指数异动')
  return why
}
export function assess(feed, now, prior, policy = defaults) {
  const day = timeCN(now).slice(0, 10),
    seen = new Map(),
    added = [],
    decisions = []
  let used = 0
  function count(t) {
    used += t.stake
    for (const l of t.legs) seen.set(String(l.id), (seen.get(String(l.id)) || 0) + 1)
  }
  for (const t of prior) if (t) count(t)
  const matches = feed.rows
    .filter((m) => m.date === day)
    .map((m) => {
      const reasons =
        m.start <= timeCN(now + 600000).slice(0, 16)
          ? ['距开赛不足或等于 10 分钟']
          : !m.single?.length && !m.pass?.length
            ? [
                Object.values(m.sales || {}).some(
                  (x) =>
                    x.status === 'Conflict' ||
                    !x.status ||
                    (x.status === 'Selling' && (x.pass == null || x.single == null)),
                )
                  ? '单关或过关字段异常'
                  : '单关和过关当前均未开放',
              ]
            : guard(m, now)
      return { id: m.id, h: m.h, a: m.a, start: m.start, reasons }
    })
  const eligible = new Set(matches.filter((x) => !x.reasons.length).map((x) => x.id))
  for (let i = 0; i < floors.length; i++) {
    const item = { floor: floors[i] }
    decisions.push(item)
    if (prior[i]) {
      item.locked = true
      item.chance = prior[i].chance
      continue
    }
    if (used + 2 > policy.daily) {
      item.reason = policy.error || (!policy.daily ? '已暂停新增组合' : '今日模拟额度已用完')
      continue
    }
    const safe = feed.rows.filter((m) => eligible.has(m.id))
    const rows = safe.filter((m) => (seen.get(String(m.id)) || 0) < policy.perMatch)
    const candidate = choose({ ...feed, rows }, now, i)
    if (!candidate) {
      item.reason = !matches.length
        ? '今日暂无销售场次'
        : matches.every((x) => x.reasons[0] === '单关和过关当前均未开放')
          ? '单关和过关当前均未开放，等待同步'
          : !safe.length
            ? '无通过筛选的比赛'
            : rows.length < safe.length && choose({ ...feed, rows: safe }, now, i)
              ? '同场重复上限'
              : '开放该玩法且报价完整的场次不足'
      continue
    }
    item.chance = candidate.chance
    if (
      !Number.isFinite(candidate.chance) ||
      candidate.chance < floors[i] ||
      candidate.legs.some((l) => !Number.isFinite(l.odd) || l.odd < 1 || l.p > 1)
    ) {
      item.reason = '未达概率门槛或报价异常'
      continue
    }
    item.locked = true
    added.push({
      ...candidate,
      strategy: i,
      version: '7.3',
      source: feed.source,
      policy: { ...policy, floor: floors[i] },
    })
    count(candidate)
  }
  for (const m of matches) m.uses = seen.get(String(m.id)) || 0
  return { added, report: { day, at: now, policy, used, decisions, matches } }
}
