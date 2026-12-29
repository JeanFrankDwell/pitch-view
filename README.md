# Pitch View · 球场视野 7.3

**[Muse 升级步骤与多数据源配置](docs/SOURCES.md)**

体彩接口异常时可切换至已配置的授权源。体彩不可用时停止新增体彩模拟组合，首页自动显示 ESPN 独立预测。两个模式独立运行，进入「数据复盘 → 独立预测」查看未来 24 小时比赛和赛后表现。网页与数据源健康状态分别检查。

在「动态选场与复盘」查看本轮资格、赔率和阵容变化，以及按日、联赛和时点汇总的同场表现。「独立盈亏日历」，独立记录 ESPN 胜平负的虚拟投入、核验结果和同场模型表现。升级前的预测不补记模拟投入。

足球赛前数据分析与模拟复盘工具。支持胜平负、让球胜平负、比分、总进球数、半全场及混合组合。系统只做模拟记账，不接入支付或真实交易。

## 快速启动

使用 Node.js 24，无须安装第三方运行依赖。在项目根目录执行

```sh
node build.mjs
node --env-file-if-exists=.env start.mjs
```

Windows 可双击 `start-local.cmd`。打开 [本地网站](http://127.0.0.1:4188/)，保持进程运行以便定时同步。首次同步需要访问外部数据源。

## 验证与配置

```sh
node build.mjs
node tests/check.mjs
node tests/test-view.mjs
node tests/providers.mjs
node tests/independent.mjs
node tests/simulation.mjs
node tests/dynamic.mjs
```

复制 `.env.example` 为 `.env` 可修改服务端口、采集间隔和数据目录。默认仅监听本机。已有账本请保持原有 DATA_DIR，备份后再迁移。仓库不包含私人账本或本地口令。

| 目录     | 内容                                 |
| -------- | ------------------------------------ |
| src      | 赛事采集、预测、风险筛选、结算与监控 |
| web      | 页面模板、浏览器脚本和样式           |
| fixtures | 初始化历史赛果和离线快照             |
| tests    | 模型、模拟账本、接口回退和页面检查   |
| docs     | [Muse 运行和交接说明](docs/MUSE.md)  |

## 数据边界

数据来自体彩公开接口、ESPN 和 Open-Meteo，覆盖情况和更新频率可能变化。快照不能替代实时数据。历史回测不代表未来表现，组合估计采用独立性假设。请在「数据监控」检查最后同步时间与数据缺口。
