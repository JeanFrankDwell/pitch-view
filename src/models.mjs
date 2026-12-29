export const models = ['赔率基准', '泊松', 'Dixon–Coles', 'Elo', '多项逻辑回归', '加权组合']
const clip = (x, a, b) => Math.min(b, Math.max(a, x))
const norm = (a) => {
  let sum = a.reduce((s, x) => s + x, 0)
  return a.map((x) => x / sum)
}
const score = (p, i) => p.reduce((a, v, k) => a + (v - Number(i === k)) ** 2, 0)
const top = (p) => p.indexOf(Math.max(...p))
const pois = (m) => {
  let a = [Math.exp(-m)]
  for (let j = 1; j <= 12; j++) a.push((a[j - 1] * m) / j)
  return a
}
export function tau(i, j, x, y, r) {
  if (i > 1 || j > 1) return 1
  return i === 0 ? (j === 0 ? 1 - x * y * r : 1 + x * r) : j === 0 ? 1 + y * r : 1 - r
}
export function learner() {
  const weights = Array.from({ length: 3 }, () => Array(7).fill(0))
  const options = Array.from({ length: 21 }, (_, i) => (i - 14) / 100)
  const likelihood = options.map((r) => -50 * r * r)
  let count = 0,
    homeGoals = 0,
    awayGoals = 0
  function forecast(f, market) {
    const h = f.home,
      a = f.away
    const x0 = (145 + homeGoals) / (100 + count),
      y0 = (120 + awayGoals) / (100 + count)
    const rate = (s, key, prior) => (s[key] + 6 * prior) / (s.venue + 6)
    const x = clip((rate(h, 'goals', x0) * rate(a, 'allowed', x0)) / x0, 0.35, 3.5)
    const y = clip((rate(a, 'goals', y0) * rate(h, 'allowed', y0)) / y0, 0.35, 3.5)
    const rho = options[likelihood.indexOf(Math.max(...likelihood))]
    let p = [0, 0, 0],
      dc = [0, 0, 0],
      scores = [],
      totals = Array(8).fill(0)
    const px = pois(x),
      py = pois(y)
    px.forEach((u, i) =>
      py.forEach((v, j) => {
        let k = 1 + Math.sign(j - i),
          val = u * v * tau(i, j, x, y, rho)
        p[k] += u * v
        dc[k] += val
        totals[Math.min(7, i + j)] += val
        scores.push([i + '∶' + j, val])
      }),
    )
    let e = 1 / (1 + 10 ** ((a.elo - h.elo - 55) / 400)),
      d = 0.27 * 4 * e * (1 - e)
    let elo = [e - d / 2, d, 1 - e - d / 2]
    let features = [
      1,
      (h.elo - a.elo) / 400,
      x - y,
      x + y - 2.6,
      h.diff - a.diff,
      (h.points + 6) / (Math.min(10, h.n) + 4) - (a.points + 6) / (Math.min(10, a.n) + 4),
      h.rest && a.rest ? clip((h.rest - a.rest) / 5, -1, 1) : 0,
    ]
    let ml = norm(weights.map((w) => Math.exp(w.reduce((s, v, i) => s + v * features[i], 0))))
    return {
      x,
      y,
      rho,
      features,
      totals: norm(totals),
      scores: scores.sort((a, b) => b[1] - a[1]).slice(0, 3),
      probs: [market, norm(p), norm(dc), elo, ml],
    }
  }
  function update(z, i, j) {
    let target = 1 + Math.sign(j - i),
      lr = 0.045 / Math.sqrt(1 + count / 300)
    weights.forEach((w, k) =>
      w.forEach(
        (v, t) =>
          (w[t] = v + lr * ((Number(k === target) - z.probs[4][k]) * z.features[t] - 0.01 * v)),
      ),
    )
    options.forEach((r, k) => (likelihood[k] += Math.log(tau(i, j, z.x, z.y, r))))
    count++
    homeGoals += i
    awayGoals += j
  }
  return { forecast, update }
}
export function blend(probs, weights) {
  return [0, 1, 2].map((k) => weights.reduce((s, w, j) => s + w * probs[j][k], 0))
}
export function trainMix(fit) {
  let w = [1, 0, 0, 0, 0],
    best = Infinity
  if (fit.length < 300) return w
  // Minimise Brier loss on a simplex in 10% steps using a precomputed Gram matrix.
  const matrix = w.map((_, a) =>
    w.map((_, b) =>
      fit.reduce(
        (sum, r) =>
          sum +
          r.probs[a].reduce(
            (s, v, k) => s + (v - Number(r.i === k)) * (r.probs[b][k] - Number(r.i === k)),
            0,
          ),
        0,
      ),
    ),
  )
  function walk(prefix, n) {
    if (prefix.length === 4) {
      let a = [...prefix, n].map((x) => x / 10),
        loss = a.reduce((s, x, i) => s + x * a.reduce((t, y, j) => t + y * matrix[i][j], 0), 0)
      if (loss < best - 1e-9) {
        best = loss
        w = a
      }
    } else for (let i = n; i >= 0; i--) walk([...prefix, i], n - i)
  }
  walk([], 10)
  return w
}
export function stats(rows) {
  return models.map((name, k) => {
    const n = rows.length || 1
    return {
      name,
      hits: rows.filter((r) => top(r.probs[k]) === r.i).length,
      brier: rows.reduce((s, r) => s + score(r.probs[k], r.i), 0) / n,
      log: rows.reduce((s, r) => s - Math.log(Math.max(1e-12, r.probs[k][r.i])), 0) / n,
    }
  })
}
