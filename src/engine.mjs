export const names = ['胜平负', '让球胜平负', '比分', '总进球数', '半全场胜平负'],
  codes = ['HAD', 'HHAD', 'CRS', 'TTG', 'HAFU']
const hd = ['h', 'd', 'a'],
  out = (x, y) => hd[1 + Math.sign(y - x)],
  letter = (k) => '胜平负'[hd.indexOf(k)]
const scoreKey = (x, y) => 's' + String(x).padStart(2, '0') + 's' + String(y).padStart(2, '0')
const keyFor = (x, y, keys) => (keys.includes(scoreKey(x, y)) ? scoreKey(x, y) : 's1s' + out(x, y))
function title(i, k) {
  if (i < 2) return (i ? '让' : '') + letter(k)
  if (i === 2)
    return k.startsWith('s1s') ? letter(k.at(-1)) + '其他' : +k.slice(1, 3) + ':' + +k.slice(4)
  if (i === 3) return k === 's7' ? '7+球' : k[1] + '球'
  return letter(k[0]) + letter(k[1])
}
export function salesText(m, code) {
  const item = m.sales?.[code]
  if (!item) return m.sales ? '无该玩法' : '无状态记录'
  if (item.status === 'Conflict') return '字段冲突'
  if (!item.status) return '状态缺失'
  if (item.status !== 'Selling') return '未开放'
  if (item.pass === 1 && item.single === 1) return '单关、过关'
  if (item.pass === 1) return item.single == null ? '过关 · 单关未知' : '过关'
  if (item.single === 1) return item.pass == null ? '单关 · 过关未知' : '单关'
  if (item.pass == null || item.single == null) return '资格字段缺失'
  return '当前未开放'
}
export function predict(m, adj = 0) {
  let handicap = Number(m.line.goalLine),
    sources = [m.od, m.line, m.scores, m.goals, m.half]
  let keys = [
    hd,
    hd,
    Object.keys(m.scores).filter((k) => /^s(\d\ds\d\d|1s[had])$/.test(k)),
    Array.from({ length: 8 }, (_, i) => 's' + i),
    hd.flatMap((x) => hd.map((y) => x + y)),
  ]
  let books = keys.map((ks, i) => {
    if (
      ks.length !== [3, 3, 31, 8, 9][i] ||
      ks.some((k) => !(+sources[i][k] >= 1)) ||
      (i === 1 && !Number.isInteger(handicap))
    )
      return null
    let sum = ks.reduce((s, k) => s + 1 / sources[i][k], 0)
    return Object.fromEntries(ks.map((k) => [k, 1 / sources[i][k] / sum]))
  })
  let rank = (x) => String(x).match(/^\[?([^\d]+?)(\d+)\]?$/),
    r = rank(m.r),
    s = rank(m.s),
    gap = r && s && r[1] === s[1] ? +s[2] - r[2] : null
  let form = m.form || [[], []],
    points = (a) => a.reduce((n, x) => n + { 胜: 3, 平: 1, 负: 0 }[x], 0) / (a.length + 3)
  let recent = form.every((x) => x.length) ? (points(form[0]) - points(form[1])) * 0.06 : 0
  let shift =
    Math.min(0.13, Math.max(-0.13, (gap || 0) * 0.012)) +
    recent +
    adj * 0.1 +
    (m.squad?.shift || 0) +
    (m.rating?.strength || 0) * (m.rating?.active || 0)
  let grid = [],
    weights = (mu) => {
      let w = [1]
      for (let i = 1; i <= 10; i++) w.push((w[i - 1] * mu) / i)
      return w
    }
  weights(1.45).forEach((a, x) =>
    weights(1.2).forEach((b, y) =>
      grid.push({
        w: a * b,
        k: [
          out(x, y),
          out(x + handicap, y),
          keyFor(x, y, keys[2]),
          's' + Math.min(7, x + y),
          out(x, y),
        ],
      }),
    ),
  )
  function normalize() {
    let sum = grid.reduce((a, g) => a + g.w, 0)
    for (let g of grid) g.w /= sum
  }
  function marginal(i) {
    let p = {}
    for (let g of grid) p[g.k[i]] = (p[g.k[i]] || 0) + g.w
    return p
  }
  normalize()
  let targets = books.slice()
  if (books[4])
    targets[4] = Object.fromEntries(hd.map((k) => [k, hd.reduce((a, j) => a + books[4][j + k], 0)]))
  for (let t = 0; t < 12; t++) {
    let q = targets.map((b, i) => b && marginal(i))
    for (let g of grid)
      for (let i = 0; i < 5; i++)
        if (q[i])
          g.w *= Math.pow(targets[i][g.k[i]] / q[i][g.k[i]], [0.32, 0.2, 0.18, 0.16, 0.14][i])
    normalize()
  }
  for (let g of grid) g.w *= Math.exp((1 - hd.indexOf(g.k[0])) * shift)
  normalize()
  const lab = m.rating?.lab
  if (lab?.enabled && books[0]) {
    const old = marginal(0),
      mix = lab.probs[5]
    for (let g of grid) {
      const k = g.k[0]
      g.w *= 0.75 + (0.25 * mix[hd.indexOf(k)]) / old[k]
    }
    normalize()
  }
  let p = marginal(0)
  let markets = books.map((b, i) => {
    if (!b) return []
    let q = marginal(i)
    return keys[i]
      .map((k) => ({
        i,
        k,
        name: title(i, k),
        odd: +sources[i][k],
        p: i === 4 ? (b[k] * p[k[1]]) / targets[4][k[1]] : q[k],
      }))
      .sort((a, b) => b.p - a.p)
  })
  return {
    markets,
    gap,
    form,
    handicap,
    p: books.some(Boolean) ? hd.map((k) => p[k]) : null,
    base: books[0] && hd.map((k) => books[0][k]),
    goals: markets[3].length ? keys[3].map((k) => marginal(3)[k]) : null,
    sc: markets[2].map((v) => [v.name, v.p]),
    adj,
  }
}
export const timeCN = (t) => new Date(t + 28800000).toISOString().slice(0, 19).replace('T', ' ')
export function choose(feed, now, strategy = 0) {
  let day = timeCN(now).slice(0, 10)
  if (!feed || !Number.isFinite(feed.at) || feed.at > now || now - feed.at > 600000) return
  let choices = feed.rows
    .filter((m) => m.date === day && m.start > timeCN(now + 10 * 60000).slice(0, 16))
    .flatMap((m) => {
      let u = predict(m)
      if (strategy === 7 && u.base)
        u.markets[0] = u.markets[0]
          .map((v) => ({ ...v, p: u.base[hd.indexOf(v.k)] }))
          .sort((a, b) => b.p - a.p)
      const market = [-1, 0, 0, 1, 3, 2, 4, 0, -1][strategy]
      return u.markets.flatMap((arr, i) =>
        arr.length &&
        (market === -1 || i === market) &&
        (strategy === 1 ? m.single : m.pass)?.includes(codes[i])
          ? [
              {
                ...arr[0],
                id: m.id,
                no: m.no,
                h: m.h,
                a: m.a,
                start: m.start,
                line: m.line.goalLine,
                keys: Object.keys(m.scores),
                r: m.r,
                s: m.s,
                form: u.form,
                squad: m.squad,
                coverage: u.markets.filter((a) => a.length).length,
              },
            ]
          : [],
      )
    })
    .sort((a, b) => b.p - a.p)
  let a = choices[0],
    b = choices.find((x) => String(x.id) !== String(a.id))
  if (strategy === 1 && a)
    return { day, at: now, feedAt: feed.at, legs: [a], stake: 2, chance: a.p }
  if (strategy === 8) {
    let best = 0
    b = null
    for (let x of choices)
      for (let y of choices)
        if (String(x.id) !== String(y.id) && x.i !== y.i && x.p * y.p > best) {
          a = x
          b = y
          best = x.p * y.p
        }
  }
  if (!b) return
  return { day, at: now, feedAt: feed.at, legs: [a, b], stake: 2, chance: a.p * b.p }
}
export function decode(r) {
  if (!r) return
  if (['无效场次', '取消'].includes(r.sectionsNo999)) return { void: true }
  if (r.poolStatus !== 'Payout' || !/^\d+:\d+$/.test(r.sectionsNo999)) return
  return { ft: r.sectionsNo999, ht: /^\d+:\d+$/.test(r.sectionsNo1) ? r.sectionsNo1 : null }
}
export function settle(ticket, results, now) {
  for (let l of ticket.legs) {
    if (l.result) continue
    let r = decode(results.find((x) => String(x.matchId) === String(l.id)))
    if (!r) continue
    if (r.void) {
      l.result = r
      continue
    }
    if (l.i === 4 && !r.ht) continue
    let [x, y] = r.ft.split(':').map(Number),
      k = [
        out(x, y),
        out(x + Number(l.line), y),
        keyFor(x, y, l.keys),
        's' + Math.min(7, x + y),
        r.ht && out(...r.ht.split(':').map(Number)) + out(x, y),
      ][l.i]
    l.result = { ...r, hit: l.k === k, actual: title(l.i, k) }
  }
  if (ticket.net == null && ticket.legs.every((l) => l.result)) {
    ticket.paid =
      Math.round(
        ticket.legs.reduce(
          (v, l) => v * (l.result.void ? 1 : l.result.hit ? l.odd : 0),
          ticket.stake,
        ) * 100,
      ) / 100
    ticket.net = +(ticket.paid - ticket.stake).toFixed(2)
    ticket.closed = now
  }
}
