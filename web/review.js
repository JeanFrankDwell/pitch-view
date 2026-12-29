let reviewData,
  reviewMode = 0,
  reviewDays = 0,
  reviewLeague = '',
  strategy = 0
const avg = (a) => (a.length ? a.reduce((v, n) => v + n, 0) / a.length : 0)
const topIndex = (a) => a.indexOf(Math.max(...a))
const rate = (n, d) => (d ? pct(n / d) : '—')
const metric = (items) =>
  '<div class="metrics">' +
  items.map(([k, v]) => '<div><small>' + k + '</small><strong>' + v + '</strong></div>').join('') +
  '</div>'
function tabulate(head, rows) {
  return (
    '<div class="overflow"><table><thead><tr>' +
    head.map((x) => '<th>' + x + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.map((a) => '<tr>' + a.map((x) => '<td>' + x + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>'
  )
}
function plot(points, legend) {
  if (points.length < 2)
    return '<p class="muted">已记录 ' + points.length + ' 个时间点，积累两个时间点后绘制曲线。</p>'
  let a = points.flatMap((x) => x.v),
    min = Math.min(...a),
    max = Math.max(...a)
  if (max === min) {
    min -= 0.1
    max += 0.1
  }
  const colors = ['#008971', '#d69739', '#4777cf']
  return (
    '<div class="curve"><small>' +
    legend
      .map(
        (l, j) =>
          '<b style="color:' + colors[j] + '">' + l + ' ' + points.at(-1).v[j].toFixed(2) + '</b>',
      )
      .join('　') +
    '</small><svg viewBox="0 0 600 128" role="img" aria-label="时间走势">' +
    [10, 60, 110]
      .map(
        (y) =>
          '<path d="M52 ' +
          y +
          'H595" stroke="#dbe4ea"/><text x="0" y="' +
          (y + 4) +
          '" fill="#718294" font-size="12">' +
          (max - ((y - 10) / 100) * (max - min)).toFixed(2) +
          '</text>',
      )
      .join('') +
    legend
      .map(
        (_, j) =>
          '<polyline fill="none" stroke="' +
          colors[j] +
          '" stroke-width="2.5" points="' +
          points
            .map(
              (p, i) =>
                52 +
                (i * 543) / (points.length - 1) +
                ',' +
                (110 - (100 * (p.v[j] - min)) / (max - min)),
            )
            .join(' ') +
          '"/>',
      )
      .join('') +
    '</svg><div class="flex muted">' +
    points[0].d +
    '<span class="end">' +
    points.at(-1).d +
    '</span></div></div>'
  )
}
function reportMatch(m, u) {
  let f = m.rating,
    trail = (m.trail || []).filter((x) => x.od.every((v) => +v > 0)),
    html = ''
  if (u.p) {
    let sorted = [...u.p].sort((a, b) => b - a)
    html =
      '<h3>赛前简报</h3><div class="box">' +
      labels[u.idx] +
      '估计概率 ' +
      pct(sorted[0]) +
      '，领先第二项 ' +
      ((sorted[0] - sorted[1]) * 100).toFixed(1) +
      ' 个百分点。' +
      (sorted[0] - sorted[1] < 0.1 ? '两项接近，方向不明确。' : '') +
      '其余结果合计 ' +
      pct(1 - sorted[0]) +
      '。' +
      (u.delta >= 3 ? '胜平负指数变化已触发提醒。' : '') +
      (m.squad?.sides.every((s) => s.xi) ? '两队首发已核验。' : '首发尚未全部确认。') +
      '</div>'
  }
  if (f) {
    html +=
      '<h3>球队实力与赛程</h3>' +
      tabulate(
        ['球队', 'Elo', '近 10 场积分', '同主客进 / 失', '距上场'],
        [f.home, f.away].map((s, i) => [
          esc(i ? m.a : m.h),
          s.n ? s.elo : '—',
          s.n ? s.points + ' / ' + Math.min(s.n, 10) + ' 场' : '—',
          s.venue ? s.goals + ' / ' + s.allowed + '（' + s.venue + ' 场）' : '—',
          s.rest == null ? '—' : s.rest + ' 天',
        ]),
      ) +
      '<small>仅统计体彩已开奖场次，同主客数据取近 20 场。' +
      (f.lab?.enabled ? '已启用组合修正。' : '额外组合修正处于观察期。') +
      '</small><p>近期交锋（以本场主队为先）　' +
      (f.head.map((g) => g.d + '　' + g.gf + '∶' + g.ga).join('　') || '样本内暂无交锋') +
      '</p>'
  }
  return (
    html +
    compare(m) +
    '<h3>胜平负 SP 走势</h3>' +
    plot(
      trail.map((x) => ({ d: bj(x.at).slice(5, 16), v: x.od.map(Number) })),
      ['主胜', '平', '客胜'],
    ) +
    '<small>从本机首次采集开始，按采集顺序排列，不代表官方开盘时间。</small>'
  )
}
function totals(a) {
  let done = a.filter((t) => t.net != null),
    stake = 0,
    net = 0,
    peak = 0,
    draw = 0,
    losses = 0,
    streak = 0,
    points = []
  for (let t of done) {
    net += t.net
    stake += t.stake
    peak = Math.max(net, peak)
    draw = Math.max(draw, peak - net)
    streak = t.net < 0 ? streak + 1 : 0
    losses = Math.max(streak, losses)
    points.push({ d: t.day, v: [net] })
  }
  return {
    done: done.length,
    pending: a.length - done.length,
    net,
    stake,
    draw,
    losses,
    roi: stake ? net / stake : null,
    points,
    hits: done.filter((t) => t.net > 0).length,
  }
}
function reviewPaint() {
  if (!reviewData) return
  let { report: r, labels: strategies, books, reviews, versions, snapshots, runs } = reviewData
  let content = '',
    within = (d) => !reviewDays || d >= bj(Date.now() - (reviewDays - 1) * 86400000).slice(0, 10)
  if (reviewMode === 16) {
    content = poolView(reviewData.independent)
  } else if (reviewMode === 15) {
    content = simView(reviewData.independent)
  } else if (reviewMode === 14) {
    content = worldPanel(reviewData.monitor?.independent) + worldHistory(reviewData.independent)
  } else if (reviewMode === 13) {
    content = salesView(reviewData.monitor)
  } else if (reviewMode === 12) {
    content = monitorView(reviewData.monitor)
  } else if (reviewMode === 11) {
    content = screeningView(reviewData.screening, strategies)
  } else if (reviewMode === 10) {
    content = timingView(reviewData.timing, within)
  } else if (reviewMode === 7) {
    content = clubDirectory(reviewData.profiles)
  } else if (reviewMode === 8) {
    content = calibrationView(r, within)
  } else if (reviewMode === 9) {
    content = longRun(books, strategies, within)
  } else if (reviewMode === 5) {
    content = labReport(r, within)
  } else if (reviewMode === 6) {
    content = riskScreen()
  } else if (reviewMode === 0) {
    let summary = books
      .map((b, i) => ({ ...totals(Object.values(b).filter((t) => within(t.day))), i }))
      .sort((a, b) => (b.roi ?? -2) - (a.roi ?? -2))
    let s = summary.find((x) => x.i === strategy)
    content =
      metric([
        ['已结算', s.done + ' 组'],
        ['累计盈亏', money(s.net)],
        ['最大回撤', s.draw.toFixed(2)],
        ['连续亏损', s.losses + ' 组'],
      ]) +
      '<h3>' +
      strategies[strategy] +
      ' · 累计模拟盈亏</h3>' +
      plot(s.points, ['元']) +
      '<h3>策略对比</h3><p class="muted">各策略单独记账，共用每日额度，每个策略每天最多一组 2 元。无符合条件的场次则跳过。点击策略查看曲线，未结算不计收益。</p>' +
      tabulate(
        ['策略', '结算 / 待结', '盈利组占比', '投入', '净盈亏', '收益率', '最大回撤'],
        summary.map((t) => [
          '<button class="flat ' +
            (t.i === strategy ? 'picked' : '') +
            '" data-strat="' +
            t.i +
            '">' +
            strategies[t.i] +
            '</button>',
          t.done + ' / ' + t.pending,
          rate(t.hits, t.done),
          t.stake,
          money(t.net),
          t.roi == null ? '—' : pct(t.roi),
          t.draw.toFixed(2),
        ]),
      ) +
      '<button id="toBook" class="refresh">查看该策略日历</button>'
  } else if (reviewMode === 1 || reviewMode === 2) {
    const hist = reviewMode === 1
    let src = hist ? r.tests : reviews.map((x) => ({ ...x, d: x.day })),
      filtered = src.filter((x) => within(x.d) && (!reviewLeague || x.l === reviewLeague)),
      k = hist ? 'challenger' : 'p'
    function score(a, key) {
      let b = a.filter((x) => x[key]),
        hits = b.filter((x) => topIndex(x[key]) === x.i).length
      return [
        b.length,
        hits,
        rate(hits, b.length),
        b.length
          ? avg(
              b.map((x) => x[key].reduce((s, p, i) => s + (p - Number(x.i === i)) ** 2, 0)),
            ).toFixed(4)
          : '—',
      ]
    }
    let stats = score(filtered, k)
    content =
      (hist
        ? '<p>历史区间 ' +
          r.from +
          ' 至 ' +
          r.to +
          '，共 ' +
          r.usable +
          ' 场可评估。先积累战绩，再用 ' +
          r.fit +
          ' 场选择权重。以下仅展示 ' +
          r.cut +
          ' 起的 ' +
          r.tests.length +
          ' 场留出样本。</p><p class="muted">采用开奖接口收录的胜平负指数，无法核实具体采集时刻。对照组使用去水概率，挑战组在此基础上按 0.20 固定权重加入 Elo、主客场净胜球和休息间隔。同日赛果不互用。历史没有完整赛前快照，不能验证五玩法模型或真实收益。</p>'
        : '<p>每场只取本机首次赛前预测，与实际赛果对比。已采集 ' +
          snapshots +
          ' 个赛前时间点。未出结果的场次暂不评分。</p>') +
      '<select id="leagueReport"><option value="">全部联赛</option>' +
      [...new Set(src.map((x) => x.l))]
        .sort()
        .map((l) => '<option>' + esc(l) + '</option>')
        .join('') +
      '</select>' +
      metric([
        ['样本', stats[0]],
        ['命中', stats[1]],
        ['准确率', stats[2]],
        ['布里尔分数', stats[3]],
      ]) +
      tabulate(
        ['模型', '场次', '命中', '准确率', '布里尔分数'],
        [
          [hist ? '市场基准' : '同期赔率', ...score(filtered, hist ? 'p' : 'base')],
          [hist ? '实力挑战组' : '赛前综合', ...stats],
          ...(hist ? [] : [['末次采集', ...score(filtered, 'end')]]),
        ],
      ) +
      '<small>布里尔分数取三项概率与实际结果的平方差之和再求平均，越低越好。</small><h3>概率校准</h3>' +
      tabulate(
        ['最高概率区间', '场次', '平均预测', '实际命中率'],
        [0, 0.4, 0.5, 0.6, 0.7, 0.8].map((v, i, all) => {
          let end = all[i + 1] || 1.01,
            b = filtered.filter((x) => Math.max(...x[k]) >= v && Math.max(...x[k]) < end)
          return [
            Math.round(v * 100) + '–' + Math.min(100, Math.round(end * 100)) + '%',
            b.length,
            b.length ? pct(avg(b.map((x) => Math.max(...x[k])))) : '—',
            score(b, k)[2],
          ]
        }),
      ) +
      '<h3>逐场复盘</h3>' +
      tabulate(
        ['日期', '联赛', '比赛', '倾向', '比分', '结果', '实际结果估计概率'],
        [...filtered]
          .sort((a, b) => b.d.localeCompare(a.d))
          .map((x) => [
            x.d,
            esc(x.l),
            esc(x.h) + ' vs ' + esc(x.a),
            labels[topIndex(x[k])] + ' ' + pct(Math.max(...x[k])),
            x.ft,
            topIndex(x[k]) === x.i ? '命中' : '未中 · 实际' + labels[x.i],
            pct(x[k][x.i]),
          ]),
      )
  } else if (reviewMode === 4) {
    let watch = data.rows
      .filter((m) => m.start > bj(Date.now()).slice(0, 16))
      .sort((a, b) => a.start.localeCompare(b.start))
    const alerts = watch.map((m) => {
      let a = m.trail || [],
        first = a[0],
        last = a.at(-1),
        notes = []
      let diff =
        first?.base && last?.base
          ? Math.max(...last.base.map((p, i) => Math.abs(p - first.base[i])))
          : null
      if (diff >= 0.03) notes.push('指数异动')
      if (first && last)
        for (let i of [0, 1]) {
          let side = i ? '客' : '主'
          if (last.xi?.[i] && !first.xi?.[i]) notes.push(side + '队首发公布')
          if (last.xi?.[i] && first.xi?.[i] && last.xi[i].some((id) => !first.xi[i].includes(id)))
            notes.push(side + '队首发变动')
          if (
            last.inj?.[i] &&
            first.inj?.[i] &&
            last.inj[i].some((id) => !first.inj[i].includes(id))
          )
            notes.push(side + '队新增伤停')
        }
      return {
        m,
        notes,
        row: [
          '<button class="flat picked" data-match="' +
            m.id +
            '">' +
            esc(m.h) +
            ' vs ' +
            esc(m.a) +
            '</button>',
          m.start.slice(5),
          a.length,
          first?.p ? labels[topIndex(first.p)] + ' ' + pct(Math.max(...first.p)) : '—',
          last?.p ? labels[topIndex(last.p)] + ' ' + pct(Math.max(...last.p)) : '—',
          diff == null ? '—' : pct(diff),
          notes.length ? notes.join(' · ') : a.length < 2 ? '待积累' : '未触发',
        ],
      }
    })
    content =
      '<button class="refresh" id="openTiming">对比开赛前 120 / 60 / 30 / 15 分钟 →</button>' +
      metric([
        ['未开赛', watch.length],
        ['触发提醒', alerts.filter((x) => x.notes.length).length],
        ['双方首发已出', watch.filter((m) => m.squad?.sides.every((s) => s.xi)).length],
        ['已采集快照', snapshots],
      ]) +
      '<p>相对首次采集，胜平负隐含概率任一项变化达到 3 个百分点，或出现首发变动、新增伤停时提示。点击对阵查看走势。' +
      (offline ? '当前为离线快照。' : '') +
      '</p>' +
      tabulate(
        ['对阵', '开球', '快照', '最初', '最新', '最大变化', '提醒'],
        alerts.sort((a, b) => b.notes.length - a.notes.length).map((x) => x.row),
      )
  } else {
    content =
      metric([
        ['历史赛果', r.played],
        ['预测快照', snapshots],
        ['已复盘', reviews.length],
        ['程序版本', '7.3'],
      ]) +
      '<h3>验证门槛</h3><p>选择期至少 300 场，验证期至少 200 场。加权组合须比赔率基准降低超过 0.001 的布里尔分数，且对数损失不增加，才会以 25% 的权重影响综合预测。当前' +
      (r.enabled ? '已启用' : '仅作观察') +
      '。每日记录保留当天首次评估，滚动样本可能重叠。</p>' +
      '<h3>每日模型记录</h3>' +
      tabulate(
        ['日期', '版本', '验证场次', '基准误差', '入选误差', '启用权重'],
        versions.map((x) => [
          x.day,
          x.version,
          x.n,
          x.base.toFixed(5),
          x.candidate.toFixed(5),
          x.active,
        ]),
      ) +
      '<h3>同步日志</h3>' +
      tabulate(
        ['北京时间', '运行结果'],
        runs.map((x) => [bj(x.at), esc(x.info)]),
      ) +
      '<small>SQLite 账本位于项目目录，每日首次同步后在 backups 文件夹生成备份。</small>'
  }
  if (reviewMode === 2)
    content =
      diagnostic(reviews.filter((x) => within(x.day) && (!reviewLeague || x.l === reviewLeague))) +
      content
  for (let [key, k] of [
    ['labNav', 5],
    ['watchNav', 4],
    ['riskNav', 6],
    ['postNav', 2],
  ])
    $(key).className = reviewMode === k || (k === 4 && reviewMode === 10) ? 'on' : ''
  $('rev').className = [0, 1, 3, 7, 8, 9, 11, 12, 13, 14, 15, 16].includes(reviewMode) ? 'on' : ''
  $('reportBody').innerHTML = content
  if (reviewMode === 14 && $('worldPick'))
    $('worldPick').onchange = (e) => {
      selectedWorld = e.target.value
      reviewPaint()
    }
  if (reviewMode === 4) $('openTiming').onclick = () => showMode(10)
  if (reviewMode === 10 && $('timeGame'))
    $('timeGame').onchange = (e) => {
      timeGame = +e.target.value
      reviewPaint()
    }
  if (reviewMode === 9)
    $('longSelect').onchange = (e) => {
      strategy = +e.target.value
      reviewPaint()
    }
  if (reviewMode === 7 && reviewData.profiles?.length) {
    const select = $('clubSelect'),
      query = $('clubQuery'),
      go = $('clubGo')
    go.onclick = () => {
      if (select.value) {
        clubId = +select.value
        reviewPaint()
      }
    }
    select.onchange = go.onclick
    query.oninput = () => {
      const key = query.value.trim().toLowerCase()
      let first = null
      for (const o of select.options) {
        o.hidden = !o.textContent.toLowerCase().includes(key)
        if (!o.hidden && !first) first = o
      }
      select.value = first?.value || ''
      go.disabled = !first
      go.textContent = first ? '查看' : '未匹配'
    }
    query.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) go.click()
    }
  }
  $('period').hidden = [3, 4, 6, 7, 11, 12, 13, 14, 15, 16].includes(reviewMode)
  if ($('leagueReport')) {
    $('leagueReport').value = reviewLeague
    $('leagueReport').onchange = (e) => {
      reviewLeague = e.target.value
      reviewPaint()
    }
  }
  if ($('toBook')) $('toBook').onclick = () => switchPage(true)
  for (let b of $('revTabs').children) b.className = +b.dataset.mode === reviewMode ? 'on' : ''
}
async function openReview() {
  $('games').hidden = $('calendar').hidden = true
  $('review').hidden = false
  for (let id of ['cal', 'all', 'fav']) $(id).className = ''
  $('rev').className = 'on'
  try {
    reviewData = await (await fetch('/api/review', { cache: 'no-store' })).json()
    reviewPaint()
  } catch {
    $('reportBody').textContent = '本地复盘数据暂不可用，请重启新版服务。'
  }
}
$('rev').onclick = openReview
$('revTabs').onclick = (e) => {
  if (e.target.dataset.mode != null) {
    reviewMode = +e.target.dataset.mode
    reviewLeague = ''
    reviewPaint()
  }
}
$('period').onchange = (e) => {
  reviewDays = +e.target.value
  reviewPaint()
}
$('reportBody').onclick = (e) => {
  if (reviewMode === 15) {
    navigateSim(e)
    return
  }
  if (e.target.dataset.pool) {
    poolFilter = e.target.dataset.pool
    reviewPaint()
    return
  }
  if (e.target.dataset.world) {
    reviewMode = 14
    selectedWorld = e.target.dataset.world
    reviewPaint()
    $('worldPick')?.scrollIntoView({ block: 'center' })
    return
  }
  if (e.target.dataset.match) {
    let m = data.rows.find((x) => x.id == e.target.dataset.match)
    if (m) detail(m)
  } else if (e.target.dataset.strat != null) {
    strategy = +e.target.dataset.strat
    reviewPaint()
  }
}
$('strategy').onchange = (e) => {
  strategy = +e.target.value
  paint()
}
function intelligence(m, c) {
  if (!c) return '<div class="box">正在核对场地、天气及体彩资讯…</div>'
  const w = c.weather,
    stamp = (t) => (t ? bj(t).slice(5, 16) : '未获取')
  let weather = w ? '<b>' + esc(w.stadium) + ' · ' + esc(w.city) + '</b>' : '赛程或球场未匹配'
  if (w?.at) {
    let flags = []
    if (w.mm >= 2) flags.push('有较明显降水')
    if (w.wind >= 30) flags.push('风速较高')
    if (w.degrees >= 30 || w.degrees <= 0) flags.push('留意气温')
    weather +=
      '<div class="weather"><div><strong>' +
      w.degrees +
      '°C</strong>气温</div><div><strong>' +
      w.mm +
      ' mm</strong>降水量</div><div><strong>' +
      (w.rain == null ? '—' : w.rain + '%') +
      '</strong>降水概率</div><div><strong>' +
      w.wind +
      ' km/h</strong>风速</div></div><div class="warn">' +
      flags.join(' · ') +
      '</div><small>比赛城市预报，取最接近开球的整点 ' +
      stamp(w.hour) +
      '（北京时间）。读取于 ' +
      stamp(w.at) +
      '</small>'
  } else if (w) weather += '<p>暂无可靠的比赛城市预报。</p>'
  let [h, a] = c.table,
    context = '暂无同一阶段的可比积分。'
  if (h && a && h.phase === a.phase && h.group === a.group) {
    let gap = h.points - a.points,
      behind = esc(gap > 0 ? m.a : m.h),
      ahead = esc(gap > 0 ? m.h : m.a)
    context = !gap
      ? '双方积分相同，本场取胜可在积分上领先对手。'
      : ahead +
        '领先 ' +
        Math.abs(gap) +
        ' 分。' +
        (Math.abs(gap) < 3
          ? behind + '若取胜可在积分上反超。'
          : Math.abs(gap) === 3
            ? behind + '若取胜可追平积分。'
            : '本场结果不足以逆转两队积分顺序。')
    if (h.games !== a.games) context += '两队已赛场次不同。'
  }
  const info = c.table
    .map(
      (t, i) =>
        '<div><b>' +
        esc(i ? m.a : m.h) +
        '</b><br>' +
        (t ? '第 ' + t.rank + ' 位 · ' + t.points + ' 分 · ' + t.games + ' 场' : '暂无积分') +
        '</div>',
    )
    .join('')
  const news =
    c.news
      .map(
        (x) =>
          '<a class="story" target="_blank" rel="noopener noreferrer" href="' +
          esc(x.url) +
          '"><small>' +
          (x.direct ? '本场关联' : '标题提及球队') +
          '　' +
          esc(x.date) +
          '</small><br>' +
          esc(x.title) +
          ' ↗</a>',
      )
      .join('') || (c.newsAt ? '未找到明确关联本场或球队的报道。' : '资讯接口暂不可用。')
  return (
    otherMarket(m, w) +
    '<h3>场地与天气</h3><div class="brief">' +
    weather +
    '<br><small>场地 ESPN　·　<a href="https://open-meteo.com/" target="_blank" rel="noopener">天气 Open-Meteo</a></small></div><h3>积分形势　<small>' +
    esc(c.league) +
    ' ' +
    esc(c.season) +
    '</small></h3><div class="brief"><div class="tablepair">' +
    info +
    '</div><p>' +
    context +
    '</p><small>体彩积分榜 · ' +
    stamp(c.tableAt) +
    '。仅反映积分压力，无法判定主观战意。</small></div><h3>赛前资讯　<small>中国体彩网 · ' +
    stamp(c.newsAt) +
    '</small></h3><div class="brief">' +
    news +
    '</div><p class="muted">以上背景信息未计入预测概率。新闻可能涉及同队的其他场次。</p>'
  )
}
const briefingCache = new Map()
async function fillBrief(m) {
  const el = $('intelligence')
  if (!el) return
  const prior = briefingCache.get(m.id)
  if (prior && Date.now() - prior.at < 600000) {
    el.innerHTML = intelligence(m, prior)
    return
  }
  if (m.context) el.innerHTML = intelligence(m, m.context)
  try {
    const response = await fetch('/api/context?id=' + Number(m.id), {
      cache: 'no-store',
      signal: AbortSignal.timeout(32000),
    })
    if (!response.ok) throw Error()
    const c = await response.json()
    if (!c?.table) throw Error()
    briefingCache.set(m.id, c)
    if (el.isConnected) el.innerHTML = intelligence(m, c)
  } catch {
    if (el.isConnected && !m.context)
      el.innerHTML = '<p class="warn">赛前情报暂未取得，请稍后重新打开比赛。</p>'
  }
}
