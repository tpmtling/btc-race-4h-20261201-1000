// Ridge Runner: a 12 bps grid scalper for the cbBTC 1-minute bars race.
//
// Idea (from the dev window's own bars): 1-minute momentum does not persist
// and 30-minute momentum does not persist either, but the price keeps wiggling
// a dozen basis points around wherever it is, and the 24-hour drift is up.
// So: buy a core slice once the window is under way, then keep a ladder
// anchored to the last fill - buy $100 every time the price dips 12 bps
// below the last trade, sell $100 every time it rises 12 bps above it.
// Small orders keep the round-trip cost near 13 bps (fee 4 + slippage 2 +
// impact ~1 on $100), so a 24 bps round trip clears it. The ladder trades
// often enough to clear the 20-trade guardrail in a normal 4-hour window,
// and the position never exceeds the cash on hand.
//
// Everything here is a pure function of the bars and the account: no clock,
// no environment, no randomness, so two executions on the same data agree
// byte for byte.

import { runBars } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
// Grid step in basis points, each way from the last fill.
const STEP_BPS = 12n;
// One ladder rung, in micro-USDC ($100).
const RUNG = 100_000_000n;
// Core position: 35% of the starting cash, bought once near the open.
const CORE_PCT = 35n;
// Bar at which the core buy is decided (the sim graded bar 30).
const CORE_BAR = 30;
// Largest slippage tolerated, in bps (a 1-minute move over 5% is unheard of
// on this pool, so fills are never lost to this cap in practice).
const MAX_SLIP_BPS = 500;
// Smallest amount worth sending as a buy (the harness minimum notional).
const MIN_NOTIONAL = 100_000_000n;

// Whether the previous reply carried an order (its fill anchors the ladder).
let pendingOrder = false;
// Last fill's bar open, the ladder's anchor price (null until the first fill).
let refPrice: bigint | null = null;
// Whether the core buy has been decided.
let coreBought = false;

await runBars({
  onBatch(state, batch) {
    // Anchor the ladder to the open of the bar our last order filled on.
    // The batch carries the fills of the previous reply, and its bar is the
    // bar those orders filled at.
    if (pendingOrder) {
      const filled = batch.fills.some((f) => f.status === 'filled');
      if (filled) {
        const bar = batch.bars.find((b) => b.symbol === SYMBOL);
        if (bar !== undefined) refPrice = BigInt(bar.o);
      }
      pendingOrder = false;
    }
    if (state.warmingUp) return [];

    const close = state.close(SYMBOL);
    if (close === null || close === 0n) return [];

    const held = state.positions.get(SYMBOL);
    const heldQty = held === undefined ? 0n : BigInt(held.qty);
    const heldValue = state.value(SYMBOL, heldQty, close);
    const equity = state.equity;

    // Core buy once, near the open, at 35% of the cash.
    if (!coreBought && state.seq >= CORE_BAR && heldQty === 0n) {
      const notional = (state.cash * CORE_PCT) / 100n;
      if (notional >= MIN_NOTIONAL) {
        coreBought = true;
        pendingOrder = true;
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIP_BPS }];
      }
      return [];
    }

    if (refPrice === null) return [];

    // Sell a rung when the price has risen one step above the last trade.
    if (heldQty > 0n && close * 10000n >= refPrice * (10000n + STEP_BPS)) {
      if (heldValue >= MIN_NOTIONAL) {
        // Quantity worth exactly one rung at the latest close. value() is
        // qty * price / 10^7 in micro-USDC, so invert it - rounding UP:
        // a truncated quantity prices a hair under one rung, and the
        // harness rejects a partial sell under the minimum notional.
        let qty = (RUNG * 10_000_000n + close - 1n) / close;
        if (qty > heldQty) qty = heldQty;
        if (qty > 0n) {
          pendingOrder = true;
          return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIP_BPS }];
        }
      } else {
        // Remainder below one rung: empty the position (the harness allows
        // a sell under the minimum when it empties the position).
        pendingOrder = true;
        return [{ side: 'sell', symbol: SYMBOL, qty: heldQty, max_slippage_bps: MAX_SLIP_BPS }];
      }
    }

    // Buy a rung when the price has dipped one step below the last trade,
    // while cash remains and the position is not already ~all of equity.
    if (
      close * 10000n <= refPrice * (10000n - STEP_BPS) &&
      state.cash >= MIN_NOTIONAL &&
      heldValue < (equity * 999n) / 1000n
    ) {
      const notional = state.cash < RUNG ? state.cash : RUNG;
      if (notional >= MIN_NOTIONAL) {
        pendingOrder = true;
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIP_BPS }];
      }
    }

    return [];
  },
});
