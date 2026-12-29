export const leagueMap = {
  英超: 'eng.1',
  英冠: 'eng.2',
  英甲: 'eng.3',
  英乙: 'eng.4',
  葡超: 'por.1',
  澳超: 'aus.1',
  西甲: 'esp.1',
  意甲: 'ita.1',
  法甲: 'fra.1',
  德甲: 'ger.1',
  德乙: 'ger.2',
  荷甲: 'ned.1',
  日职: 'jpn.1',
  美职: 'usa.1',
  欧冠: 'uefa.champions',
  欧罗巴: 'uefa.europa',
  巴甲: 'bra.1',
  苏超: 'sco.1',
  比甲: 'bel.1',
  土超: 'tur.1',
  法乙: 'fra.2',
  西乙: 'esp.2',
}
const alias = {
  雷克斯: 'WXM',
  布莱克本: 'BLK',
  卡萨皮亚: 'CPAC',
  法马利康: 'FCF',
  林肯城: 'LCN',
  诺维奇: 'NOR',
  谢菲联: 'SHU',
  布城: 'BRC',
  斯托克城: 'STK',
  伍尔弗: 'WOL',
  西汉姆联: 'WHU',
  本菲卡: 'SLB',
  里斯本: 'SCP',
  布里斯班: 'BRI',
  珀斯: 'PER',
  曼联: 'MAN',
  布伦特: 'BRE',
  诺丁汉: 'NFO',
  维拉: 'AVL',
}
const country = {
  England: 'GB',
  Wales: 'GB',
  Scotland: 'GB',
  France: 'FR',
  Portugal: 'PT',
  Spain: 'ES',
  Germany: 'DE',
  Italy: 'IT',
  Australia: 'AU',
  Netherlands: 'NL',
  Japan: 'JP',
  Belgium: 'BE',
  Brazil: 'BR',
  Turkey: 'TR',
  'United States': 'US',
  USA: 'US',
  Canada: 'CA',
}
const temp = new Map()
async function request(url, ttl = 1800000) {
  let old = temp.get(url)
  if (old && Date.now() < old.until) return old.task
  for (let [k, v] of temp) if (Date.now() > v.until) temp.delete(k)
  let row = { until: Date.now() + ttl }
  row.task = fetch(url, { signal: AbortSignal.timeout(8000) })
    .then(async (r) => {
      if (!r.ok) throw Error()
      return { at: Date.now(), body: await r.json() }
    })
    .catch(() => {
      row.until = Date.now() + 120000
      return null
    })
  temp.set(url, row)
  return row.task
}
const kick = (m) => Date.parse(m.start.replace(' ', 'T') + ':00+08:00')
export function venueMatch(m, games) {
  let hits = games.filter((e) => {
    if (Date.parse(e.date) !== kick(m)) return false
    let c = e.competitions?.[0]?.competitors || []
    return ['home', 'away'].every((side, i) => {
      let t = c.find((x) => x.homeAway === side)?.team?.abbreviation
      return t && t === (alias[i ? m.a : m.h] || (i ? m.ac : m.hc))
    })
  })
  if (hits.length !== 1) return null
  let c = hits[0].competitions[0]
  return c.venue ? { ...c.venue, market: externalMarkets(c) } : null
}
export function newsItems(m, v) {
  let seen = new Set(),
    items = []
  for (let scope of ['contList', 'relatedNews'])
    for (let r of v?.[scope] || []) {
      let title = String(r.title || '').trim(),
        date = r.releaseDate?.slice(0, 16)
      if (
        !title ||
        !date ||
        date > m.start ||
        !/^\/jczx\/[\w/.-]+\.html$/.test(r.contPath) ||
        seen.has(r.contPath)
      )
        continue
      if (scope === 'relatedNews' && ![m.h, m.a].some((n) => n.length >= 2 && title.includes(n)))
        continue
      seen.add(r.contPath)
      items.push({
        title,
        date,
        direct: scope === 'contList',
        url: 'https://www.sporttery.cn' + r.contPath,
      })
    }
  return items.slice(0, 5)
}
async function weather(m) {
  let code = leagueMap[m.l]
  if (!code) return null
  const date = new Date(kick(m)).toISOString().slice(0, 10).replaceAll('-', '')
  const sched = await request(
    'https://site.api.espn.com/apis/site/v2/sports/soccer/' + code + '/scoreboard?dates=' + date,
  )
  const v = venueMatch(m, sched?.body?.events || [])
  if (!v?.address?.city) return null
  let city = v.address.city,
    cc = country[v.address.country]
  if (!cc) return null
  if (city === 'Queensland') {
    if (v.id === '3153') city = 'Redcliffe'
    else return null
  }
  city = { 'Newcastle-upon-Tyne': 'Newcastle upon Tyne', Hull: 'Kingston upon Hull' }[city] || city
  const location = {
    city,
    stadium: v.fullName,
    country: v.address.country,
    market: v.market,
    marketAt: sched.at,
  }
  let geo = await request(
    'https://geocoding-api.open-meteo.com/v1/search?name=' +
      encodeURIComponent(city) +
      '&count=10&language=en&countryCode=' +
      cc,
    86400000,
  )
  let place = geo?.body?.results?.find(
    (x) =>
      x.country_code === cc &&
      (x.name.toLowerCase() === city.toLowerCase() ||
        (city === 'Kingston upon Hull' && x.name === 'Hull')) &&
      x.feature_code.startsWith('PPL') &&
      (cc !== 'GB' || x.admin1 === v.address.country) &&
      (city !== 'Redcliffe' || x.admin1 === 'Queensland'),
  )
  if (!place) return location
  const url =
    'https://api.open-meteo.com/v1/forecast?latitude=' +
    place.latitude +
    '&longitude=' +
    place.longitude +
    '&hourly=temperature_2m,precipitation,wind_speed_10m,precipitation_probability&forecast_days=7'
  const resp = await request(url),
    h = resp?.body?.hourly
  let hour = new Date(Math.round(kick(m) / 3600000) * 3600000).toISOString().slice(0, 16)
  let i = h?.time?.indexOf(hour) ?? -1
  if (
    i < 0 ||
    ![h.temperature_2m[i], h.precipitation[i], h.wind_speed_10m[i]].every(Number.isFinite)
  )
    return location
  return {
    ...location,
    at: resp.at,
    hour: Date.parse(hour + 'Z'),
    degrees: h.temperature_2m[i],
    mm: h.precipitation[i],
    wind: h.wind_speed_10m[i],
    rain: h.precipitation_probability?.[i],
  }
}
export async function contextFor(m) {
  const api = 'https://webapi.sporttery.cn/gateway/'
  const [nw, tb, wx] = await Promise.all([
    process.env.FEED_MODE === 'licensed'
      ? null
      : request(
          api +
            'info/getInfoListByMatchV2.inf?siteId=6&sportType=1&isSearchRelated=1&termLimits=6&channelId=20002,20003&sportteryMatchId=' +
            m.id,
          900000,
        ),
    process.env.FEED_MODE === 'licensed'
      ? null
      : request(api + 'uniform/football/getMatchTablesV2.qry?gmMatchId=' + m.id),
    weather(m).catch(() => null),
  ])
  let v = tb?.body?.value
  let table = ['home', 'away'].map((k, i) => {
    let r = v?.[k + 'Tables']?.total
    if (
      !r ||
      +r.gmTeamId !== +(i ? m.aid : m.hid) ||
      !(+r.ranking > 0) ||
      !(+r.totalLegCnt > 0) ||
      !Number.isFinite(+r.points) ||
      r.points === ''
    )
      return null
    return {
      rank: +r.ranking,
      points: +r.points,
      games: +r.totalLegCnt,
      group: r.groupId,
      phase: r.phaseName,
    }
  })
  return {
    weather: wx,
    news: newsItems(m, nw?.body?.value),
    newsAt: nw?.body?.value ? nw.at : null,
    league: v?.leagueShortName,
    season: v?.seasonName,
    table,
    tableAt: tb?.at,
    at: Date.now(),
  }
}
export async function loadContexts(rows) {
  let pending = rows.slice().sort((a, b) => kick(a) - kick(b))
  async function run() {
    while (pending.length) {
      let m = pending.shift()
      try {
        m.context = await contextFor(m)
      } catch {
        m.context = null
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, run))
}

export function externalMarkets(v) {
  const o = v?.odds?.[0]
  if (!o) return null
  function odds(t) {
    const n = Number(t)
    return Math.abs(n) >= 100 && Number.isFinite(n) ? 1 + (n > 0 ? n / 100 : -100 / n) : null
  }
  const quote = (key) => {
    const values = ['home', 'draw', 'away'].map((s) => odds(o.moneyline?.[s]?.[key]?.odds))
    const p = values.every(Boolean)
      ? values.map((x) => 1 / x / values.reduce((s, n) => s + 1 / n, 0))
      : null
    return {
      values,
      p,
      spread: o.pointSpread?.home?.[key]?.line,
      total: o.total?.over?.[key]?.line,
    }
  }
  return {
    source: o.provider?.displayName || o.provider?.name || 'ESPN',
    open: quote('open'),
    current: quote('close'),
  }
}
