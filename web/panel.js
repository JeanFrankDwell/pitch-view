let market = 0,
  ledger = {},
  selected = today(),
  month = selected.slice(0, 7),
  calendar = false,
  bookState = {}
const pct = (n) => (100 * n).toFixed(1) + '%',
  money = (n) => (n > 0 ? '+' : '') + n.toFixed(2),
  tone = (n) => (n > 0 ? 'profit' : n < 0 ? 'loss' : '')
function model(m) {
  const u = predict(m, +(prefs[m.id]?.adj || 0)),
    old = m.trail?.[0]?.base || (first[m.id] && prob(first[m.id].val))
  u.idx = u.p ? u.p.indexOf(Math.max(...u.p)) : -1
  u.delta = old && u.base ? Math.max(...u.base.map((v, i) => Math.abs(v - old[i]))) * 100 : 0
  return u
}
function marketView(m, u) {
  let items = u.markets[market]
  if (market === 5) items = u.markets.flatMap((a) => a.slice(0, 1)).sort((a, b) => b.p - a.p)
  let v = items[0]
  return (
    '<div class="options">' +
    items
      .slice(0, 3)
      .map(
        (x) =>
          '<span>' +
          (market === 5 ? names[x.i] + ' ' : '') +
          x.name +
          ' <b>' +
          pct(x.p) +
          '</b></span>',
      )
      .join('') +
    '</div><div><b class="pick">' +
    (v ? v.name : '暂无') +
    '</b></div><div class="score">' +
    (v ? v.odd.toFixed(2) : '—') +
    '</div>'
  )
}
function full(m, u) {
  let games = u.markets
    .map(
      (arr, i) =>
        '<details ' +
        (i === market ? 'open' : '') +
        '><summary>' +
        names[i] +
        (i === 1 ? '（主 ' + esc(m.line.goalLine) + '）' : '') +
        ' · ' +
        (offline ? '历史记录 · ' : '') +
        salesText(m, codes[i]) +
        '　<span>' +
        (arr.length ? arr[0].name + ' · ' + pct(arr[0].p) : '未开售或数据不全') +
        '</span></summary><div class="prices">' +
        arr
          .map(
            (x) =>
              '<div>' +
              x.name +
              ' <b>' +
              pct(x.p) +
              '</b><small>SP ' +
              x.odd.toFixed(2) +
              '</small></div>',
          )
          .join('') +
        '</div></details>',
    )
    .join('')
  return (
    '<h3>近两周竞彩完赛记录</h3><p>' +
    [m.h, m.a]
      .map((team, i) => esc(team) + '　' + (u.form[i].join(' · ') || '暂无样本'))
      .join('<br>') +
    '</p><small>最近在前，最多五场。只计已开奖的竞彩场次。</small><h3>全部玩法 · 点开查看概率与指数</h3>' +
    games
  )
}
function auditLeg(l) {
  const v = l.latest
  if (!v) return '<div class="audit muted">暂无后续赛前快照</div>'
  const parts = []
  for (const [i, side] of (l.squad?.sides || []).entries()) {
    const team = i ? '客' : '主'
    for (const [label, old, ids] of [
      ['首发', side.xi?.list, v.xi?.[i]],
      ['伤停', side.info?.list.filter((p) => !p.returned), v.inj?.[i]],
    ]) {
      if (!ids) continue
      if (!old) {
        parts.push(team + label + '名单已补充')
        continue
      }
      const before = old.map((p) => String(p.id)),
        after = ids.map(String)
      const added = after.filter((id) => !before.includes(id)).length,
        removed = before.filter((id) => !after.includes(id)).length
      if (added || removed) parts.push(team + label + ' +' + added + ' / −' + removed)
    }
  }
  const diff = (n) => (n > 0 ? '+' : '') + n.toFixed(1)
  const price = v.status
    ? esc(v.status)
    : 'SP ' +
      l.odd.toFixed(2) +
      ' → ' +
      v.odd.toFixed(2) +
      '<br>概率 ' +
      pct(l.p) +
      ' → ' +
      pct(v.p) +
      '（' +
      diff((v.p - l.p) * 100) +
      ' 个百分点）'
  return (
    '<div class="audit"><small>赛前跟踪 · ' +
    timeCN(v.at).slice(5, 16) +
    '</small><br>' +
    price +
    (parts.length ? '<br>' + parts.join('，') : '') +
    '</div>'
  )
}
function correctionNote(t) {
  if (!t.changes?.length) return ''
  return (
    '<details class="audit"><summary>赛果更正 ' +
    t.changes.length +
    ' 次 · 当前盈亏已更新</summary>' +
    t.changes
      .map(
        (x) =>
          '<p>' +
          timeCN(x.at) +
          '　更正前 ' +
          x.results.map((r) => (r.void ? '无效' : esc((r.ht || '—') + ' / ' + r.ft))).join('，') +
          '　原盈亏 ' +
          money(x.net) +
          ' 元</p>',
      )
      .join('') +
    '</details>'
  )
}
function monthlyCsv(tickets, label) {
  const rows = [
    [
      '销售日',
      '模拟策略',
      '锁定时间',
      '场次',
      '主队',
      '客队',
      '玩法',
      '原选项',
      '锁定SP',
      '锁定概率',
      '跟踪时间',
      '后续SP',
      '后续概率',
      '跟踪状态',
      '半场',
      '全场',
      '单项结果',
      '组合投入',
      '组合返还',
      '组合盈亏',
      '赛果更正次数',
    ],
  ]
  for (const t of tickets)
    t.legs.forEach((l, i) => {
      const v = l.latest,
        r = l.result
      rows.push([
        t.day,
        label,
        timeCN(t.at),
        l.no,
        l.h,
        l.a,
        names[l.i] + (l.i === 1 ? '(' + l.line + ')' : ''),
        l.name,
        l.odd,
        pct(l.p),
        v ? timeCN(v.at) : '',
        v?.odd,
        v?.p != null ? pct(v.p) : '',
        v ? v.status || '同选项' : '无后续记录',
        r?.ht,
        r?.ft,
        !r ? '待开奖' : r.void ? '无效' : r.hit ? '命中' : '未中',
        i ? '' : t.stake,
        i ? '' : t.paid,
        i ? '' : t.net,
        i ? '' : t.changes?.length || 0,
      ])
    })
  function cell(v) {
    let s = String(v ?? '')
    if (typeof v === 'string' && /^\s*[=+@-]/.test(s)) s = "'" + s
    return '"' + s.replaceAll('"', '""') + '"'
  }
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n')
}
function saveMonth(tickets) {
  const url = URL.createObjectURL(
    new Blob([monthlyCsv(tickets, bookState.labels[strategy])], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.download = '模拟账本-' + month + '-' + strategy + '.csv'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}

function emptyDay(day, i) {
  const past = bookState.skips?.[day]
  if (day < today() && past?.decisions[i])
    return (
      '当日未锁定 · ' + esc(past.decisions[i]) + '（最后筛选 ' + timeCN(past.at).slice(11) + '）'
    )
  if (day !== today())
    return day > today() ? '销售日尚未到来。' : '当天没有锁定记录，赛后不补填推荐。'
  if (bookState.working) return '正在同步赛程和近期赛果…'
  if (offline || !data?.at || Date.now() - data.at > 600000)
    return '当前没有可用的新赛程，暂停锁定。'
  const decision = bookState.screening?.day === day && bookState.screening.decisions[i]
  if (decision?.reason)
    return (
      '本轮未锁定 · ' +
      esc(decision.reason) +
      (decision.chance != null
        ? '。组合估计 ' + pct(decision.chance) + '，门槛 ' + pct(decision.floor) + '。'
        : '')
    )
  const pool = data.rows.filter((m) => m.date === day)
  if (!pool.length) return '当前赛程中没有今天销售的比赛。跨午夜的比赛按体彩销售日归属。'
  const early = pool.filter((m) => m.start > timeCN(Date.now() + 600000).slice(0, 16))
  const min = i === 1 ? 1 : 2
  const scope = [-1, 0, 0, 1, 3, 2, 4, 0, -1][i]
  const ready = early.filter((m) =>
    (i === 1 ? m.single : m.pass)?.some((c) =>
      scope === -1 ? codes.includes(c) : c === codes[scope],
    ),
  )
  const counts =
    '今天销售 ' +
    pool.length +
    ' 场，距开赛超过 10 分钟 ' +
    early.length +
    ' 场，符合玩法 ' +
    ready.length +
    ' 场。'
  if (early.length < min) return counts + ' 剩余场次不足。'
  if (ready.length < min)
    return counts + (i === 1 ? ' 暂无开放单场的胜平负比赛。' : ' 暂无足够开放过关的比赛。')
  return (
    counts +
    (choose(data, Date.now(), i)
      ? ' 等待服务确认并锁定。'
      : i === 8
        ? ' 暂无两场不同玩法且报价完整的组合。'
        : ' 有效报价不足，暂不锁定。')
  )
}
function ticket(t, day = today(), i = 0) {
  if (!t) return '<div class="box">' + emptyDay(day, i) + '</div>'
  let price = t.legs.reduce((v, l) => v * l.odd, 1)
  return (
    '<div class="legs">' +
    t.legs
      .map(
        (l) =>
          '<article><small>' +
          esc(l.no) +
          '　' +
          esc(l.start.slice(5)) +
          '　' +
          l.coverage +
          ' 项玩法</small><h3>' +
          esc(l.h) +
          ' <small>vs</small> ' +
          esc(l.a) +
          '</h3><b>' +
          names[l.i] +
          (l.i === 1 ? '(' + esc(l.line) + ')' : '') +
          ' · ' +
          l.name +
          '</b>　' +
          pct(l.p) +
          '　<small>SP ' +
          l.odd.toFixed(2) +
          '</small><div class="muted">' +
          (l.result
            ? l.result.void
              ? '无效场次 · 按 1 计'
              : (l.result.hit ? '命中' : '未中') +
                '　半场 ' +
                (l.result.ht || '—') +
                '　全场 ' +
                l.result.ft
            : '待开奖　' + esc((l.r || '') + ' ' + (l.s || ''))) +
          '</div>' +
          (l.squad ? squadBadge(l) : '') +
          (t.preview ? '' : auditLeg(l)) +
          '</article>',
      )
      .join('') +
    '<article class="total"><small>模拟 ' +
    (t.legs.length === 1 ? '单场' : '2 串 1') +
    '　·　投入 ¥' +
    t.stake.toFixed(2) +
    '</small><h3 class="' +
    tone(t.net) +
    '">' +
    (t.preview ? '候选 · 未入账' : t.net == null ? '待结算' : '盈亏 ' + money(t.net) + ' 元') +
    '</h3>' +
    (t.net == null
      ? '全中返还 ¥' + (price * t.stake).toFixed(2)
      : '模拟返还 ¥' + t.paid.toFixed(2)) +
    '<div class="muted">组合概率估计 ' +
    pct(t.chance) +
    '</div></article></div><small>' +
    (t.source === 'licensed' ? '授权源 · ' : t.source === 'official' ? '体彩 · ' : '') +
    (t.preview ? '等服务确认过关资格后锁定　·　' : timeCN(t.at) + ' 锁定　·　') +
    (t.preview
      ? '候选随指数更新'
      : t.closed
        ? timeCN(t.closed) + ' 已结算'
        : '次日起核对体彩赛果') +
    '　·　仅模拟，无真实交易。跟踪仅供复盘，按锁定 SP 结算。</small>' +
    correctionNote(t)
  )
}
function paint() {
  if (bookState.labels) {
    $('strategy').innerHTML = bookState.labels
      .map((s, i) => '<option value="' + i + '">' + s + '</option>')
      .join('')
    $('strategy').value = strategy
    ledger = bookState.books[strategy]
  }

  let t = bookState.book?.[today()]
  $('daily').innerHTML =
    dynamicHome(bookState.independent) +
    simSummary(bookState.independent) +
    '<div class="flex"><h2>体彩模拟组合</h2><small>' +
    today() +
    '</small><button class="end refresh" id="goCal">体彩盈亏日历　›</button></div>' +
    salesSummary(bookState.monitor) +
    monitorBadge(bookState.monitor) +
    sourceOverview(bookState.monitor) +
    screenSummary(bookState.screening) +
    ticket(t) +
    '<div class="warn">' +
    esc(bookState.warning) +
    '</div>'
  if ($('poolOpen'))
    $('poolOpen').onclick = () => {
      poolFilter = 'all'
      showMode(16)
    }
  if ($('simOpen'))
    $('simOpen').onclick = () => {
      simDate = today()
      showMode(15)
    }
  if ($('worldOpen')) $('worldOpen').onclick = openWorld
  if ($('worldHome'))
    $('worldHome').onclick = (e) => {
      if (e.target.dataset.world) openWorld(e)
    }
  if ($('saleOpen')) $('saleOpen').onclick = () => showMode(13)
  if ($('healthOpen')) $('healthOpen').onclick = () => showMode(12)
  if ($('screenOpen')) $('screenOpen').onclick = () => showMode(11)
  $('goCal').onclick = () => {
    strategy = 0
    switchPage(true)
  }
  if (!calendar) return
  let m = new Date(month + '-01T00:00:00Z'),
    offset = (m.getUTCDay() + 6) % 7,
    count = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 0)).getUTCDate()
  let a = Object.values(ledger).filter((t) => t.day.startsWith(month)),
    done = a.filter((t) => t.net != null),
    sum = (k) => done.reduce((n, t) => n + t[k], 0)
  $('exportMonth').disabled = !a.length
  $('exportMonth').onclick = () => saveMonth(a)
  $('month').textContent = month.replace('-', ' 年 ') + ' 月'
  $('totals').innerHTML = [
    ['已结算投入', '¥' + sum('stake').toFixed(2)],
    ['模拟返还', '¥' + sum('paid').toFixed(2)],
    ['本月盈亏', money(sum('net'))],
    ['待结算', a.length - done.length + ' 组'],
  ]
    .map(([k, v]) => '<div><small>' + k + '</small><strong>' + v + '</strong></div>')
    .join('')
  $('grid').innerHTML =
    [...'一二三四五六日'].map((k) => '<small>周' + k + '</small>').join('') +
    '<i></i>'.repeat(offset) +
    Array.from({ length: count }, (_, i) => {
      let d = month + '-' + String(i + 1).padStart(2, '0'),
        t = ledger[d]
      return (
        '<button data-d="' +
        d +
        '" class="' +
        (d === selected ? 'chosen ' : '') +
        (t ? (t.net == null ? 'pending' : tone(t.net)) : '') +
        '">' +
        (i + 1) +
        (d === today() ? ' 今' : '') +
        '<b>' +
        (t ? (t.net == null ? '待结算' : money(t.net)) : '·') +
        '</b></button>'
      )
    }).join('')
  $('record').innerHTML =
    '<h3>' +
    selected +
    '　销售日记录</h3>' +
    ticket(ledger[selected], selected, strategy) +
    '<p class="muted">盈亏归在原销售日，待结算不计入月盈亏。' +
    (bookState.checked ? '最近核对 ' + timeCN(bookState.checked) : '尚未取得赛果') +
    '　<a href="https://www.sporttery.cn/jc/zqsgkj/" target="_blank" rel="noopener">体彩开奖</a></p>' +
    esc(bookState.warning)
}
function switchPage(on) {
  for (let k of ['labNav', 'riskNav', 'watchNav', 'postNav']) $(k).className = ''
  $('review').hidden = true
  $('rev').className = ''
  calendar = on
  $('calendar').hidden = !on
  $('games').hidden = on
  $('cal').className = on ? 'on' : ''
  if (on) {
    $('all').className = $('fav').className = ''
    selected = today()
    month = selected.slice(0, 7)
  }
  paint()
  render()
  window.scrollTo(0, 0)
}
$('grid').onclick = (e) => {
  let d = e.target.closest('button')?.dataset.d
  if (d) {
    selected = d
    paint()
  }
}
for (let dir of [-1, 1])
  $(dir < 0 ? 'prev' : 'next').onclick = () => {
    let d = new Date(month + '-01T00:00:00Z')
    d.setUTCMonth(d.getUTCMonth() + dir)
    selected = d.toISOString().slice(0, 10)
    month = selected.slice(0, 7)
    paint()
  }
$('backToday').onclick = () => {
  selected = today()
  month = selected.slice(0, 7)
  paint()
}
$('cal').onclick = () => switchPage(true)
$('markets').innerHTML = [...names, '混合过关']
  .map((n, i) => '<button data-i="' + i + '" class="' + (!i ? 'on' : '') + '">' + n + '</button>')
  .join('')
$('markets').onclick = (e) => {
  if (!e.target.dataset.i) return
  market = +e.target.dataset.i
  for (let b of $('markets').children) b.className = +b.dataset.i === market ? 'on' : ''
  render()
}
async function loadBook() {
  try {
    let r = await fetch('/api/book', { cache: 'no-store' })
    bookState = await r.json()
    if (bookState.interval) {
      clearInterval(pollTimer)
      pollTimer = setInterval(sync, bookState.interval * 60000)
      $('syncText').textContent = '每 ' + bookState.interval + ' 分钟同步'
    }
    ledger = bookState.book
    paint()
    if (reviewData) {
      reviewData.screening = bookState.screening
      reviewData.monitor = bookState.monitor
      reviewData.independent = bookState.independent
    }
    if (!$('review').hidden && [4, 6, 11, 12, 13, 14, 15, 16].includes(reviewMode)) reviewPaint()
    clearTimeout(window.nextBook)
    if (bookState.working || bookState.monitor?.independent?.busy)
      window.nextBook = setTimeout(() => sync(), 4000)
  } catch {
    $('daily').textContent = '本机账本连接失败，请检查启动窗口。'
  }
}
function squadBadge(m) {
  const s = m.squad
  if (!s) return '<small class="slabel">名单待同步</small>'
  let n = s.sides.filter((x) => x.xi).length
  return (
    '<small class="slabel">' +
    (s.sides.every((x) => x.info)
      ? '伤停 ' +
        s.sides.map((x) => x.info.list.filter((v) => !v.returned).length || '—').join(' / ')
      : '伤停不全') +
    '　' +
    (n === 2 ? '双方首发已出' : n ? '单方首发已出' : s.lineAt ? '首发待确认' : '首发未获取') +
    '</small>'
  )
}
function squadView(m) {
  const q = m.squad
  if (!q) return '<div class="box">尚未获取本场名单。联网同步后自动更新。</div>'
  const fmt = (t) => (t ? bj(t).slice(5, 16) : '未获取')
  const tag = (p) => esc((p.no && p.no !== '0' ? p.no + ' · ' : '') + p.name)
  const fullP = predict(m).p
  function playerEffect(p, i) {
    if (p.returned) return ' · 不扣减'
    if (!fullP || !q.sides.every((s) => s.info) || p.marginal == null) return ' · 暂不估算'
    const alt = predict({ ...m, squad: { ...q, shift: q.shift + (i ? -1 : 1) * p.marginal } }).p
    const change = (fullP[i * 2] - alt[i * 2]) * 100
    return ' · 本队胜率 ' + (Math.abs(change) < 0.005 ? '约 0' : change.toFixed(2)) + ' 个百分点'
  }
  const sides = q.sides
    .map(({ info, xi, changes }, i) => {
      let a = info?.list || []
      let injury = a
        .map(
          (p) =>
            '<div class="athlete"><span class="' +
            (p.returned ? 'ok' : 'out') +
            '">' +
            (p.returned ? '已首发' : p.type) +
            '</span><span>' +
            tag(p) +
            '<small> ' +
            esc(p.pos) +
            '</small></span><small>历史首发 ' +
            p.starts +
            playerEffect(p, i) +
            '</small></div>',
        )
        .join('')
      let starters = xi?.list
        .map(
          (p) =>
            '<div class="athlete"><span>' +
            tag(p) +
            '</span><small>' +
            esc(p.pos) +
            '</small></div>',
        )
        .join('')
      return (
        '<section><h3>' +
        esc(i ? m.a : m.h) +
        ' <small>' +
        (i ? '客队' : '主队') +
        '</small></h3><details ' +
        (xi ? 'open' : '') +
        '><summary>本场首发　<span>' +
        (xi ? '11 人　' + esc(xi.formation) : q.lineAt ? '暂无可核验的完整名单' : '未获取') +
        '</span></summary>' +
        (starters || '等待体彩发布完整名单') +
        (changes != null
          ? '<small>上次竞彩首发中有 ' + changes + ' 人本场未首发（另列伤停除外）</small>'
          : '') +
        '</details><details ' +
        (a.length ? 'open' : '') +
        '><summary>伤停名单　<span>' +
        (info ? (a.length ? a.length + ' 条' : '暂无记录') : '未获取') +
        '</span></summary>' +
        (injury || '缺少名单不代表全员健康。') +
        '</details></section>'
      )
    })
    .join('')
  return (
    '<div class="squad"><h3>伤停与首发　<a target="_blank" rel="noopener" href="https://www.sporttery.cn/jc/zqdz/?mid=' +
    Number(m.id) +
    '">体彩对阵页 ↗</a></h3><small>' +
    (offline ? '历史快照 · ' : '') +
    '伤停读取 ' +
    fmt(q.injAt) +
    '　首发读取 ' +
    fmt(q.lineAt) +
    '</small><div class="sides">' +
    sides +
    '</div><small>名单修正　' +
    (Math.abs(q.shift) < 0.00001 ? '无净调整' : q.shift > 0 ? '偏向主队' : '偏向客队') +
    '。伤停为赛前记录，首发优先。空名单不代表无人缺阵。逐人对比保留与移除该项伤停修正后的模型胜率，按历史首发次数估算，受全队上限影响，不可相加。</small></div>'
  )
}
let openedId
function refreshOpen() {
  if (!$('modal').open || !$('note') || !openedId) return
  const m = data.rows.find((x) => x.id === openedId)
  if (!m) return
  const note = $('note').value,
    adj = $('adjust').value,
    scroll = $('modal').scrollTop,
    focus = document.activeElement?.id
  const states = Array.from($('info').querySelectorAll('details'), (x) => x.open)
  detail(m)
  $('note').value = note
  $('adjust').value = adj
  $('info')
    .querySelectorAll('details')
    .forEach((x, i) => {
      if (states[i] != null) x.open = states[i]
    })
  if (focus === 'note' || focus === 'adjust') $(focus).focus()
  $('modal').scrollTop = scroll
}
