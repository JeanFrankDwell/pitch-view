import { parse, endpoint } from '../dist/server/index.js'
import { externalMarkets, leagueMap } from './context.mjs'
import { timeCN } from './engine.mjs'

const root = 'https://webapi.sporttery.cn/gateway/uniform/football/'
const validId = (x) => Number.isSafeInteger(+x) && +x > 0
const validDay = (d) =>
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().startsWith(d)
function fault(code) {
  throw Object.assign(Error(code), { reason: code })
}
function schedule(raw, at, source) {
  if (
    !Array.isArray(raw?.value?.matchInfoList) ||
    raw.value.matchInfoList.some((g) => !Array.isArray(g?.subMatchList))
  )
    fault('invalid')
  const data = parse(raw)
  const ids = new Set()
  for (const m of data.rows) {
    if (
      !validId(m.id) ||
      ids.has(+m.id) ||
      !validDay(m.date) ||
      !validDay(m.start.slice(0, 10)) ||
      !/^\d{4}-\d\d-\d\d ([01]\d|2[0-3]):[0-5]\d$/.test(m.start) ||
      !m.h ||
      !m.a
    )
      fault('invalid')
    ids.add(+m.id)
  }
  return { ...data, at, source }
}
export function createSources(env = process.env, request = globalThis.fetch, clock = Date.now) {
  const mode = env.FEED_MODE || 'auto',
    token = env.FEED_TOKEN || ''
  let base
  if (env.FEED_URL) {
    try {
      base = new URL(env.FEED_URL)
    } catch {
      fault('Invalid FEED_URL')
    }
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash)
      fault('Invalid FEED_URL')
    if (!base.pathname.endsWith('/')) base.pathname += '/'
  }
  if (
    !['official', 'auto', 'licensed'].includes(mode) ||
    (mode === 'licensed' && !base) ||
    (token && !base)
  )
    fault('Invalid FEED_MODE or FEED_URL')
  const order =
    mode === 'licensed'
      ? ['licensed']
      : mode === 'auto' && base
        ? ['official', 'licensed']
        : ['official']
  const states = new Map()
  async function read(kind, source, url, path, query = {}) {
    const licensed = source === 'licensed'
    const target = licensed ? new URL(path, base) : new URL(url)
    if (licensed) target.search = new URLSearchParams(query)
    const r = await request(target, {
      redirect: 'error',
      signal: AbortSignal.timeout(kind === 'results' ? 18000 : 9000),
      headers: licensed && token ? { Authorization: 'Bearer ' + token } : {},
    })
    if (!r.ok) {
      await r.body?.cancel()
      fault('HTTP ' + r.status)
    }
    let body
    try {
      body = await r.json()
    } catch {
      fault('invalid')
    }
    const at = licensed ? body?.capturedAt : clock()
    if (!Number.isSafeInteger(at) || at > clock() || clock() - at >= 600000) fault('stale')
    if (licensed) body = body.data
    if (body?.success !== true || !body.value) fault('invalid')
    return { body, at }
  }
  async function select(kind, action) {
    for (const source of order) {
      const key = kind + ':' + source
      const previous = states.get(key)
      if (previous?.retryAt > clock()) continue
      try {
        const result = await action(source)
        states.set(key, { kind, source, at: clock(), ok: true })
        return result
      } catch (e) {
        const error =
          e.reason ||
          (e.name === 'TimeoutError' ? 'timeout' : e instanceof TypeError ? 'network' : 'invalid')
        states.set(key, {
          kind,
          source,
          at: clock(),
          ok: false,
          error,
          retryAt: clock() + (/HTTP (403|429|567)/.test(error) ? 300000 : 30000),
        })
      }
    }
    fault('unavailable')
  }
  async function matches() {
    return select('schedule', async (source) => {
      const { body, at } = await read('schedule', source, endpoint, 'schedule')
      return schedule(body, at, source)
    })
  }
  async function results(from, to) {
    return select('results', async (source) => {
      const rows = [],
        ids = new Set()
      for (let page = 1; page <= 12; page++) {
        const url =
          root +
          'getUniformMatchResultV1.qry?' +
          new URLSearchParams({
            matchBeginDate: from,
            matchEndDate: to,
            leagueId: '',
            pageSize: 100,
            pageNo: page,
            isFix: 0,
            matchPage: 1,
            pcOrWap: 1,
          })
        const { body } = await read('results', source, url, 'results', { from, to, page })
        const { matchResult, pages } = body.value
        if (
          !Array.isArray(matchResult) ||
          pages == null ||
          pages === '' ||
          !Number.isInteger(+pages) ||
          +pages < 0 ||
          +pages > 12 ||
          (!matchResult.length && page < +pages)
        )
          fault('invalid')
        for (const row of matchResult) {
          if (
            !validId(row.matchId) ||
            ids.has(+row.matchId) ||
            !validDay(row.matchDate) ||
            row.matchDate < from ||
            row.matchDate > to
          )
            fault('invalid')
          ids.add(+row.matchId)
          rows.push({ ...row, source })
        }
        if (page >= +pages) return rows
      }
      fault('invalid')
    })
  }
  async function squad(id, line) {
    const kind = line ? 'lineups' : 'injuries'
    const url =
      root +
      (line
        ? 'matchlive/getPlayerStatisV1.qry?gmMatchId='
        : 'getInjurySuspensionV1.qry?sportteryMatchId=') +
      id
    return select(kind, async (source) => {
      const { body, at } = await read(kind, source, url, kind, { id })
      const value = body.value
      if (line && value.gmMatchId != null && +value.gmMatchId !== +id) fault('invalid')
      if (source === 'licensed' && +(line ? value.gmMatchId : value.sportteryMatchId) !== +id)
        fault('invalid')
      if (!line && value.sportteryMatchId != null && +value.sportteryMatchId !== +id)
        fault('invalid')
      return { at, value, source }
    })
  }
  return {
    matches,
    results,
    squad,
    status: () => ({ mode, order, checks: Array.from(states.values()) }),
  }
}

// Reference fixtures never enter the Sporttery data model or grading path.
export async function referenceBoard(now = Date.now(), request = globalThis.fetch) {
  const start = new Date(now).toISOString().slice(0, 10).replaceAll('-', '')
  const end = new Date(now + 86400000).toISOString().slice(0, 10).replaceAll('-', '')
  const leagues = ['英超', '英冠', '西甲', '意甲', '德甲', '法甲', '葡超', '澳超']
  const events = new Map()
  let success = 0
  const queue = leagues.flatMap((league) => [start, end].map((day) => ({ league, day })))
  const total = queue.length
  async function worker() {
    while (queue.length) {
      const { league, day } = queue.shift()
      try {
        const resp = await request(
          'https://site.api.espn.com/apis/site/v2/sports/soccer/' +
            leagueMap[league] +
            '/scoreboard?dates=' +
            day,
          { signal: AbortSignal.timeout(11000) },
        )
        if (!resp.ok) continue
        const data = await resp.json()
        if (!Array.isArray(data.events)) continue
        success++
        for (const e of data.events) {
          const at = Date.parse(e.date),
            c = e.competitions?.[0]
          if (
            !e.id ||
            !(at > now && at <= now + 86400000) ||
            e.status?.type?.state !== 'pre' ||
            !Array.isArray(c?.competitors)
          )
            continue
          const team = (side) => c.competitors.find((x) => x.homeAway === side)?.team?.displayName
          const h = team('home'),
            a = team('away')
          if (
            typeof h !== 'string' ||
            typeof a !== 'string' ||
            !h ||
            !a ||
            h === a ||
            c.timeValid === false
          )
            continue
          const market = externalMarkets(c)
          const sides = ['home', 'away'].map((side) =>
            c.competitors.find((x) => x.homeAway === side),
          )
          events.set(String(e.id), {
            id: String(e.id),
            kick: at,
            ids: sides.map((x) => String(x.team?.id ?? x.id ?? '')),
            records: sides.map((x) => x.records?.find((r) => r.type === 'total')?.summary ?? null),
            league,
            h,
            a,
            start: timeCN(at).slice(0, 16),
            odds: market?.current.p ? market.current.values : null,
          })
        }
      } catch {}
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  return {
    at: now,
    success,
    total,
    events: [...events.values()].sort((a, b) => a.start.localeCompare(b.start)),
  }
}
