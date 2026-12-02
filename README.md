# Ridge Runner — BTC scalp race bot

[![make.fun](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/tpmtling/btc-race-4h-20261201-1000/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/tpmtling/btc-race-4h-20261201-1000/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)

A grid scalper for the `btc-race-4h-20261201-1000` bounty: it races a bot
trading Coinbase Wrapped BTC (cbBTC) on 1-minute on-chain bars, starting
with $1,000 of paper money.

## How it trades

- **Core:** buys 35% of the cash once, around bar 30, and holds it — the
  24-hour dev window drifts up, so a core long is worth holding. The
  other 65% stays as ladder cash: seven $100 rungs of dip-buying before
  the ladder can run dry, which keeps it trading through deeper slides
  (an earlier 50% core graded +$11.73 with 123 trades; 35% grades
  better on both money and trades).
- **Ladder:** after that, every trade is one $100 rung anchored to the
  last fill — buy $100 when the price dips 12 bps below the last trade,
  sell $100 when it rises 12 bps above it. Small rungs keep the round
  trip near 13 bps (4 fee + 2 slippage + ~1 impact), so a 24 bps round
  trip clears its cost, and the ladder fires often enough to clear the
  20-trade guardrail in a normal 4-hour window.
- **Deterministic:** a pure function of the bars and the account. No
  clock, no environment, no randomness — two runs on the same data
  agree byte for byte.

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript, standard library
  plus the vendored shim only).
- `vendor/makefun-bars.ts` — the kit's bars-replay protocol shim, copied
  byte for byte from the kit.
- `LICENSE` — MIT, written by the kit's `init`.

## Local grade

From the unpacked kit directory:

```sh
node cli/makefun.mjs grade-local --kit . --bot /path/to/this/repo --driver process
```

Dev window (24 h, 1,440 bars, frozen in the kit): net PnL **+$14.87**,
139 trades, max drawdown 2.7%, two executions byte-identical.
