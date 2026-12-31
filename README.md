# TackReach

[Open TackReach · 在线体验](https://loaff123.github.io/tackreach/) · [简体中文](#简体中文)

Give a sailing class a target 1,800 metres ahead. Without a side limit, the fastest plan takes 1,031.43 seconds. It swings 474.93 metres off the centreline. Set a 400 m limit and the best second leg changes. The boat now needs 1,158.59 seconds.

TackReach finds the earliest finish for **every ordered pair of velocity choices** and every single choice. It keeps the current moving the boat during a turn. The current can change several times, including halfway through the turn. Both the switch and finish can fall between whole seconds. An exact rational solver checks the full track against the corridor.

**Teaching model only. Never use these results for navigation.** No weather forecast, hazards, acceleration model or spatial variation of the current is included.

## Try it

With Node.js 22.18+ run the offline NOAA exercise with no packages or account.

```sh
node cli.mjs --study
```

The exercise combines 11 historical NOAA readings with an illustrative speed table and a hypothetical northward course. Try reversing the two legs. Both reach 6 km in 3,009.81 s. One needs 3,562.68 m of lateral room and the other only 2,930.69 m. The [report](REPORT.md) documents the data and assumptions.

For the interactive version, serve the folder with `python3 -m http.server 8010 --bind 127.0.0.1` and visit <http://127.0.0.1:8010/>. Select a route, scrub elapsed time with the arrow keys or jump to the turn. In **Changing current**, change the limit from 400 to 475 m and recalculate. The dashed lines are limits. The orange segment is drift. The map scales axes separately.

## Your own exercise

```sh
node cli.mjs --current > input.json
node cli.mjs input.json > report.json
node cli.mjs --verify report.json
node cli.mjs --csv input.json > options.csv
```

Use `--example` for the default simulation. Paste the following into **Edit JSON** or pipe it to `node cli.mjs --summary`.

```json
{"distance":75,"width":50,"turn":0,"min":30,"modes":[[100,100],[100,-100]],"flow":[[100,0,0]]}
```

The switch must occur at exactly 37.5 seconds. The finish is at 75 seconds. An otherwise exhaustive 30-second switch grid misses both routes.

| Integer field | Units and limits |
| --- | --- |
| distance | Metres ahead, 1–100000 |
| width | Maximum absolute lateral offset in metres on each side, 0–50000 |
| turn | Seconds drifting during a change of mode, 0–600 |
| min | Minimum seconds sailing in each used mode, 1–3600 |
| modes | 1–32 distinct nonzero through-water vectors [along, right] in cm/s |
| flow | 1–12 consecutive current intervals [seconds, along, right], 1–7200 seconds each |

Velocity components range from −2000 to 2000 cm/s. Positive right points to the right when looking from start to target. A single mode incurs no turn. A pair must use different modes. The last interval sets the deadline. The target is a point, and arriving means ending the planned legs there. Earlier passes and backward movement are allowed. Waiting is excluded.

The JSON report includes all feasible orders, the best allowed plan and the best ignoring width. The latter may be the only preview when blocked. CSV contains feasible orders only. Data stays in the tab. Downloads include the input. Import recomputes the input and discards saved results. Use CLI replay to check the whole report.

## Reproduce

```sh
sh tests/run.sh
# Optional Chromium and performance checks
npm ci --ignore-scripts --no-audit --no-fund
BENCH=1 BROWSER=1 sh tests/run.sh
# Optional live source comparison
python3 tests/source.py --online
```

Core checks use Node and Python 3.10+ with assertions enabled. Browser checks use /usr/bin/chromium or the CHROMIUM environment variable. See [measurements](evidence) and [methods, counterexamples and limits](REPORT.md). MIT software. The NOAA observations are US government material.

## 简体中文

目标在正前方 1,800 米。不限侧偏时最快用时 1,031.43 秒，但途中会偏离中线 474.93 米。把单侧限宽设为 400 米后，最优第二航段改变，用时增至 1,158.59 秒。TackReach 枚举所有单段和两段速度组合，精确求出转向和抵达时刻，并检查水流切换、转向漂移等关键时刻的侧偏。

**仅供教学，切勿用于导航。** 模型不考虑障碍物、海况、加速或水流随位置变化。

用 Node.js 22.18 以上版本运行 `node cli.mjs --study`，无需联网或安装依赖。示例结合 NOAA 的 11 条历史水流记录、示意船速与假设的向北航程。试着交换两段次序。两条路线同为 3,009.81 秒，所需单侧空间却相差约 632 米。网页点「简中」切换语言，拖动时间轴或用方向键检查航迹。用上方命令可启动静态服务、导出数据和复算报告。

输入均为整数。distance 是目标距离，width 是单侧限宽，单位为米。turn 是转向漂移秒数，min 是每段最短航行秒数。modes 为互异的非零对水速度 [纵向, 向右]，flow 按时间排列为 [持续秒数, 纵向, 向右]，速度单位为厘米/秒。输入范围见上表。航程可以一直使用同一模式，或切换一次。不能等待，允许后退或提前经过目标，须在水流记录结束前或结束时恰好停在目标点。

上方 75 米示例需要在 37.5 秒转向，75 秒抵达。每隔 30 秒尝试一次转向会漏掉两个可行顺序。网页导入只会重算输入，完整报告请用 `node cli.mjs --verify report.json` 检查。用 `sh tests/run.sh` 离线复测。代码采用 MIT 许可，NOAA 水流观测为美国政府公开资料。
