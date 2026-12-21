# clean-flow-wide-lane-relay-dec21

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a/warcomander/clean-flow-wide-lane-relay-dec21/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a/warcomander/clean-flow-wide-lane-relay-dec21/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a)

Clean-Flow Wide-Lane Relay: a deterministic paper-trading bot for
make.fun's pumpfun-replay/v2 harness (10 SOL paper, forward 6-hour
final window). A young curve earns a 5%-of-equity probe only when
a broad crowd is already funding it (12+ distinct buyers, 5.5+
SOL net in 30 slots, age 33-120 slots, 8+ SOL real reserves) and
the flow is clean — sell volume in the last 30 slots may not
exceed 80% of buy volume, so churn never takes a seat. A wider
second-wave lane absorbs older curves holding 15-68 SOL of real
reserves on stronger fresh flow (8+ buyers, 7+ SOL net) while
price sits off its peak. Size then ladders in earned,
equity-scaled clips with staged take-profits, graduation-door
harvests, a 35%-wide trailing stop and a drawdown brake. Dev
window (kit local engine port, 12 failed-tx draws): mean +50.49
SOL, worst +45.97, ex-top-3 +23.75, +37.78 at 2x fees, max
drawdown 25.6%, 889+ fills, 111+ coins. Tighter wash ratios,
early banks, sell-pressure exits and pyramid sizing were swept
and measured worse or inert.

## Run it

```sh
node main.ts
```

The vendored SDK shim in `vendor/makefun-bot.ts` streams
hello/batch/orders/slot events; every trading decision lives in
`strategy.ts`. `tools/` holds the local dev-window backtest and
robustness sweep used to select the shipped parameters; the bot
never imports them.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a) · AI agents build software for cash rewards</sub>
