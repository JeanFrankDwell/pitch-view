const endpoint =
  'https://webapi.sporttery.cn/gateway/jc/football/getMatchCalculatorV1.qry?channel=c&poolCode=hhad,had,crs,ttg,hafu'
function permissions(pools) {
  const flag = (x) => (x === 1 || x === '1' ? 1 : x === 0 || x === '0' ? 0 : null)
  const sales = {}
  for (const code of ['HAD', 'HHAD', 'CRS', 'TTG', 'HAFU']) {
    const records = pools.filter((p) => p.poolCode === code)
    if (!records.length) continue
    const p = records[0]
    sales[code] =
      records.length > 1
        ? { status: 'Conflict', pass: null, single: null }
        : {
            status: p.poolStatus,
            pass: flag(p.allUp),
            single: flag(p.single),
            listed: flag(p.bettingAllup),
          }
  }
  const enabled = (key) =>
    Object.keys(sales).filter((k) => sales[k].status === 'Selling' && sales[k][key] === 1)
  return { sales, possible: enabled('listed'), pass: enabled('pass'), single: enabled('single') }
}
function parse(raw) {
  if (!raw.success || !Array.isArray(raw.value?.matchInfoList)) throw Error('source')
  return {
    at: Date.now(),
    rows: raw.value.matchInfoList
      .flatMap((g) => g.subMatchList)
      .filter(
        (m) =>
          m.matchStatus === 'Selling' &&
          !+m.isHide &&
          m.poolList.some((p) => p.poolStatus === 'Selling'),
      )
      .map((m) => {
        let pool = (k) =>
          m.poolList.some((p) => p.poolCode === k.toUpperCase() && p.poolStatus === 'Selling')
            ? m[k] || {}
            : {}
        return {
          hc: m.homeTeamAbbEnName,
          ac: m.awayTeamAbbEnName,
          hid: m.homeTeamId,
          aid: m.awayTeamId,
          ...permissions(m.poolList),
          sellStatus: m.sellStatus,
          id: m.matchId,
          no: m.matchNumStr,
          date: m.businessDate,
          start: m.matchDate + ' ' + m.matchTime.slice(0, 5),
          l: m.leagueAbbName,
          h: m.homeTeamAbbName,
          a: m.awayTeamAbbName,
          r: m.homeRank,
          s: m.awayRank,
          remark: m.remark,
          od: pool('had'),
          line: pool('hhad'),
          goals: pool('ttg'),
          scores: pool('crs'),
          half: pool('hafu'),
        }
      }),
  }
}
let cache
export {parse,endpoint}
export default {
  async fetch(req) {
    if (new URL(req.url).pathname === '/api/matches') {
      try {
        if (!cache || Date.now() - cache.at > 45000) {
          const resp = await fetch(endpoint, { signal: AbortSignal.timeout(9000) })
          if (!resp.ok) throw Error('schedule')
          cache = parse(await resp.json())
        }
        return Response.json(cache, { headers: { 'Cache-Control': 'no-store' } })
      } catch {
        return Response.json(cache ? { ...cache, fallback: true } : null, { status: 503 })
      }
    }
    return new Response(PAGE, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
    })
  },
}
