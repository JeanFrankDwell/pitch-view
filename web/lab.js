const labNames = ['赔率基准', '泊松', 'Dixon–Coles', 'Elo', '多项逻辑回归', '加权组合']
const labTable = (arr) =>
  tabulate(
    ['模型', '主胜', '平局', '客胜', '倾向'],
    arr.map((p, k) => [labNames[k], ...p.map(pct), labels[topIndex(p)]]),
  )
function labRisk(m) {
  const z = m.rating?.lab
  if (!z) return null
  const k = topIndex(z.probs[0]),
    v = z.probs.slice(1, 5).map((p) => p[k]),
    gap = z.probs[0][k] - avg(v)
  const votes = z.probs.slice(1, 5).filter((p) => topIndex(p) !== k).length
  return {
    k,
    votes,
    gap,
    flag: z.probs[0][k] >= 0.5 && votes >= 2 && gap >= 0.1,
    market: z.probs[0][k],
  }
}
function compare(m) {
  let z = m.rating?.lab
  if (!z) return '<p class="muted">本场缺少完整指数或尚未同步，暂不比较模型。</p>'
  let a = labRisk(m)
  return (
    '<h3>独立模型对比</h3><div class="brief"><b>' +
    (a.flag ? '冷门观察 · ' : '') +
    '基准倾向' +
    labels[a.k] +
    '</b>　四个独立模型中有 ' +
    a.votes +
    ' 个倾向不同。<p>模型预期进球　' +
    esc(m.h) +
    ' ' +
    z.x.toFixed(2) +
    '　/　' +
    esc(m.a) +
    ' ' +
    z.y.toFixed(2) +
    '</p><small>根据历史进失球估算，非射门 xG。低比分修正系数 ρ = ' +
    z.rho.toFixed(2) +
    '</small>' +
    labTable(z.probs) +
    '<p>Dixon–Coles 比分前三　' +
    z.scores.map(([s, v]) => s + ' ' + pct(v)).join('　') +
    '</p><small>' +
    (z.enabled ? '加权组合已参与最终分布修正。' : '加权组合未通过改善门槛，当前只作对照。') +
    ' 页面主预测还使用其他盘口、排名、近况与阵容，可能与本表不同。</small></div>'
  )
}
function otherMarket(m, w) {
  const b = w?.market
  if (!b?.current?.p) return '<p class="muted">暂无可核对的第二来源胜平负指数。</p>'
  const sp = [m.od.h, m.od.d, m.od.a],
    p = prob(sp),
    q = b.current.p
  const row = (name, v) => [
    name,
    ...v.values.map((n) => (n ? n.toFixed(2) : '—')),
    esc(v.spread || '—'),
    esc(v.total || '—'),
  ]
  return (
    '<h3>跨来源指数对照</h3>' +
    tabulate(
      ['来源', '主', '平', '客', '主队让球', '大小球'],
      [
        ['体彩', ...sp.map((v) => esc(v || '—')), esc(m.line.goalLine || '—'), '—'],
        row('参考开盘', b.open),
        row('参考最新', b.current),
      ],
    ) +
    '<p>' +
    (p
      ? '去水后两组胜平负概率最大差值 ' +
        (Math.max(...p.map((x, i) => Math.abs(x - q[i]))) * 100).toFixed(1) +
        ' 个百分点。'
      : '体彩数据不全。') +
    '</p><small>ESPN / ' +
    esc(b.source) +
    ' · ' +
    bj(w.marketAt).slice(5, 16) +
    ' 读取，已转十进制。盘口规则和更新时间不同，仅对比普通胜平负，不用于结算。</small>'
  )
}
function labReport(r, within) {
  let a = r.tests.filter((x) => within(x.d)),
    scores = labNames.map((n, k) => {
      let rows = a.filter((x) => x.probs?.[k]),
        p = rows.map((x) => x.probs[k])
      let hits = rows.filter((x, j) => topIndex(p[j]) === x.i).length
      return [
        n,
        k === 5 ? '合计' : pct(r.mix[k]),
        hits,
        rate(hits, p.length),
        p.length
          ? avg(
              p.map((v, j) => v.reduce((s, x, i) => s + (x - Number(rows[j].i === i)) ** 2, 0)),
            ).toFixed(4)
          : '—',
        p.length ? avg(p.map((v, j) => -Math.log(Math.max(v[rows[j].i], 1e-12)))).toFixed(4) : '—',
      ]
    })
  return (
    metric([
      ['训练期样本', r.fit],
      ['筛选后验证场次', a.length],
      ['独立统计模型', 4],
      ['综合修正', r.enabled ? '启用' : '观察'],
    ]) +
    '<h3>留出期胜平负表现</h3>' +
    tabulate(['模型', '组合权重', '命中', '准确率', '布里尔分数', '对数损失'], scores) +
    '<p>后两项越低越好。权重在选择期确定，不随本页筛选变化。加权组合通过验证后才可占主预测方向分布的 25%。</p><div class="box">按比赛日从早到晚分为预热、权重选择、留出验证三段。验证从 ' +
    r.cut +
    ' 开始。同一天的所有预测完成后才更新 Elo、低比分参数和逻辑回归。赔率基准使用开奖接口中的胜平负指数，具体记录时刻未知。这里无法回测完整伤停、首发及五玩法组合。</div><h3>模型原理</h3><p>泊松按近期同主客进失球估算得分强度。Dixon–Coles 对四种低比分进行修正。Elo 使用球队动态评分。多项逻辑回归按日学习实力差、攻防表现、休息时间和积分状态。四个统计模型均不读取本场赔率。</p>'
  )
}
function diagnostic(rows) {
  const a = rows.filter((r) => r.models?.length === 6)
  if (!a.length)
    return '<div class="box">等待 6.0 首批赛前快照完成结算。旧记录保留，不补造历史模型结果。</div>'
  const detail = a.map((x) => {
    let before = topIndex(x.p),
      after = x.end ? topIndex(x.end) : before,
      notes = []
    if (before !== x.i && x.p[before] >= 0.6) notes.push('高概率未中')
    if (after !== before)
      notes.push(after === x.i ? '末次修正命中' : before === x.i ? '末次转向失准' : '倾向变化')
    if (x.xi && x.endXi && JSON.stringify(x.xi) !== JSON.stringify(x.endXi))
      notes.push('首发信息变化')
    if (x.shift != null && x.endShift != null && x.shift !== x.endShift) notes.push('阵容权重变化')
    return [
      x.day,
      esc(x.h) + ' vs ' + esc(x.a),
      labels[before] + ' ' + pct(x.p[before]),
      labels[after],
      x.ft,
      notes.join(' · ') || (before === x.i ? '命中' : '未中'),
    ]
  })
  return (
    '<h3>模型逐场跟踪</h3>' +
    tabulate(
      ['模型', '首个快照命中', '命中率'],
      labNames.map((n, k) => {
        let hits = a.filter((x) => topIndex(x.models[k]) === x.i).length
        return [n, hits, rate(hits, a.length)]
      }),
    ) +
    '<h3>复盘标记</h3><small>记录可观察到的变化，不能由此断定失误原因。</small>' +
    tabulate(['销售日', '比赛', '最初', '末次', '赛果', '标记'], detail)
  )
}
function riskScreen() {
  const a = data.rows
    .filter((m) => m.start > bj(Date.now()).slice(0, 16))
    .map((m) => [m, labRisk(m)])
    .filter((x) => x[1])
    .sort((a, b) => Number(b[1].flag) - Number(a[1].flag) || b[1].gap - a[1].gap)
  return (
    metric([
      ['可比较', a.length],
      ['冷门观察', a.filter((x) => x[1].flag).length],
      ['方向分歧 ≥ 2', a.filter((x) => x[1].votes >= 2).length],
      ['基准 ≥ 60%', a.filter((x) => x[1].market >= 0.6).length],
    ]) +
    '<p>当赔率基准首选概率至少 50%，四个统计模型中有至少两个方向不同，且该选项的平均概率低于基准至少 10 个百分点时标记观察。这个阈值用于筛查分歧，不代表爆冷概率。</p>' +
    tabulate(
      ['赛事', '对阵', '基准首选', '模型均值', '方向分歧', '状态'],
      a.map(([m, x]) => [
        esc(m.no),
        '<button class="flat picked" data-match="' +
          m.id +
          '">' +
          esc(m.h) +
          ' vs ' +
          esc(m.a) +
          '</button>',
        labels[x.k] + ' ' + pct(x.market),
        pct(x.market - x.gap),
        x.votes + ' / 4',
        x.flag ? '<span class="warn">冷门观察</span>' : '常规',
      ]),
    )
  )
}
function showMode(mode) {
  reviewMode = mode
  reviewLeague = ''
  openReview()
  window.scrollTo(0, 0)
}
$('labNav').onclick = () => showMode(5)
$('watchNav').onclick = () => showMode(4)
$('riskNav').onclick = () => showMode(6)
$('postNav').onclick = () => showMode(2)
$('rev').onclick = () => showMode(0)
$('setup').onclick = async () => {
  let status = await fetch('/api/health')
    .then((r) => r.json())
    .catch(() => null)
  show(
    '<h2>运行与设置</h2><p>本地服务　' +
      (status ? 'v' + esc(status.version) : '未连接') +
      '</p><div class="box">同步周期　' +
      (status?.interval || '—') +
      ' 分钟<br>上次完成　' +
      (status?.last ? bj(status.last) : '尚未完成') +
      '<br>当前赛程　' +
      (status?.rows || 0) +
      ' 场<br>' +
      esc(status?.warning || '') +
      '</div><p>端口、数据库目录、访问口令与同步周期在服务端环境变量中配置，详见部署说明。仅作模拟，不连接支付。</p><button id="resync" class="refresh">重新读取页面数据</button>',
  )
  $('resync').onclick = () => {
    $('modal').close()
    sync()
  }
}
let clubId = 0
function clubDirectory(list) {
  if (!list?.length) return '<p>还没有已完赛的球队记录。</p>'
  const current = new Set(data.rows.flatMap((m) => [+m.hid, +m.aid]))
  const ordered = list.slice().sort((a, b) => Number(current.has(b.id)) - Number(current.has(a.id)))
  const t = ordered.find((x) => x.id === clubId) || ordered[0]
  const options = ordered
    .map(
      (x) =>
        '<option value="' +
        x.id +
        '" ' +
        (x === t ? 'selected' : '') +
        '>' +
        (current.has(x.id) ? '在列 · ' : '') +
        esc(x.name) +
        ' · ' +
        esc(x.league || '') +
        ' · ' +
        x.elo +
        '</option>',
    )
    .join('')
  return (
    '<h3>球队档案 · ' +
    list.length +
    ' 队</h3><div class="clubfind"><input type="search" id="clubQuery" placeholder="搜索队名或赛事" aria-label="搜索队名或赛事"><select id="clubSelect" aria-label="选择球队">' +
    options +
    '</select><button id="clubGo" class="refresh">查看</button></div><p class="muted">当前赛程球队优先，其余按 Elo 排序。仅统计已收录的体彩比赛，初始分 1500，跨联赛比较有局限。</p><h3>' +
    esc(t.name) +
    '　<small>最近参赛 · ' +
    esc(t.league || '—') +
    '</small></h3>' +
    metric([
      ['Elo', t.elo],
      ['已收录', t.total[0] + ' 场'],
      ['近况积分', 3 * t.recent[1] + t.recent[2] + ' / ' + t.recent[0] * 3],
      ['近况净胜球', t.recent[4] - t.recent[5]],
    ]) +
    tabulate(
      ['范围', '场次', '胜', '平', '负', '进球', '失球'],
      [
        ['全部', ...t.total],
        ['主场', ...t.home],
        ['客场', ...t.away],
        ['近 ' + t.recent[0] + ' 场', ...t.recent],
      ],
    ) +
    '<h3>最近比赛 · 赛后评分</h3>' +
    plot(
      t.games
        .slice()
        .reverse()
        .map((g) => ({ d: g.d, v: [g.elo] })),
      ['Elo'],
    ) +
    tabulate(
      ['日期', '场地', '对手', '本队比分', '赛后 Elo'],
      t.games.map((g) => [
        g.d,
        g.home ? '主' : '客',
        esc(g.opponent || '—'),
        g.gf + ' ∶ ' + g.ga,
        g.elo,
      ]),
    )
  )
}
function validation(rows, key) {
  const a = rows.map((x) => {
    let p = key ? x.calibrated : x.probs[5]
    return {
      conf: Math.max(...p),
      hit: Number(topIndex(p) === x.i),
      b: p.reduce((s, v, i) => s + (v - Number(i === x.i)) ** 2, 0),
      nll: -Math.log(Math.max(p[x.i], 1e-12)),
    }
  })
  const bins = [0, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((v, i, edges) => {
    const end = edges[i + 1] || 1,
      b = a.filter((x) => x.conf >= v && (x.conf < end || end === 1))
    return {
      label: Math.round(v * 100) + '–' + Math.round(end * 100) + '%',
      n: b.length,
      c: avg(b.map((x) => x.conf)),
      h: avg(b.map((x) => x.hit)),
    }
  })
  return {
    b: avg(a.map((x) => x.b)),
    log: avg(a.map((x) => x.nll)),
    ece: bins.reduce((s, x) => s + x.n * Math.abs(x.c - x.h), 0) / (a.length || 1),
    bins,
  }
}
function calibrationView(r, within) {
  const rows = r.tests.filter((x) => within(x.d) && x.calibrated)
  if (!rows.length) return '<p>所选日期内没有校准检验样本。</p>'
  const a = validation(rows, false),
    b = validation(rows, true)
  return (
    '<h3>胜平负 · 概率校准检验</h3>' +
    metric([
      ['留出场次', rows.length],
      ['温度参数', r.temp.toFixed(2)],
      ['原校准误差', pct(a.ece)],
      ['调整后误差', pct(b.ece)],
    ]) +
    '<p>用 ' +
    r.fit +
    ' 场训练段比赛选择温度参数，再从 ' +
    r.cut +
    ' 起检验。参数低于 1 会放大概率差异，高于 1 会缩小差异。排序不变，未用于锁单。</p>' +
    tabulate(
      ['加权组合', '布里尔分数', '对数损失', '校准误差'],
      [a, b].map((x, i) => [
        i ? '温度校准后' : '原概率',
        x.b.toFixed(5),
        x.log.toFixed(5),
        pct(x.ece),
      ]),
    ) +
    '<p class="muted">三项指标越低越好。校准误差按分组场次加权，衡量最高预测概率和实际命中率的差距。历史赔率采集时刻不详。</p>' +
    ['原概率', '校准后']
      .map(
        (name, i) =>
          '<h3>' +
          name +
          ' · 按最高概率分组</h3>' +
          tabulate(
            ['区间', '场次', '平均概率', '命中率', '预测减实际'],
            [a, b][i].bins
              .filter((x) => x.n)
              .map((x) => [
                x.label,
                x.n,
                pct(x.c),
                pct(x.h),
                ((x.c - x.h) * 100).toFixed(1) + ' 个百分点',
              ]),
          ),
      )
      .join('')
  )
}
function longRun(books, labels, within) {
  const selected = Object.values(books[strategy])
    .filter((t) => within(t.day))
    .sort((a, b) => a.day.localeCompare(b.day))
  const settled = selected.filter((t) => t.net != null),
    s = totals(selected)
  const nav =
    '<h3>长期模拟表现</h3><select id="longSelect" aria-label="模拟策略">' +
    labels
      .map(
        (v, i) =>
          '<option value="' +
          i +
          '" ' +
          (i === strategy ? 'selected' : '') +
          '>' +
          esc(v) +
          '</option>',
      )
      .join('') +
    '</select><p>以销售日归档，只计已结算组合。当前待结算 ' +
    s.pending +
    ' 组。</p>'
  if (!settled.length)
    return (
      nav +
      '<div class="box">暂无已结算样本。累计满 30 组后显示滚动收益率，不用历史赔率补填。</div>'
    )
  const rolling = settled
    .slice(29)
    .map((t, j) => ({ d: t.day, v: [100 * totals(settled.slice(j, j + 30)).roi] }))
  const months = [...new Set(settled.map((t) => t.day.slice(0, 7)))].reverse()
  return (
    nav +
    metric([
      ['已结算', s.done + ' 组'],
      ['累计盈亏', money(s.net)],
      ['收益率', pct(s.roi)],
      ['最大回撤', s.draw.toFixed(2)],
    ]) +
    '<h3>滚动 30 组收益率</h3>' +
    (rolling.length > 1
      ? plot(rolling, ['收益率（%）'])
      : rolling.length
        ? '首个窗口 ' + pct(s.roi)
        : '还需 ' + (30 - s.done) + ' 组结算。') +
    '<h3>按月核对</h3>' +
    tabulate(
      ['月份', '组数', '投入', '返还', '净盈亏', '收益率', '最长连亏'],
      months.map((m) => {
        const x = totals(settled.filter((t) => t.day.startsWith(m)))
        return [
          m,
          x.done,
          x.stake.toFixed(2),
          (x.net + x.stake).toFixed(2),
          money(x.net),
          pct(x.roi),
          x.losses,
        ]
      }),
    ) +
    '<p class="muted">收益率为净盈亏除以投入，回撤按累计盈亏从高点下跌的最大金额计算。各策略可能选中相同比赛，不能视为独立样本。</p>'
  )
}
let timeGame = 0,
  timingBusy = false
async function refreshTiming() {
  if (timingBusy || reviewMode !== 10 || $('review').hidden || !reviewData || document.hidden)
    return
  timingBusy = true
  try {
    const r = await fetch('/api/timing', { cache: 'no-store', signal: AbortSignal.timeout(12000) })
    if (!r.ok) throw Error()
    const info = await r.json()
    if (reviewMode === 10 && !$('review').hidden && info.now >= reviewData.timing.now) {
      reviewData.timing = info
      if (document.activeElement !== $('timeGame')) reviewPaint()
    }
  } catch {
    if ($('timingStamp')) $('timingStamp').textContent = '更新失败，保留上次记录。'
  } finally {
    timingBusy = false
  }
}
function timingView(report, within) {
  if (!report) return '<p>请重启 6.3 版本服务。</p>'
  const { now, minutes, games } = report
  const rows = games.filter((g) => within(g.start.slice(0, 10)))
  const played = rows.filter((g) => g.ft),
    paired = played.filter((g) => g.points.every((x) => x?.p))
  const live = rows.filter((g) => g.kick > now),
    past = rows.filter((g) => g.kick <= now).reverse()
  const ordered = live.concat(past)
  const stats = minutes.map((m, j) => {
    const choices = paired.map((g) => ({ p: g.points[j].p, i: g.i }))
    const hits = choices.filter((x) => topIndex(x.p) === x.i).length
    const brier = avg(
      choices.map((x) => x.p.reduce((sum, v, k) => sum + (v - Number(k === x.i)) ** 2, 0)),
    )
    const switches = paired.filter(
      (g) => topIndex(g.points[j].p) !== topIndex(g.points[0].p),
    ).length
    return [
      m + ' 分钟',
      played.filter((g) => g.points[j]?.p).length + ' / ' + played.length,
      choices.length ? hits + ' / ' + choices.length : '—',
      rate(hits, choices.length),
      choices.length ? brier.toFixed(4) : '—',
      j ? rate(switches, choices.length) : '基准',
    ]
  })
  const header =
    '<h3>开赛前四个时点　<small id="timingStamp">更新于 ' +
    timeCN(now) +
    '</small></h3>' +
    metric([
      ['未开赛', live.length],
      ['已出赛果', played.length],
      ['四点齐全且完赛', paired.length],
      ['完赛但缺记录', played.length - paired.length],
    ])
  const summary =
    '<h3>同场检验 · 胜平负</h3><p class="muted">覆盖数按全部有效完赛统计。其余指标只比较四个时点都有预测的同一批比赛，倾向改变率与赛前 120 分钟比较。布里尔分数越低越好。</p>' +
    tabulate(
      ['距开赛', '覆盖 / 已完赛', '命中 / 同场', '命中率', '布里尔分数', '倾向改变率'],
      stats,
    ) +
    (paired.length < 30 ? '<p class="muted">完整样本不足 30 场，暂不判断哪个时点更好。</p>' : '')
  if (!ordered.length) return header + '<p>当前区间暂无赛前快照。</p>' + summary
  const g = ordered.find((v) => v.id === timeGame) || ordered[0]
  const lineup = (x) =>
    x.xi.every(Boolean) ? '双方齐全' : x.xi[0] ? '仅主队' : x.xi[1] ? '仅客队' : '未获取'
  const name = (x) => esc(x.h) + ' vs ' + esc(x.a)
  const status = (x) => (x.void ? '无效' : x.ft || (x.kick <= now ? '待赛果' : '未开赛'))
  const menu =
    '<label for="timeGame">比赛　</label><select id="timeGame">' +
    ordered
      .map(
        (x) =>
          '<option value="' +
          x.id +
          '" ' +
          (g === x ? 'selected' : '') +
          '>' +
          x.start.slice(5) +
          ' · ' +
          name(x) +
          ' · ' +
          status(x) +
          '</option>',
      )
      .join('') +
    '</select>'
  const points = g.points.filter((x) => x?.p)
  const flips = points.slice(1).filter((x, j) => topIndex(x.p) !== topIndex(points[j].p)).length
  const swing = Math.max(
    ...[0, 1, 2].map(
      (k) => Math.max(...points.map((x) => x.p[k])) - Math.min(...points.map((x) => x.p[k])),
    ),
  )
  const detail = tabulate(
    [
      '距开赛',
      '截止 / 采集',
      '胜平负 SP',
      '预测概率 · 胜 / 平 / 负',
      '倾向',
      '首发',
      '相对上次有效记录',
    ],
    minutes.map((m, j) => {
      const x = g.points[j],
        cut = timeCN(g.kick - m * 60000).slice(5, 16)
      if (!x?.p) return [m + ' 分钟', cut, x?.pending ? '待到点' : '缺少快照', '—', '—', '—', '—']
      const k = topIndex(x.p)
      return [
        m + ' 分钟',
        cut + '<br><small>' + timeCN(x.at).slice(5) + '</small>',
        x.od?.map((n) => n.toFixed(2)).join(' / ') || '缺报价',
        x.p.map(pct).join(' / '),
        labels[k] + (g.ft ? (k === g.i ? ' · 命中' : ' · 未中') : ''),
        lineup(x),
        x.notes.join(' · ') || (points[0] === x ? '首次记录' : '未触发提醒'),
      ]
    }),
  )
  const note =
    points.length < 2
      ? '待积累至少两个时点'
      : points.length +
        ' 个有效时点 · 倾向改变 ' +
        flips +
        ' 次 · 单项概率最大振幅 ' +
        (swing * 100).toFixed(1) +
        ' 个百分点'
  return (
    header +
    menu +
    '<div class="brief"><b>' +
    name(g) +
    '</b>　' +
    esc(g.l || '') +
    '　' +
    g.start +
    '　' +
    status(g) +
    '<br>' +
    note +
    '</div>' +
    detail +
    '<p class="muted">北京时间，按开球日筛选。每个时点只取截止前 10 分钟内最近保存的快照，赔率采集也须在窗口内。缺失不补填。首发表示当时已取得的完整名单，变化按球员 ID 比较。仅供复盘，不修改锁定组合。</p>' +
    summary
  )
}
function screenSummary(s) {
  if (!s || s.day !== today()) return '<p class="muted">等待今日筛选记录。</p>'
  const count = s.decisions.filter((x) => x.locked).length
  return (
    '<div class="capline"><span>今日已锁定 <b>' +
    count +
    ' 组</b>　模拟投入 <b>¥' +
    s.used +
    ' / ' +
    s.policy.daily +
    '</b></span><progress max="' +
    (s.policy.daily || 1) +
    '" value="' +
    s.used +
    '" aria-label="今日模拟额度"></progress><button class="refresh" id="screenOpen">查看选场依据 ›</button></div>'
  )
}
function screeningView(s, names) {
  if (!s || s.day !== today()) return '<div class="box">等待服务取得今天的有效赛程后筛选。</div>'
  const d = s.decisions,
    n = d.filter((x) => x.locked).length
  const status = (x) => (x.locked ? '已锁定' : esc(x.reason || '未入选'))
  const m = s.matches
    .slice()
    .sort(
      (a, b) =>
        b.uses - a.uses || a.reasons.length - b.reasons.length || a.start.localeCompare(b.start),
    )
  return (
    '<h3>今日选场与额度　<small>' +
    timeCN(s.at) +
    ' 同步</small></h3>' +
    (Date.now() - s.at > 600000 ? '<p class="warn">记录已超过 10 分钟，仅供回看。</p>' : '') +
    (s.policy.error ? '<p class="warn">' + esc(s.policy.error) + '</p>' : '') +
    metric([
      ['模拟投入', '¥' + s.used + ' / ' + s.policy.daily],
      ['已锁定', n + ' 组'],
      ['同场上限', s.policy.perMatch + ' 组'],
      ['基础筛选通过', m.filter((x) => !x.reasons.length).length + ' / ' + m.length],
    ]) +
    '<h3>各策略决定</h3><p class="muted">按表中顺序分配剩余额度，已锁定组合优先保留。每组模拟 2 元。低于本策略门槛时跳过，下一轮再检查。概率门槛是筛选规则，未验证能提高收益。</p>' +
    tabulate(
      ['策略', '概率门槛', '组合估计', '结果'],
      d.map((x, i) => [
        esc(names[i]),
        pct(x.floor),
        x.chance == null ? '—' : pct(x.chance),
        status(x),
      ]),
    ) +
    '<p class="muted">两场概率按独立假设相乘。比分、总进球等玩法即使过筛，组合命中概率仍可能很低。各策略分别记账，共用每日额度。</p>' +
    '<h3>按比赛核对</h3><p class="muted">只看今天的销售场次。以下为最近一次筛选，已锁定时的条件可能不同。距开赛 10 分钟内停止新增，45 分钟内需双方首发齐全。半小时内胜平负隐含概率变化达 5 个百分点或触发冷门观察时暂停新增。</p>' +
    (m.length
      ? tabulate(
          ['开球', '对阵', '已用组数', '当前状态'],
          m.map((x) => [
            esc(x.start.slice(5)),
            esc(x.h) + ' vs ' + esc(x.a),
            x.uses + ' / ' + s.policy.perMatch,
            x.reasons.length
              ? x.reasons.map(esc).join(' · ')
              : x.uses >= s.policy.perMatch
                ? '同场额度已满'
                : '通过基础筛选',
          ]),
        )
      : '<div class="box">今天暂无销售场次。</div>')
  )
}
function monitorBadge(s) {
  if (!s) return ''
  const a = s.alerts.concat(s.quality.alerts)
  return (
    '<button id="healthOpen" class="flat ' +
    (a.length ? 'warn' : 'picked') +
    '">数据监控　' +
    (s.working
      ? '同步中'
      : a.length
        ? esc(a[0]) + (a.length > 1 ? ' 等 ' + a.length + ' 项' : '')
        : '查看数据覆盖') +
    ' ›</button>'
  )
}
function monitorView(s) {
  if (!s) return '<p>尚未取得监控信息。</p>'
  const { quality: q, rows, alerts, failures: f } = s
  const stamp = (t) => (t ? timeCN(t).slice(5) : '未取得')
  const count = (fn) => rows.filter(fn).length
  const sources = [
    [
      '体彩赛程与赔率',
      s.good ? '已刷新' : f.schedule ? '请求异常 · 暂停新增' : '待刷新 · 暂停新增',
      stamp(s.oddsAt),
    ],
    [
      '体彩赛果',
      f.results ? '请求异常' : s.late ? '同步超时' : s.history ? '已刷新' : '等待同步',
      stamp(s.history),
    ],
    [
      '伤停资料',
      '双方资料齐全 ' + count((x) => x.inj === 2) + ' / ' + rows.length,
      '请求失败 ' + count((x) => x.injError) + ' 场',
    ],
    [
      '首发名单',
      '临场双方齐全 ' + count((x) => x.close && x.xi === 2) + ' / ' + count((x) => x.close),
      '请求失败 ' + count((x) => x.lineError) + ' 场',
    ],
  ]
  const list = [...new Set([...alerts, ...q.alerts, s.warning].filter(Boolean))]
  const windows = [q.recent, q.previous].flatMap((x, i) =>
    x
      ? [
          [
            i ? '此前 30 场' : '近 ' + x.n + ' 场',
            x.from.slice(0, 10) + ' 至 ' + x.to.slice(0, 10),
            rate(x.model.hits, x.n),
            rate(x.base.hits, x.n),
            x.model.brier.toFixed(4),
            x.base.brier.toFixed(4),
          ],
        ]
      : [],
  )
  return (
    '<h3>数据监控　<small id="monitorStamp">' +
    timeCN(s.now) +
    (s.working ? ' · 正在同步' : '') +
    '</small></h3>' +
    (list.length ? '<p class="warn">' + list.map(esc).join('　·　') + '</p>' : '') +
    metric([
      ['未开赛', rows.length + ' 场'],
      ['胜平负报价齐全', count((x) => x.quote) + ' 场'],
      ['伤停资料不全', count((x) => x.inj < 2) + ' 场'],
      ['45 分钟内缺首发', count((x) => x.close && x.xi < 2) + ' 场'],
    ]) +
    sourceChecks(s) +
    tabulate(['来源', '状态', '最近成功时间 / 请求异常'], sources) +
    '<h3>赛前预测表现 · 胜平负</h3><p>已有 ' +
    q.n +
    ' 场可对照。' +
    (q.previous
      ? q.alerts.length
        ? '已触发下降提醒。'
        : '未触发下降提醒。'
      : '还需 ' + (60 - q.n) + ' 场才能比较两个窗口。') +
    '</p>' +
    (windows.length
      ? tabulate(
          ['样本', '开球日期', '模型命中率', '赔率命中率', '模型布里尔分数', '赔率布里尔分数'],
          windows,
        )
      : '') +
    '<p class="muted">按开球时间倒序，使用本机首次预测和同期去水赔率均完整的有效完赛。最近 30 场较此前 30 场少命中至少 3 场，或布里尔分数升高至少 0.03 时提醒。样本波动可能产生误报，不自动改权重。</p>' +
    '<h3>逐场核对</h3><p class="muted">本机超过 10 分钟未刷新或接口失败时暂停新增。源站报价 6 小时未变仅作提示。名单数字表示有资料的球队数，空名单不能证明全员健康。首发仅在临近开赛 45 分钟内检查完整性。</p>' +
    (rows.length
      ? tabulate(
          ['开球', '对阵', '源站变价', '伤停', '首发', '核对项'],
          rows.map((x) => [
            x.start.slice(5),
            esc(x.h) + ' vs ' + esc(x.a),
            stamp(x.changed),
            x.inj + ' / 2',
            x.xi + ' / 2',
            x.flags.map(esc).join(' · ') || '—',
          ]),
        )
      : '<p>当前没有可核对的未开赛场次。</p>')
  )
}
async function refreshMonitor() {
  if (reviewMode !== 12 || !reviewData || $('review').hidden || document.hidden) return
  try {
    const r = await fetch('/api/monitor', { cache: 'no-store', signal: AbortSignal.timeout(10000) })
    if (!r.ok) throw Error()
    const state = await r.json()
    if (reviewMode === 12 && !$('review').hidden && state.now >= (reviewData.monitor?.now || 0)) {
      reviewData.monitor = state
      reviewPaint()
    }
  } catch {
    if ($('monitorStamp')) $('monitorStamp').textContent = '监控刷新失败，以下为上次记录。'
  }
}
function salesSummary(s) {
  if (!s) return ''
  const rows = s.rows.filter((m) => m.day === today())
  return (
    '<button id="saleOpen" class="flat picked">' +
    (s.good ? '今日过关开放 ' : '上次记录 · 今日过关 ') +
    rows.filter((m) => m.pass?.length).length +
    ' / ' +
    rows.length +
    ' 场　查看销售状态 ›</button>'
  )
}
function salesView(s) {
  if (!s) return '<p>等待首次同步。</p>'
  const rows = s.rows
    .slice()
    .sort(
      (a, b) =>
        Number(b.day === today()) - Number(a.day === today()) || a.start.localeCompare(b.start),
    )
  const current = rows.filter((m) => m.day === today())
  const count = (a, k) => a.filter((m) => m.pass?.includes(k)).length
  return (
    '<h3>销售状态　<small>采集于 ' +
    (s.oddsAt ? timeCN(s.oddsAt) : '—') +
    '</small></h3>' +
    (!s.good ? '<p class="warn">赛程未刷新，以下记录不能用于新增组合。</p>' : '') +
    metric([
      ['今日销售日', current.length + ' 场'],
      ['有过关玩法', current.filter((m) => m.pass?.length).length + ' 场'],
      ['胜平负单关', current.filter((m) => m.single?.includes('HAD')).length + ' 场'],
      ['其他销售日', rows.length - current.length + ' 场'],
    ]) +
    '<p>有赔率不代表当前开放。逐项核对玩法状态与单关、过关标记。今日按北京时间销售日统计，跨午夜比赛可能归属上一日。</p>' +
    tabulate(
      ['今日玩法', '胜平负', '让球胜平负', '比分', '总进球数', '半全场'],
      [
        ['过关场次', ...codes.map((k) => count(current, k))],
        ['单关场次', ...codes.map((k) => current.filter((m) => m.single?.includes(k)).length)],
      ],
    ) +
    '<h3>逐场核对</h3>' +
    (rows.length
      ? tabulate(
          ['销售日', '对阵 / 开球', ...names],
          rows.map((m) => [
            esc(m.day || '—'),
            esc(m.h) + ' vs ' + esc(m.a) + '<br><small>' + esc(m.start) + '</small>',
            ...codes.map((k) => salesText(m, k)),
          ]),
        )
      : '<p>未取得未开赛场次。</p>') +
    '<h3>开放场次数变化</h3><p class="muted">每个销售日首次记录以及场次数量改变时保存，最多显示最近 20 条。时间为本机观察时间，可能晚于实际变化。比赛开球后也会引起数量变化。</p>' +
    (s.events?.length
      ? tabulate(
          ['观察时间', '销售日', '未开赛', '可过关', '胜平负单关'],
          s.events.map((x) => [timeCN(x.at), esc(x.day), x.total, x.pass, x.single]),
        )
      : '<p>暂无记录。</p>') +
    '<details><summary>资格判断依据</summary><p>仅当 poolStatus 为 Selling 且 allUp 或 single 对应值为 1 时开放该项。bettingAllup 和 bettingSingle 不单独作为依据。字段缺失、重复或冲突时不推定开放。单关策略只使用胜平负。这里只显示数据源标记，实际销售以体彩为准。</p></details>'
  )
}
function sourceOverview(s) {
  if (!s?.providers) return ''
  const label =
    s.activeSource === 'licensed'
      ? '授权数据源'
      : s.activeSource === 'official'
        ? '中国体彩'
        : '暂无有效体彩赛程'
  const failed = s.providers.checks.find((x) => x.kind === 'schedule' && !x.ok)
  const title =
    '<div class="feedstate"><b>赛程与赔率 · ' +
    label +
    '</b><small>' +
    (failed
      ? (failed.source === 'official' ? '体彩' : '授权源') + ' · ' + esc(failed.error) + '　'
      : '') +
    (s.good ? '采集于 ' + timeCN(s.oddsAt) : s.working ? '正在同步' : '暂停新增体彩模拟组合') +
    '</small></div>'
  const link =
    '<button class="refresh" id="worldOpen">ESPN 独立预测与复盘 ›</button> <button class="refresh" id="simOpen">独立盈亏日历 ›</button>'
  return (
    title +
    link +
    (s.good
      ? ''
      : '<section class="refBoard" id="worldHome">' +
        worldPanel(s.independent, true) +
        '</section>')
  )
}
function sourceChecks(s) {
  const providers = s.providers
  if (!providers) return ''
  const kinds = { schedule: '赛程与赔率', results: '赛果', injuries: '伤停', lineups: '首发' }
  const rows = providers.order.flatMap((source) =>
    Object.entries(kinds).map(([key, name]) => {
      const x = providers.checks.find((item) => item.kind === key && item.source === source)
      return [
        source === 'official' ? '中国体彩' : '授权数据源',
        name,
        !x ? '尚未请求' : x.ok ? '正常' : esc(x.error),
        x ? timeCN(x.at) : '—',
        x?.retryAt > s.now ? timeCN(x.retryAt) : '—',
      ]
    }),
  )
  return (
    '<h3>7.3 数据源状态</h3><p class="muted">按接口分别切换，表中显示最近一次请求。冷却结束后在下一次同步时重试。备用源须由服务端配置。</p>' +
    tabulate(['来源', '接口', '最近结果', '检查时间', '暂停至'], rows) +
    (s.reference
      ? '<p>ESPN 独立模式 · 成功读取 ' +
        s.reference.success +
        ' / ' +
        s.reference.total +
        ' 个联赛日期，赛事 ' +
        s.reference.events.length +
        ' 场。</p>'
      : '')
  )
}
let selectedWorld = ''
function worldChance(p) {
  return p
    .map(
      (v, i) =>
        '<span class="' +
        (i === topIndex(p) ? 'worldBest' : '') +
        '">' +
        labels[i] +
        ' ' +
        pct(v) +
        '</span>',
    )
    .join(' ')
}
const goalLabel = (k) => (k === 7 ? '7+ 球' : k + ' 球')
function fixtureTable(rows) {
  return tabulate(
    ['开球 · 北京时间', '联赛 / 对阵', '胜平负概率', '首选比分', '总进球'],
    rows.map((e) => {
      const z = e.estimate
      return [
        esc(e.start.slice(5)),
        esc(e.league) +
          '<br><button class="flat picked" data-world="' +
          Number(e.id) +
          '">' +
          esc(e.h) +
          ' vs ' +
          esc(e.a) +
          '</button>',
        z ? worldChance(z.p) : '样本不足',
        z ? z.scores[0][0] + ' · ' + pct(z.scores[0][1]) : '—',
        z ? goalLabel(topIndex(z.totals)) : '—',
      ]
    }),
  )
}
function worldPanel(state, compact = false) {
  const board = state?.board
  const heading = '<h3>ESPN 独立预测 · 未来 24 小时</h3>'
  const activity = state?.busy
    ? '正在同步…'
    : state?.error
      ? 'ESPN 请求失败，等待重试'
      : '等待首次采集'
  if (!board || state.stale || Date.now() - board.at >= 600000)
    return heading + '<p>' + (board && !state.error ? '数据已过期，等待刷新' : activity) + '</p>'
  const rows = board.events.filter((e) => e.kick > Date.now())
  const info =
    '<p class="muted">' +
    timeCN(board.at) +
    ' · ' +
    board.success +
    ' / ' +
    board.total +
    ' 个联赛日期 · ' +
    rows.length +
    ' 场　' +
    (state.unavailable ? '部分比赛摘要未取得。' : '') +
    '仅做预测复盘，不计入体彩模拟账本。</p>'
  if (!rows.length) return heading + info + '<p>已读取的联赛暂无未来 24 小时比赛。</p>'
  if (compact) return heading + info + fixtureTable(rows)
  const e = rows.find((x) => x.id === selectedWorld) || rows[0]
  const z = e.estimate
  const select =
    '<select id="worldPick" aria-label="独立预测比赛">' +
    rows
      .map(
        (x) =>
          '<option value="' +
          Number(x.id) +
          '" ' +
          (x === e ? 'selected' : '') +
          '>' +
          esc(x.start.slice(5) + ' · ' + x.h + ' vs ' + x.a) +
          '</option>',
      )
      .join('') +
    '</select>'
  const detail = e.teams
    .map((t, j) => {
      const recent = t.recent.map(([x, y]) => x + ':' + y).join('　') || '暂无记录'
      const injuries = t.injuries?.map((x) => esc(x.name) + ' · ' + esc(x.status)).join('、')
      return (
        '<article><b>' +
        esc(j ? e.a : e.h) +
        '</b> <small>' +
        (j ? '客队' : '主队') +
        '</small><p>排名 ' +
        (t.rank == null ? '—' : esc(t.rank)) +
        '　场均积分 ' +
        (t.ppg == null ? '—' : t.ppg.toFixed(2)) +
        '　已赛 ' +
        t.played +
        '</p><p>近期比分（本队在前）<br>' +
        recent +
        '</p><p>首发 · ' +
        (t.xi ? t.xi.map(esc).join('、') : '未取得完整名单') +
        '</p><p>伤停 · ' +
        (injuries || (t.injuries ? '暂无记录' : '未提供')) +
        '</p></article>'
      )
    })
    .join('')
  const forecast = z
    ? '<div class="worldOdds">' +
      worldChance(z.p) +
      '</div><p>比分前三　' +
      z.scores.map(([score, p]) => score + ' · ' + pct(p)).join('　') +
      '</p>' +
      tabulate(
        z.totals.map((_, i) => goalLabel(i)),
        [z.totals.map(pct)],
      ) +
      simExplain(z) +
      '<p>使用信息　' +
      [
        z.standings ? '赛季积分' : '',
        z.form ? '近期进失球' : '',
        z.market ? '参考赔率权重 ' + pct(z.weight) : '',
      ]
        .filter(Boolean)
        .join(' · ') +
      '</p>'
    : '<p>资料不足，本场暂不预测。</p>'
  const first = e.first
    ? '<p class="muted">首次存档 ' +
      timeCN(e.first.at) +
      '　' +
      worldChance(e.first.p) +
      '　比分 ' +
      e.first.score +
      '　' +
      goalLabel(e.first.goals) +
      '</p>'
    : ''
  return (
    heading +
    info +
    select +
    forecast +
    first +
    '<p>参考赔率（胜 / 平 / 负）　' +
    (e.odds ? e.odds.map((n) => n.toFixed(2)).join(' / ') : '暂无') +
    '</p><div class="worldSides">' +
    detail +
    '</div><p class="muted">以泊松比分分布为基础，按可用的去水赔率调整。首发与伤停仅展示，未纳入概率。空名单不代表无人受伤。模型权重尚未经长期验证。</p>' +
    fixtureTable(rows)
  )
}
function worldHistory(r) {
  if (!r) return ''
  return (
    '<h3>独立复盘 · 首次赛前记录</h3>' +
    metric([
      ['已核验', r.n + ' 场'],
      ['胜平负命中', rate(r.hit, r.n)],
      ['首选比分命中', rate(r.exact, r.n)],
      ['总进球命中', rate(r.total, r.n)],
    ]) +
    '<p>待核验 ' +
    r.pending +
    ' 场　排除 ' +
    r.void +
    ' 场　布里尔分数 ' +
    (r.n ? r.brier.toFixed(4) : '—') +
    '</p>' +
    (r.waiting?.length
      ? '<details><summary>查看待核验记录（最近 100 场）</summary>' +
        tabulate(
          ['开球', '对阵', '首次记录', '原倾向', '首选比分', '总进球'],
          r.waiting.map((x) => [
            x.start,
            esc(x.h) + ' vs ' + esc(x.a),
            timeCN(x.at),
            labels[topIndex(x.p)],
            x.score,
            goalLabel(x.goals),
          ]),
        ) +
        '</details>'
      : '') +
    '<p class="muted">统计全部有效完赛，明细展示最近 100 场。总进球 7 球及以上合并，改期、取消不计命中率。</p>' +
    (r.n
      ? tabulate(
          ['开球', '对阵', '首次记录', '原倾向', '首选比分', '总进球', '实际', '胜平负'],
          r.recent.map((x) => [
            x.start,
            esc(x.h) + ' vs ' + esc(x.a),
            timeCN(x.at),
            labels[topIndex(x.p)],
            x.score,
            goalLabel(x.goals),
            x.ft,
            x.hit ? '命中' : '未中',
          ]),
        )
      : '<p>等待首批有效完赛。</p>')
  )
}
function openWorld(e) {
  selectedWorld = e.target.dataset.world || ''
  showMode(14)
}
let simDate = today()
function simExplain(z) {
  if (!z?.prior || !z.means) return '<p>球队资料不足，本场胜平负仅采用参考赔率去水后的概率。</p>'
  const k = topIndex(z.p)
  const change = 100 * (z.p[k] - z.prior[k])
  return (
    '<p>泊松模型预计主队和客队分别进 ' +
    z.means.map((x) => x.toFixed(2)).join('、') +
    ' 球。' +
    (z.market
      ? labels[k] +
        '从 ' +
        pct(z.prior[k]) +
        ' 调整到 ' +
        pct(z.p[k]) +
        '，参考赔率带来的变化为 ' +
        (change > 0 ? '+' : '') +
        change.toFixed(1) +
        ' 个百分点。'
      : '本场未使用赔率调整。') +
    '</p>'
  )
}
function simCard(t, reason) {
  if (!t)
    return (
      '<div class="box">' +
      esc(reason?.reason || '当天暂无独立模拟记录。') +
      (reason ? ' · 最后检查 ' + timeCN(reason.at) : '') +
      '</div>'
    )
  const result = t.void
    ? '场次无效 · 退回投入'
    : t.net == null
      ? '待核验'
      : (t.hit ? '命中' : '未中') + ' · 实际 ' + labels[t.actual] + ' ' + esc(t.ft)
  const compare =
    t.net == null || t.void
      ? ''
      : ['球队模型', '赔率基准']
          .map((name, j) => name + '首选' + labels[topIndex(j ? t.market : t.prior)])
          .join('，') +
        '。实际结果的原预测概率为 ' +
        pct(t.p[t.actual]) +
        '。' +
        (t.hit
          ? ''
          : topIndex(t.market) === t.actual
            ? '赔率基准命中，综合模型未中。'
            : topIndex(t.prior) === t.actual
              ? '球队模型命中，加入赔率后首选改变。'
              : '两个对照模型也未命中。')
  return (
    '<section class="simDetail"><div class="flex"><b>' +
    esc(t.h) +
    ' vs ' +
    esc(t.a) +
    '</b><span class="end">' +
    result +
    '</span></div><p>' +
    esc(t.league) +
    ' · ' +
    esc(t.start) +
    ' 开球　' +
    timeCN(t.at) +
    ' 锁定' +
    (t.snapshot
      ? '　首次存档 ' + timeCN(t.first) + '　模拟采用 ' + timeCN(t.snapshot) + ' 的预测'
      : '') +
    '</p><div class="worldOdds">' +
    worldChance(t.p) +
    '</div><p>' +
    t.count +
    ' 场达标，选中首选概率最高的一场。' +
    labels[t.i] +
    ' · 参考赔率 ' +
    t.odd.toFixed(2) +
    ' · 模拟投入 ' +
    t.stake.toFixed(2) +
    (t.net == null ? '' : ' · 返还 ' + t.paid.toFixed(2) + ' · 净额 ' + money(t.net)) +
    '</p>' +
    simExplain(t) +
    (compare ? '<p>' + compare + '</p>' : '') +
    '</section>'
  )
}
function simView(r) {
  if (!r?.simulation) return '<p>等待独立模拟数据。</p>'
  const { tickets, decisions } = r.simulation
  const month = simDate.slice(0, 7),
    start = new Date(month + '-01T00:00:00Z')
  const offset = (start.getUTCDay() + 6) % 7,
    count = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate()
  const valid = tickets.filter((t) => !t.void),
    all = totals(valid),
    m = totals(valid.filter((t) => t.day.startsWith(month)))
  const map = new Map(tickets.map((t) => [t.day, t]))
  const grid =
    [...'一二三四五六日'].map((v) => '<small>周' + v + '</small>').join('') +
    '<i></i>'.repeat(offset) +
    Array.from({ length: count }, (_, i) => {
      const d = month + '-' + String(i + 1).padStart(2, '0'),
        t = map.get(d)
      return (
        '<button data-simday="' +
        d +
        '" class="' +
        (d === simDate ? 'chosen ' : '') +
        (t && t.net != null ? tone(t.net) : '') +
        '">' +
        (i + 1) +
        (d === today() ? ' 今' : '') +
        '<b>' +
        (!t ? '·' : t.void ? '退回' : t.net == null ? '待核验' : money(t.net)) +
        '</b></button>'
      )
    }).join('')
  const compare = r.comparison?.[0]?.n
    ? tabulate(
        ['方法', '同场样本', '命中率', '布里尔分数'],
        r.comparison.map((x, i) => [
          ['综合预测', '球队泊松', '赔率基准'][i],
          x.n,
          rate(x.hits, x.n),
          x.brier.toFixed(4),
        ]),
      )
    : '<p>等待三种概率齐全的比赛完赛。</p>'
  return (
    '<h3>ESPN 独立模拟 · 虚拟单位</h3><p>每天最多 1 场，每场 2 单位。北京时间按锁定日归档，独立于体彩账本。未核验与退回场次不计入收益率。</p><div class="flex"><button data-simnav="-1" aria-label="上月">‹</button><b>' +
    month +
    '</b><button data-simnav="1" aria-label="下月">›</button><button data-simnav="0">今天</button></div>' +
    metric([
      ['本月已结投入', m.stake.toFixed(2)],
      ['本月返还', (m.stake + m.net).toFixed(2)],
      ['本月净额', money(m.net)],
      ['待核验', m.pending + ' 场'],
    ]) +
    '<div class="simGrid">' +
    grid +
    '</div><h3>' +
    simDate +
    ' · 当日复盘</h3>' +
    simCard(
      map.get(simDate),
      decisions.find((x) => x.day === simDate),
    ) +
    '<details><summary>筛选与记账规则</summary><p>每次同步从距开赛超过 15 分钟、本轮数据不足 10 分钟的未开赛场次中筛选。要求双方赛季积分与近期进失球、三项赔率齐全，最高概率至少 45%。首批达标即锁定，不换场、不追补。模拟返还按锁定时十进制赔率计算，规则未经长期验证。</p></details><h3>累计表现 · ' +
    all.done +
    ' 场已核验</h3>' +
    metric([
      ['命中率', rate(all.hits, all.done)],
      ['累计净额', money(all.net)],
      ['收益率', all.roi == null ? '—' : pct(all.roi)],
      ['最大回撤', all.draw.toFixed(2)],
    ]) +
    (all.points.length >= 2 ? plot(all.points, ['累计净额']) : '') +
    '<h3>同场模型对照</h3><p class="muted">统计全部具备三种赛前概率的已核验独立比赛，包括未模拟的场次。布里尔分数越低越好。</p>' +
    compare
  )
}
function navigateSim(e) {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.simday) simDate = b.dataset.simday
  else if (b.dataset.simnav != null) {
    const n = Number(b.dataset.simnav)
    const date = new Date(simDate.slice(0, 7) + '-01T00:00:00Z')
    date.setUTCMonth(date.getUTCMonth() + n)
    simDate = n ? date.toISOString().slice(0, 10) : today()
  } else return
  reviewPaint()
}
function simSummary(r) {
  if (!r?.simulation) return ''
  const ticket = r.simulation.tickets.find((t) => t.day === today())
  const decision = r.simulation.decisions.find((d) => d.day === today())
  const text = ticket
    ? esc(ticket.h) +
      ' vs ' +
      esc(ticket.a) +
      ' · ' +
      labels[ticket.i] +
      ' · ' +
      pct(ticket.p[ticket.i]) +
      ' · ' +
      (ticket.void ? '已退回' : ticket.net == null ? '待核验' : '净额 ' + money(ticket.net))
    : esc(decision?.reason || '等待首次筛选')
  return '<div class="simStrip"><b>ESPN 今日模拟</b>　' + text + '</div>'
}
let poolFilter = 'all'
function dynamicHome(r) {
  const pool = r?.simulation?.pool
  if (!pool) return '<button class="refresh" id="poolOpen">动态选场与每日复盘 ›</button>'
  const perf = r.simulation.performance
  const last = perf.days[0]
  const pending = pool.rows.filter((x) => x.notes?.length).length
  const stale = Date.now() - pool.at >= 600000 || pool.day !== today() || !pool.fresh
  const info = stale
    ? '等待刷新'
    : pool.locked
      ? '今日已锁定'
      : !pool.active
        ? '暂停模拟'
        : '继续观察'
  return (
    '<section class="poolHead"><div class="flex"><b>ESPN · 动态选场</b><small>' +
    timeCN(pool.at).slice(5, 16) +
    ' · ' +
    info +
    '</small><button class="end" id="poolOpen">逐场查看 ›</button></div><div class="poolStats">' +
    [
      ['本轮赛事', pool.rows.length],
      ['条件达标', pool.qualified],
      ['名单或倾向变化', pending],
      [last ? last.key.slice(5) + ' 首测命中' : '已核验', last ? last.hits + ' / ' + last.n : 0],
    ]
      .map(([label, v]) => '<div><small>' + label + '</small><strong>' + v + '</strong></div>')
      .join('') +
    '</div></section>'
  )
}
function poolView(r) {
  const sim = r?.simulation
  if (!sim?.performance) return '<p>等待独立预测同步。</p>'
  const { pool, performance: perf } = sim
  const table = (rows, label) =>
    tabulate(
      [label, '首次命中', '首测资料不全', '同场数', '同场首次', '同场末次', '倾向改变'],
      rows.map((x) => [
        esc(x.key),
        x.hits + ' / ' + x.n,
        x.missing,
        x.paired,
        rate(x.first, x.paired),
        rate(x.last, x.paired),
        x.flips,
      ]),
    )
  const recap =
    '<h3>每日复盘 · 北京时间开球日</h3><p class="muted">有效完赛按首次预测统计。资料不全指首次缺少赛季、近况或赔率任一项。同场仅比较同时有首次和 7.3 末次赛前记录的比赛。</p>' +
    (perf.days.length
      ? table(perf.days, '日期') + '<h3>联赛表现</h3>' + table(perf.leagues, '联赛')
      : '<p>等待首批完赛。已有待核验 ' + r.pending + ' 场。</p>') +
    '<h3>赛前时点对照</h3><p class="muted">各时点取截止前 10 分钟内最后一次采集，四点齐全且完赛才纳入。布里尔分数越小越好。</p>' +
    tabulate(
      ['距离开球', '同场数', '命中率', '布里尔分数'],
      perf.paired.map((x) => [
        x.m + ' 分钟',
        x.n,
        rate(x.hits, x.n),
        x.n ? (x.brier / x.n).toFixed(4) : '—',
      ]),
    )
  if (!pool) return recap
  const stale = Date.now() - pool.at >= 600000 || pool.day !== today() || !pool.fresh
  const filters = { all: '全部', ready: '达标', skip: '未达标', changed: '名单或倾向变化' }
  const rows = pool.rows
    .filter(
      (x) =>
        poolFilter === 'all' ||
        (poolFilter === 'ready'
          ? !x.reasons.length
          : poolFilter === 'skip'
            ? x.reasons.length
            : x.notes?.length),
    )
    .sort(
      (a, b) =>
        Number(b.locked) - Number(a.locked) ||
        a.reasons.length - b.reasons.length ||
        Math.max(...(b.p || [0])) - Math.max(...(a.p || [0])),
    )
  const line = (p) => (p ? labels[topIndex(p)] + ' ' + pct(Math.max(...p)) : '—')
  const prices = (a) => (a ? a.map((n) => Number(n).toFixed(2)).join(' / ') : '—')
  const header =
    '<h3>动态选场 · ' +
    timeCN(pool.at) +
    '</h3><p>' +
    (stale
      ? '上次记录已过期，等待同步。'
      : pool.locked
        ? '今日已经锁定，继续观察其他场次，不追加投入。'
        : pool.active
          ? '每次刷新重新评估，首批满足条件时锁定一场。'
          : '模拟已暂停，继续采集预测。') +
    '</p><p class="muted">距开球超过 15 分钟、未来 24 小时内，双方需有赛季和近况数据，三项报价齐全且首选概率达到 45%。变化按首次与本轮比较，概率差按本轮首选计算。</p><div class="poolTabs">' +
    Object.entries(filters)
      .map(
        ([k, v]) =>
          '<button data-pool="' +
          k +
          '" aria-pressed="' +
          (k === poolFilter) +
          '">' +
          v +
          '</button>',
      )
      .join('') +
    '</div>'
  return (
    header +
    (rows.length
      ? tabulate(
          [
            '开球 / 对阵',
            '首次倾向',
            '本轮倾向',
            '概率变化',
            '胜平负赔率 · 首次 → 本轮',
            '阵容与方向',
            '筛选结果',
          ],
          rows.map((x) => {
            const d = x.delta ? x.delta[topIndex(x.p)] * 100 : null
            const outcome = x.locked
              ? '已锁定'
              : x.reasons.length
                ? x.reasons.map(esc).join(' · ')
                : !pool.active
                  ? '模拟暂停'
                  : pool.locked
                    ? '达标 · 当日已锁定'
                    : '达标'
            return [
              esc(x.start.slice(5)) +
                ' · ' +
                esc(x.league) +
                '<br><button class="flat picked" data-world="' +
                Number(x.id) +
                '">' +
                esc(x.h) +
                ' vs ' +
                esc(x.a) +
                '</button>',
              line(x.firstP),
              line(x.p),
              d == null ? '—' : (d > 0 ? '+' : '') + d.toFixed(1) + ' 个百分点',
              prices(x.firstOdds) + '<br>→ ' + prices(x.odds),
              x.notes?.map(esc).join(' · ') || '—',
              outcome,
            ]
          }),
        )
      : '<p>该分类暂无比赛。</p>') +
    recap
  )
}
