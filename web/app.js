const $ = (id) => document.getElementById(id),
  esc = (s) =>
    String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;'),
  bj = (t) => new Date(t + 28800000).toISOString().slice(0, 19).replace('T', ' '),
  today = () => bj(Date.now()).slice(0, 10)
const seed = SEED_DATA,
  read = (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(k)) || d
    } catch {
      return d
    }
  },
  save = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v))
    } catch {}
  }
let data = read('feed', { at: 0, rows: [] }),
  prefs = read('prefs', {}),
  first = read('base', {}),
  day = today(),
  fav = false,
  offline = true,
  busy = false
const labels = ['主胜', '平局', '客胜'],
  norm = (a) => a.map((x) => x / a.reduce((a, b) => a + b, 0)),
  prob = (a) => (a.every((v) => +v > 1) ? norm(a.map((x) => 1 / x)) : null),
  tri = (o) => [o.h, o.d, o.a],
  percent = (p) => {
    let q = p.map((x) => Math.round(100 * x))
    q[p.indexOf(Math.max(...p))] += 100 - q.reduce((a, b) => a + b)
    return q
  }
ENGINE_CODE
PANEL_CODE
REVIEW_CODE
LAB_CODE
function bars(p) {
  return p
    ? '<div class="vals">' +
        percent(p)
          .map((n) => '<span>' + n + '%</span>')
          .join('') +
        '</div><div class="bar">' +
        p.map((n) => '<i style="width:' + 100 * n + '%"></i>').join('') +
        '</div>'
    : '暂无完整数据'
}
function render() {
  if (calendar || !$('review').hidden) return
  $('col').textContent = market ? '概率前三 · ' + (names[market] || '跨玩法') : '主胜 / 平局 / 客胜'
  $('lastCol').textContent = market ? '指数 SP' : '比分参考'

  let rows = data.rows.filter((m) => m.start > bj(Date.now()).slice(0, 16)),
    dates = [...new Set(rows.map((m) => m.date))].sort()
  if (!dates.includes(day)) day = dates.includes(today()) ? today() : dates[0] || today()
  let group = rows.filter((m) => m.date === day),
    leagues = [...new Set(group.map((m) => m.l))],
    l = $('league').value
  $('league').innerHTML =
    '<option value="">全部联赛</option>' +
    leagues.map((x) => '<option>' + esc(x) + '</option>').join('')
  $('league').value = leagues.includes(l) ? l : ''
  $('days').innerHTML = (dates.length ? dates : [day])
    .map(
      (d) =>
        '<button data-date="' +
        d +
        '" class="' +
        (day === d ? 'on' : '') +
        '">' +
        (today() === d ? '今日 ' : bj(Date.now() + 86400000).startsWith(d) ? '明日 ' : '') +
        d.slice(5).replace('-', '/') +
        '</button>',
    )
    .join('')
  $('date').textContent =
    day.replace('-', ' 年 ').replace('-', ' 月 ') +
    ' 日　·　周' +
    '日一二三四五六'[new Date(day).getUTCDay()] +
    '　竞彩销售日'
  $('stats').innerHTML = [
    [group.length, '场赛事'],
    [leagues.length, '项联赛'],
    [group.filter((m) => prefs[m.id]?.star).length, '场关注'],
  ]
    .map(([n, t]) => '<span><b>' + n + '</b>' + t + '</span>')
    .join('')
  $('status').innerHTML = busy
    ? '同步赛事数据中…'
    : (offline || Date.now() - data.at > 600000
        ? '<span class="warn">历史快照 · 非实时　'
        : '<span><i class="dot"></i>' +
          (data.source === 'licensed' ? '授权源同步' : '体彩同步') +
          '　') +
      (data.at ? bj(data.at).slice(5) : '暂无快照') +
      '　</span>'
  $('all').className = fav ? '' : 'on'
  $('fav').className = fav ? 'on' : ''
  let a = group
    .filter(
      (m) =>
        (!fav || prefs[m.id]?.star) &&
        (!$('league').value || m.l === $('league').value) &&
        (m.h + m.a + m.no).includes($('search').value.trim()),
    )
    .map((m) => [m, model(m)])
  a.sort(
    ([m, u], [n, v]) =>
      ($('sort').selectedIndex === 1
        ? Math.max(...(v.p || [0])) - Math.max(...(u.p || [0]))
        : $('sort').selectedIndex === 2
          ? v.delta - u.delta
          : 0) || m.start.localeCompare(n.start),
  )
  $('list').innerHTML =
    a
      .map(([m, u]) => {
        let star = prefs[m.id]?.star,
          c = ['#6354be', '#1975bb', '#ae5821', '#008473', '#b34969'][leagues.indexOf(m.l) % 5]
        return (
          '<div class="row game" data-id="' +
          m.id +
          '"><button aria-label="切换关注" class="star flat ' +
          (star ? 'gold' : '') +
          '">' +
          (star ? '★' : '☆') +
          '</button><div><span class="league" style="--fg:' +
          c +
          ';--bg:' +
          c +
          '13">' +
          esc(m.l) +
          '</span><div class="muted">' +
          esc(m.no) +
          '</div></div><div><div class="time">' +
          m.start.slice(11) +
          '</div><small>' +
          m.start.slice(5, 10).replace('-', '/') +
          '</small></div><div class="teams"><span>' +
          esc(m.h) +
          '</span><i>VS</i><span>' +
          esc(m.a) +
          '</span>' +
          squadBadge(m) +
          '</div>' +
          (market
            ? marketView(m, u)
            : '<div>' +
              bars(u.p) +
              '</div><div><span class="pick p' +
              u.idx +
              '">' +
              (labels[u.idx] || '待定') +
              '</span>' +
              (u.delta >= 3 || u.adj
                ? '<div class="tag">' + (u.adj ? '已调整' : '盘口异动') + '</div>'
                : '') +
              '</div><div class="score">' +
              (u.sc[0]?.[0] || '—') +
              '</div>') +
          '<button class="flat arrow" aria-label="查看分析">›</button></div>'
        )
      })
      .join('') ||
    '<div class="empty">' +
      (!rows.length
        ? offline
          ? '同步失败，快照中没有未开赛场次，请稍后刷新。'
          : '当前没有在售的未开赛赛事'
        : fav
          ? '暂无匹配的关注赛事，点击 ☆ 添加关注'
          : '暂无匹配的比赛，请调整筛选条件') +
      '</div>'
}
function show(html) {
  $('info').innerHTML = html
  if (!$('modal').open) $('modal').showModal()
}
function detail(m) {
  openedId = m.id
  let u = model(m),
    o = m.od,
    t = m.line,
    orig = m.trail?.[0]?.base ? { val: m.trail[0].od } : first[m.id]
  show(
    '<small>' +
      esc(m.no + ' · ' + m.l + ' · ' + m.start) +
      ' 北京时间</small><h2>' +
      esc(m.h) +
      '　vs　' +
      esc(m.a) +
      '</h2><div class="box">主胜 / 平局 / 客胜　<b>' +
      (labels[u.idx] || '数据不足') +
      '</b><p>' +
      bars(u.p) +
      '</p>比分参考　' +
      (u.sc
        .slice(0, 3)
        .map((i) => i[0])
        .join('　　') || '—') +
      '</div>' +
      reportMatch(m, u) +
      '<section id="intelligence"><div class="box">正在同步赛前情报…</div></section>' +
      squadView(m) +
      '<h3>实力与进球</h3>主队 ' +
      esc(m.r || '暂无排名') +
      '　客队 ' +
      esc(m.s || '暂无排名') +
      '<br>' +
      (u.gap == null
        ? '未使用跨联赛或缺失排名'
        : u.gap === 0
          ? '排名相同'
          : (u.gap > 0 ? '主队' : '客队') + '领先 ' + Math.abs(u.gap) + ' 位') +
      '　·　' +
      (u.goals
        ? '总进球 ≥ 3 的模型概率 ' +
          Math.round(100 * u.goals.slice(3).reduce((a, b) => a + b)) +
          '%'
        : '暂无总进球数据') +
      '<h3>体彩指数　<small>主 / 平 / 客</small></h3>胜平负　' +
      (u.base ? tri(o).join(' / ') : '—') +
      '<br>让球（主 ' +
      esc(t.goalLine || '—') +
      '）　' +
      (prob(tri(t)) ? tri(t).join(' / ') : '—') +
      '<br><small>胜平负更新于 ' +
      esc(o.updateDate || '—') +
      ' ' +
      esc(o.updateTime) +
      '</small><p>' +
      (orig && u.base
        ? '首次采集 ' +
          orig.val.join(' / ') +
          '<br>隐含概率最大变动 ' +
          u.delta.toFixed(1) +
          ' 个百分点'
        : '暂无可比较记录') +
      '</p>' +
      full(m, u) +
      '<h3>临场消息 · 手动修正</h3><small>只影响本机试算，不改动每日记录。</small><br>' +
      esc(m.remark || '暂无官方备注，可补充其他临场信息。') +
      '<input id="note" placeholder="记录伤停、轮换或天气消息，仅保存在本机"><div class="flex"><select id="adjust">' +
      ['客队明显有利', '客队略有利', '不调整', '主队略有利', '主队明显有利']
        .map((v, i) => '<option value="' + (i - 2) + '">' + v + '</option>')
        .join('') +
      '</select><button class="refresh" id="apply">保存并重算</button></div>',
  )
  fillBrief(m)
  $('note').value = prefs[m.id]?.note || ''
  $('adjust').value = u.adj
  $('apply').onclick = () => {
    prefs[m.id] = { ...prefs[m.id], adj: +$('adjust').value, note: $('note').value }
    save('prefs', prefs)
    render()
    detail(m)
  }
}
$('how').onclick = () =>
  show(
    '<h2>模型与模拟账本</h2><h3>五种玩法共同估计</h3><p>把每种玩法的 SP 倒数归一化，在主客各 0 至 10 球的比分表上反复调整 12 轮。初始主客均值设为 1.45 和 1.20 球，每轮胜平负、让球、比分、总进球和半全场终场分布的调整权重分别为 32%、20%、18%、16%、14%。缺失的玩法跳过。半场结果按对应终场的条件分布分配。</p><p>同联赛排名差每位调整对数权重 0.012，最多 0.13。按近两周最多五场已开奖比赛的积分差修正，样本少时缩小影响。手动临场每档调整 0.10，仅用于页面试算。隐含概率相比本机初次观察变化达到 3 个百分点时提示异动。伤停和首发来自体彩对阵与直播数据。每名伤停按历史首发次数下调本方对数权重 0.006 至 0.020，每队上限 0.065，确认首发则取消该扣分。双方有完整阵容和上次竞彩首发时，对额外变动每人调整 0.005，最多 0.025。权重是经验设定，可能与赔率包含的信息重叠。开赛前两小时内随同步周期检查名单。已锁定组合不会改写。</p><h3>每日模拟组合</h3><p>本机服务按配置周期更新。按北京时间当日销售日，排除十分钟内开球的场次，从允许过关的不同比赛中选概率最高的两项，可同玩法或混合。首次满足条件即锁定，每种策略单独记账，共用每日额度和同场上限，符合条件时每天最多一组，各模拟投入 2 元。单场仅限允许单关的胜平负。赔率基准按去水胜平负概率排序，混合玩法要求两种不同玩法，综合组合可以同玩法。模型修正见模型实验室。组合概率按两场独立估计，未回测，也不代表收益率。候选不记账。</p><p>次日起按体彩比赛 ID 核对已派奖比分。两项全中按锁定 SP 相乘计算返还，有未中则返还 0，取消或无效按 1 计。模拟盈亏等于返还减投入，仅作模型复盘。未运行的日期不补单，重启会补查旧单。</p>',
  )
$('list').onclick = (e) => {
  let id = e.target.closest('.game')?.dataset.id
  if (!id) return
  if (e.target.closest('.star')) {
    prefs[id] = { ...prefs[id], star: !prefs[id]?.star }
    save('prefs', prefs)
    render()
  } else detail(data.rows.find((m) => m.id == id))
}
$('days').onclick = (e) => {
  if (e.target.dataset.date) {
    day = e.target.dataset.date
    $('league').value = ''
    render()
  }
}
$('all').onclick = () => {
  fav = false
  switchPage(false)
}
$('fav').onclick = () => {
  fav = true
  switchPage(false)
}
for (let k of ['search', 'sort', 'league']) $(k).oninput = render
$('markers').innerHTML = [
  [66, 136],
  [154, 65],
  [246, 151],
  [332, 70],
  [393, 125],
  [166, 184],
  [284, 46],
  [318, 180],
  [230, 72],
]
  .map(
    ([x, y], i) =>
      '<g transform="translate(' +
      x +
      ' ' +
      y +
      ')"><circle r="28" fill="url(#glow)" stroke="none"/><circle r="8" fill="' +
      (i < 5 ? '#55f9cd' : '#173853') +
      '" stroke="white" stroke-width="3"/></g>',
  )
  .join('')
async function sync() {
  if (busy) return
  busy = true
  render()
  try {
    let r = await fetch('/api/matches', { cache: 'no-store', signal: AbortSignal.timeout(12500) }),
      d = await r.json()
    if (
      !r.ok ||
      d.fallback ||
      !Array.isArray(d.rows) ||
      !Number.isFinite(d.at) ||
      d.at > Date.now() ||
      Date.now() - d.at >= 600000
    )
      throw Error()
    data = d
    offline = false
    save('feed', d)
    for (let m of d.rows) if (prob(tri(m.od))) first[m.id] ??= { val: tri(m.od), at: d.at }
    save('base', first)
  } catch {
    offline = true
  } finally {
    busy = false
    render()
    refreshOpen()
    loadBook()
  }
}
$('refresh').onclick = sync
sync()
setInterval(refreshTiming, 30000)
setInterval(refreshMonitor, 30000)
let pollTimer = setInterval(sync, 300000)
window.addEventListener('focus', () => {
  if (!busy) sync()
})
