import { learner, blend, trainMix, stats } from './models.mjs'
import { decode, timeCN } from './engine.mjs'
const mean = (a) => a.reduce((s, n) => s + n, 0) / (a.length || 1),
  bound = (x, n) => Math.max(-n, Math.min(n, x))
const pick = (p) => p.indexOf(Math.max(...p)),
  loss = (p, y) => p.reduce((s, x, i) => s + (x - (y === i ? 1 : 0)) ** 2, 0)
const shape = (p, x) => {
  let a = p.map((z, i) => z * Math.exp(x * (1 - i)))
  return a.map((z) => z / a.reduce((a, b) => a + b))
}
export function temperature(p, t) {
  const v = p.map((x) => Math.pow(x, 1 / t)),
    sum = v.reduce((a, b) => a + b, 0)
  return v.map((x) => x / sum)
}
function fitTemperature(fit, mix) {
  if (fit.length < 300) return 1
  const rows = fit.map((r) => ({ p: blend(r.probs, mix), i: r.i }))
  const trials = [1, 0.75, 0.8, 0.85, 0.9, 0.95, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.4, 1.5]
  return trials
    .map((t) => ({
      t,
      nll: mean(rows.map((r) => -Math.log(Math.max(temperature(r.p, t)[r.i], 1e-12)))),
    }))
    .sort((a, b) => a.nll - b.nll)[0].t
}
export function evaluate(rows, day) {
  let learn = learner(),
    teams = new Map(),
    samples = [],
    played = 0
  const team = (id) => {
    if (!teams.has(id)) teams.set(id, { elo: 1500, games: [] })
    return teams.get(id)
  }
  function features(h, a, d) {
    let x = team(h),
      y = team(a)
    function describe(t, home, other) {
      let recent = t.games.slice(-20),
        site = recent.filter((g) => g.home === home),
        rest = recent.length ? (Date.parse(d) - Date.parse(recent.at(-1).d)) / 86400000 : null
      return {
        elo: Math.round(t.elo),
        n: recent.length,
        points: recent.slice(-10).reduce((a, g) => a + g.pts, 0),
        rest,
        venue: site.length,
        goals: site.reduce((v, g) => v + g.gf, 0),
        allowed: site.reduce((v, g) => v + g.ga, 0),
        diff: site.reduce((v, g) => v + g.gf - g.ga, 0) / (site.length + 5),
      }
    }
    let u = describe(x, true, a),
      v = describe(y, false, h)
    let head = x.games
      .filter((g) => g.other === a)
      .slice(-5)
      .reverse()
    let strength = bound(
      (u.elo - v.elo) / 360 +
        (u.diff - v.diff) * 0.2 +
        (u.rest != null && v.rest != null ? bound(u.rest - v.rest, 3) * 0.025 : 0),
      1,
    )
    return { home: u, away: v, head, strength }
  }
  let grouped = {}
  for (let r of rows.filter(
    (r) => r.matchDate < day && decode(r)?.ft && +r.homeTeamId && +r.awayTeamId,
  ))
    (grouped[r.matchDate] ??= []).push(r)
  let dates = Object.keys(grouped).sort()
  for (let d of dates) {
    let updates = []
    for (let r of grouped[d]) {
      let h = +r.homeTeamId,
        a = +r.awayTeamId,
        [x, y] = r.sectionsNo999.split(':').map(Number),
        i = 1 + Math.sign(y - x)
      let f = features(h, a, d),
        exp = 1 / (1 + 10 ** ((team(a).elo - team(h).elo - 55) / 400)),
        change = 24 * (1 - i / 2 - exp)
      let odds = [+r.h, +r.d, +r.a],
        z = learn.forecast(f, null)
      if (odds.every((n) => n >= 1 && Number.isFinite(n))) {
        let p = odds.map((n) => 1 / n / odds.reduce((s, v) => s + 1 / v, 0))
        z.probs[0] = p
        samples.push({
          probs: z.probs,
          d,
          l: r.leagueNameAbbr,
          h: r.homeTeam,
          a: r.awayTeam,
          ft: r.sectionsNo999,
          i,
          p,
          x: f.strength,
          odds,
        })
      }
      updates.push(() => {
        learn.update(z, x, y)
        played++
        for (let [id, other, home, gf, ga] of [
          [h, a, true, x, y],
          [a, h, false, y, x],
        ]) {
          let t = team(id)
          t.name = home ? r.homeTeam : r.awayTeam
          t.league = r.leagueNameAbbr
          t.elo += home ? change : -change
          t.games.push({
            d,
            home,
            other,
            opponent: home ? r.awayTeam : r.homeTeam,
            elo: Math.round(t.elo),
            gf,
            ga,
            pts: gf > ga ? 3 : gf === ga ? 1 : 0,
          })
        }
      })
    }
    updates.forEach((fn) => fn())
  }
  let range = dates.length,
    train = dates[Math.floor(range * 0.2)],
    cut = dates[Math.floor(range * 0.7)]
  const fit = samples.filter((r) => r.d >= train && r.d < cut),
    test = samples.filter((r) => r.d >= cut)
  let candidates = [0, 0.05, 0.1, 0.2, 0.3]
    .map((w) => ({ w, b: mean(fit.map((r) => loss(shape(r.p, w * r.x), r.i))) }))
    .sort((a, b) => a.b - b.b)
  let w = candidates[0].w
  let tests = test.map((r) => ({ ...r, q: shape(r.p, w * r.x), challenger: shape(r.p, 0.2 * r.x) }))
  const mix = trainMix(fit)
  for (let r of tests) r.probs.push(blend(r.probs, mix))
  const temp = fitTemperature(fit, mix)
  for (const r of tests) r.calibrated = temperature(r.probs[5], temp)
  const profiles = Array.from(teams, ([id, t]) => {
    const games = t.games.slice(-10)
    function record(a) {
      return [
        a.length,
        a.filter((g) => g.pts === 3).length,
        a.filter((g) => g.pts === 1).length,
        a.filter((g) => g.pts === 0).length,
        a.reduce((s, g) => s + g.gf, 0),
        a.reduce((s, g) => s + g.ga, 0),
      ]
    }
    return {
      id,
      name: t.name || String(id),
      league: t.league,
      elo: Math.round(t.elo),
      games: games.slice().reverse(),
      total: record(t.games),
      home: record(t.games.filter((g) => g.home)),
      away: record(t.games.filter((g) => !g.home)),
      recent: record(games),
    }
  }).sort((a, b) => b.elo - a.elo)
  const scores = stats(tests)
  const enabled =
    tests.length >= 200 &&
    fit.length >= 300 &&
    scores[5].brier + 0.001 < scores[0].brier &&
    scores[5].log <= scores[0].log
  function live(m) {
    let f = features(+m.hid, +m.aid, m.start.slice(0, 10)),
      od = [+m.od.h, +m.od.d, +m.od.a]
    if (!od.every((v) => v >= 1)) return { ...f, active: 0 }
    let p = od.map((n) => 1 / n / od.reduce((s, x) => s + 1 / x, 0)),
      z = learn.forecast(f, p)
    z.probs.push(blend(z.probs, mix))
    return { ...f, active: 0, lab: { ...z, mix, enabled } }
  }
  const base = mean(tests.map((r) => loss(r.p, r.i))),
    candidate = mean(tests.map((r) => loss(r.q, r.i)))
  const active = test.length >= 200 && fit.length >= 300 && candidate + 0.001 < base ? w : 0
  return {
    features: live,
    profiles,
    report: {
      temp,
      mix,
      scores,
      enabled,
      played,
      from: dates[0],
      to: dates.at(-1),
      usable: samples.length,
      fit: fit.length,
      train,
      cut,
      tests,
      candidates,
      active,
      w,
      base,
      candidate,
    },
  }
}
