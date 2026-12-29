import { timeCN } from './engine.mjs'
const memory = new Map()
async function query(id, line, ttl) {
  if (!Number.isSafeInteger(+id) || +id <= 0) return null
  const key = (line ? 'line' : 'inj') + id,
    old = memory.get(key)
  if (old && Date.now() - old.at < ttl) return old
  if (old?.pending) return old.pending
  const pending = (async () => {
    try {
      const path = line
        ? 'matchlive/getPlayerStatisV1.qry?gmMatchId='
        : 'getInjurySuspensionV1.qry?sportteryMatchId='
      const r = await fetch('https://webapi.sporttery.cn/gateway/uniform/football/' + path + id, {
        signal: AbortSignal.timeout(7000),
      })
      if (!r.ok) throw Error()
      let d = await r.json()
      if (!d.success) throw Error()
      if (!d.value) return null
      let entry = { at: Date.now(), value: d.value }
      memory.set(key, entry)
      return entry
    } catch {
      memory.delete(key)
      return { failed: true }
    }
  })()
  memory.set(key, { pending })
  return pending
}
const player = (x) => ({
  id: x.personId,
  name: x.personName,
  no: x.uniformNo,
  pos: x.playerPositionDesc,
})
export function lineup(entry, id, side, team, name) {
  const v = entry?.value
  if (!v || +v.gmMatchId !== +id) return null
  const exactName = name && v[side + 'TeamShortName'] === name
  if (v.homeTeamId == v.awayTeamId) {
    if (!exactName || v.homeTeamShortName === v.awayTeamShortName) return null
  } else if (+v[side + 'TeamId'] !== +team) return null
  let list = v[side + 'PlayerStats']
    ?.filter((x) => +x.starterFlag === 1 && x.personName && +x.personId > 0)
    .map(player)
  if (!list || new Set(list.map((x) => +x.id)).size !== 11 || list.length !== 11) return null
  return { list, formation: v[side + 'TeamFormation'] || '', at: entry.at }
}
export function injuries(entry, side, team) {
  let v = entry?.value?.[side],
    rows = v?.injuriesAndSuspensionsList
  if (!Array.isArray(rows) || +v.sportteryTeamId !== +team) return null
  let seen = new Set()
  return {
    at: entry.at,
    list: rows
      .filter((x) => x.personName && (+x.injuryFlag === 1 || +x.suspensionFlag === 1))
      .map((x) => ({
        ...player(x),
        type: +x.suspensionFlag === 1 ? '停赛' : '伤病',
        starts: +x.startedMatchCnt || 0,
      }))
      .filter((x) => {
        const key = x.id || x.name
        if (seen.has(key)) return false
        seen.add(key)
        return true
      }),
  }
}
export function analyze(info, xi, prev) {
  const ids = new Set(xi?.list.map((x) => +x.id))
  const missing = info?.list.map((x) => ({ ...x, returned: ids.has(+x.id) }))
  const absent = missing?.filter((x) => !x.returned) || []
  let changes =
    xi && prev
      ? prev.list.filter((x) => !ids.has(+x.id) && !absent.some((a) => +a.id === +x.id)).length
      : null
  for (const p of missing || [])
    p.weight = p.returned ? 0 : 0.006 + 0.014 * Math.min(1, Math.max(0, p.starts || 0) / 10)
  let loss = absent.reduce((a, x) => a + x.weight, 0)
  for (const p of missing || [])
    p.marginal = Math.max(0, Math.min(0.065, loss) - Math.min(0.065, loss - p.weight))
  return { info: info && { ...info, list: missing }, xi, changes, loss: Math.min(0.065, loss) }
}
export async function refreshSquads(matches, history) {
  const now = Date.now()
  for (let [k, v] of memory) if (now - v.at > 86400000) memory.delete(k)
  const queue = matches
    .filter((m) => m.start > timeCN(now).slice(0, 16))
    .sort((a, b) => a.start.localeCompare(b.start))
  const recent = history
    .filter((x) => x.poolStatus === 'Payout')
    .sort((a, b) => b.matchDate.localeCompare(a.matchDate))
  async function run() {
    while (queue.length) {
      let m = queue.shift(),
        mins = (Date.parse(m.start.replace(' ', 'T') + ':00+08:00') - now) / 60000
      let injury = await query(m.id, false, mins < 120 ? 290000 : 1800000)
      let live = await query(m.id, true, mins < 120 ? 230000 : 3600000)
      let sides = []
      for (let [side, team] of [
        ['home', m.hid],
        ['away', m.aid],
      ]) {
        let xi = lineup(live, m.id, side, team, side === 'home' ? m.h : m.a),
          prev = null
        if (xi) {
          let last = recent.find(
            (x) => x.matchId != m.id && (x.homeTeamId == team || x.awayTeamId == team),
          )
          if (last)
            prev = lineup(
              await query(last.matchId, true, 86400000),
              last.matchId,
              last.homeTeamId == team ? 'home' : 'away',
              team,
              last.homeTeamId == team ? last.homeTeam : last.awayTeam,
            )
        }
        sides.push(analyze(injuries(injury, side, team), xi, prev))
      }
      let [a, b] = sides
      let shift = a.info && b.info ? b.loss - a.loss : 0
      if (a.changes != null && b.changes != null)
        shift += Math.max(-0.025, Math.min(0.025, (b.changes - a.changes) * 0.005))
      m.squad = {
        sides,
        shift,
        injError: !!injury?.failed,
        lineError: !!live?.failed,
        at: Date.now(),
        lineAt: live?.at || 0,
        injAt: injury?.at || 0,
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, run))
}
