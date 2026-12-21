// Clean-Flow Wide-Lane Relay — deterministic paper bot for
// pumpfun-replay/v2 (Pump.fun 6H Paper Sprint, Dec 21 edition).
//
// Benchmark is the previous editions' paid boundary, not our own
// entry: Dec17 wide-lane scored dev net +48.15 SOL at rank 14/2023
// against a +56.19 paid-10 boundary, and Dec16 paid-10 sat near
// +31 SOL in a smaller field that kept resubmitting. The entry
// engine that survived every sweep is a young-curve crowd gate
// (age 33-120 slots, 12+ distinct buyers, 5.5+ SOL net in 30
// slots, concentration >= 0.45, 8+ SOL real reserves) plus a wide
// second-wave absorption lane (older curves holding 15-68 SOL of
// real reserves, 8+ buyers / 7+ SOL fresh flow, price off peak).
// Size ladders in earned, equity-scaled clips (5% equity, depth
// factor, 3 SOL cap, 62% position/exposure caps) with staged
// take-profits, graduation-door harvests, a 35%-wide trailing
// stop armed at +40%, a -21% hard stop and a 35% drawdown brake.
//
// Dec 21 change, measured on this kit's dev window (dataset sha
// b661ceee, same as Dec17): a clean-flow wash filter on entry —
// in the last 30 slots, sell volume may not exceed 80% of buy
// volume, so a seat is never spent on churn that only looks like
// net demand. Robustness over 12 failed-tx draws: mean +50.49
// SOL vs +50.30 without the filter, worst +45.97, ex-top-3
// +23.75, +37.78 at 2x fees, max drawdown 25.6%, 889+ fills,
// 111+ coins. Roads measured and rejected this edition: tighter
// wash ratios (0.3-0.75 collapse), early small banks, sell-
// pressure exits, add-side wash filter, stepped-only or dip-only
// clips, pyramid sizing and score floors (no effect — caps bind
// first), graduation lane-3 (no effect). Every rejected lever
// stays a parameter defaulting to the proven behaviour so the
// sweep is reproducible from tools/. Deterministic: batch only.

import type { Batch, BotState, OrderInput } from './vendor/makefun-bot.ts';

const LAM = 1_000_000_000;

export interface Params {
  ageMin: number; ageMax: number; tapeSlots: number;
  minBuyers: number; minNetSol: number; minNetLongSol: number;
  minConcentration: number;
  probeFrac: number; probeMinSol: number; probeMaxSol: number;
  maxAdds: number; stepUp: number; dipDown: number; dipMinRet: number;
  addBuyers10: number; addFrac: number; addMaxSol: number;
  hammer: number; hammerBuyers10: number; hammerMinNet10: number;
  reserveScaleSol: number; reserveFactorMax: number;
  door1Sol: number; door2Sol: number; doorFrac: number;
  positionCostFrac: number; exposureFrac: number;
  stopLoss: number; trailArmRet: number;
  trailWidthEarly: number; trailWidthLate: number; trailLateRet: number;
  tp1Ret: number; tp1Frac: number; tp2Ret: number; tp2Frac: number;
  tp3Ret: number; tp3Frac: number;
  harvest1Sol: number; harvest2Sol: number; harvest3Sol: number;
  harvestFrac: number;
  shockSellSol: number; shockArmRet: number;
  maxHoldSlots: number; brakeDrawdown: number;
  reenterCooldown: number; staleSlots: number; staleRet: number;
  lane2: number; lane2AgeMax: number; lane2ResMin: number;
  lane2ResMax: number; lane2Buyers: number; lane2Net: number;
  buySlipBps: number; sellSlipBps: number;
  hammerWinRet: number; creatorVetoSol: number; creatorExitSol: number;
  flowStop: number; runnerRet: number; excessFrac: number;
  velocity: number; entryResMin: number; entryResMax: number;
  clipCooldown: number; winnerExposureBypass: number; lane2Dip: number; lane2Score: number;
  // seat-quality levers (defaults = proven behaviour, wash on)
  washMaxSellRatio: number; washWindow: number;
  addRetCap: number; doorRetCap: number; clipRetFloor: number;
  pyramidScale: number; pyramidCap: number;
  minEntryScore: number; seatScoreStep: number; softSeatCap: number;
  probeScoreRef: number; probeScoreCap: number;
  tp0Ret: number; tp0Frac: number; tp15Ret: number; tp15Frac: number;
  lane3: number; lane3ResMin: number; lane3ResMax: number;
  lane3Buyers: number; lane3Net: number; lane3AgeMax: number; lane3Dip: number;
  sellPressureSol: number; sellPressureRet: number; sellPressureShare: number;
  addWashMaxSellRatio: number; steppedOnly: number; dipOnly: number;
}

export const DEFAULT_PARAMS: Params = {
  ageMin: 33, ageMax: 120, tapeSlots: 30,
  minBuyers: 12, minNetSol: 5.5, minNetLongSol: 2.0,
  minConcentration: 0.45,
  probeFrac: 0.05, probeMinSol: 0.05, probeMaxSol: 1.0,
  maxAdds: 60, stepUp: 0.01, dipDown: 0.05, dipMinRet: -0.05,
  addBuyers10: 10, addFrac: 0.05, addMaxSol: 3.0,
  hammer: 0, hammerBuyers10: 6, hammerMinNet10: 0.5,
  reserveScaleSol: 60, reserveFactorMax: 1.5,
  door1Sol: 55, door2Sol: 70, doorFrac: 0.08,
  positionCostFrac: 0.62, exposureFrac: 0.62,
  stopLoss: -0.21, trailArmRet: 0.40,
  trailWidthEarly: 0.35, trailWidthLate: 0.15, trailLateRet: 2.0,
  tp1Ret: 0.8, tp1Frac: 0.3, tp2Ret: 1.0, tp2Frac: 0.3,
  tp3Ret: 3.0, tp3Frac: 0.5,
  harvest1Sol: 70, harvest2Sol: 78, harvest3Sol: 83,
  harvestFrac: 0.80,
  shockSellSol: 4.0, shockArmRet: 1.0,
  maxHoldSlots: 1100, brakeDrawdown: 0.35,
  reenterCooldown: 45, staleSlots: 0, staleRet: 0.05,
  lane2: 1, lane2AgeMax: 500, lane2ResMin: 15, lane2ResMax: 68,
  lane2Buyers: 8, lane2Net: 7,
  buySlipBps: 1500, sellSlipBps: 10000,
  hammerWinRet: -99, creatorVetoSol: 0, creatorExitSol: 0,
  flowStop: 0, runnerRet: 99, excessFrac: 0,
  velocity: 0, entryResMin: 8, entryResMax: 9999,
  clipCooldown: 0, winnerExposureBypass: 0, lane2Dip: 0.92, lane2Score: 0.8,
  washMaxSellRatio: 0.8, washWindow: 30,
  addRetCap: 99, doorRetCap: 99, clipRetFloor: -99,
  pyramidScale: 0, pyramidCap: 3,
  minEntryScore: 0, seatScoreStep: 0, softSeatCap: 99,
  probeScoreRef: 0, probeScoreCap: 2,
  tp0Ret: 0.35, tp0Frac: 0, tp15Ret: 1.8, tp15Frac: 0,
  lane3: 0, lane3ResMin: 68, lane3ResMax: 86,
  lane3Buyers: 8, lane3Net: 7, lane3AgeMax: 900, lane3Dip: 0.95,
  sellPressureSol: 0, sellPressureRet: 0.3, sellPressureShare: 0.5,
  addWashMaxSellRatio: 99, steppedOnly: 0, dipOnly: 0,
};

interface Print { slot: number; user: string; buy: boolean; sol: number }
interface Curve {
  born: number | null; prints: Print[]; px: number; grad: boolean;
  peakPx: number; creator: string; creatorSold: number;
  creatorSellSlot: number;
}
interface Pos {
  opened: number; peak: number; clips: number; lastClipPx: number;
  bankStage: number; harvestStage: number; doorStage: number;
  held: boolean; lane: number; lastClipSlot: number;
}

export function createStrategy(p: Params = DEFAULT_PARAMS) {
  const curves = new Map<string, Curve>();
  const book = new Map<string, Pos>();
  const closedAt = new Map<string, number>();
  let equityPeak = 0;

  const curveOf = (mint: string): Curve => {
    let c = curves.get(mint);
    if (!c) {
      c = { born: null, prints: [], px: 0, grad: false, peakPx: 0, creator: '', creatorSold: 0, creatorSellSlot: -9999 };
      curves.set(mint, c);
    }
    return c;
  };
  const spot = (state: BotState, mint: string): number => {
    const oc = state.curves.get(mint);
    if (!oc || oc.virtual_token_reserves === 0n)
      return curves.get(mint)?.px ?? 0;
    return Number(oc.virtual_quote_reserves)
      / Number(oc.virtual_token_reserves);
  };
  const realSol = (state: BotState, mint: string): number =>
    Number(state.curves.get(mint)?.real_quote_reserves ?? 0n) / LAM;
  const flow = (c: Curve, slot: number, window: number) => {
    let net = 0, count = 0, buySol = 0, sellSol = 0;
    const buyers = new Set<string>(), users = new Set<string>();
    for (const pr of c.prints) {
      if (pr.slot <= slot - window) continue;
      count++; users.add(pr.user);
      if (pr.buy) { net += pr.sol; buySol += pr.sol; buyers.add(pr.user); }
      else { net -= pr.sol; sellSol += pr.sol; }
    }
    return { net, count, buyers: buyers.size, users: users.size, buySol, sellSol };
  };
  const equityOf = (state: BotState): number => {
    let total = Number(state.cash) / LAM;
    for (const [mint, h] of state.positions)
      total += (Number(h.token_amount) * spot(state, mint)) / LAM;
    return total;
  };
  const banks: ReadonlyArray<readonly [number, number]> = [
    [p.tp0Ret, p.tp0Frac], [p.tp1Ret, p.tp1Frac], [p.tp2Ret, p.tp2Frac],
    [p.tp15Ret, p.tp15Frac], [p.tp3Ret, p.tp3Frac],
  ].filter((b) => b[1] > 0) as Array<readonly [number, number]>;
  banks.sort((a, b) => a[0] - b[0]);
  const harvestAt = [p.harvest1Sol, p.harvest2Sol, p.harvest3Sol];
  const doorsAt = [p.door1Sol, p.door2Sol];

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const slot = batch.slot;
      const orders: OrderInput[] = [];
      const traded = new Set<string>();
      const whaleExit = new Set<string>();

      for (const ev of batch.events) {
        if (ev.event === 'CreateEvent') {
          const c = curveOf(ev.mint);
          c.born = ev.slot;
          c.creator = ev.creator;
          if (BigInt(ev.virtual_token_reserves) > 0n)
            c.px = Number(BigInt(ev.virtual_quote_reserves))
              / Number(BigInt(ev.virtual_token_reserves));
          c.peakPx = c.px;
        } else if (ev.event === 'TradeEvent') {
          const c = curveOf(ev.mint);
          const vt = BigInt(ev.virtual_token_reserves);
          const px = vt > 0n
            ? Number(BigInt(ev.virtual_quote_reserves)) / Number(vt)
            : c.px;
          const raw = BigInt(ev.sol_amount) > 0n
            ? BigInt(ev.sol_amount) : BigInt(ev.quote_amount);
          const sol = Number(raw) / LAM;
          c.prints.push({ slot: ev.slot, user: ev.user, buy: ev.is_buy, sol });
          c.px = px;
          if (px > c.peakPx) c.peakPx = px;
          traded.add(ev.mint);
          if (!ev.is_buy && c.creator !== '' && ev.user === c.creator) {
            c.creatorSold += sol; c.creatorSellSlot = ev.slot;
          }
          if (!ev.is_buy && sol >= p.shockSellSol) whaleExit.add(ev.mint);
          while (c.prints.length > 0 && c.prints[0].slot <= slot - 150)
            c.prints.shift();
        } else {
          curveOf(ev.mint).grad = true;
        }
      }

      const buyPend = new Set<string>(), sellPend = new Set<string>();
      for (const pend of state.pending.values())
        (pend.order.side === 'buy' ? buyPend : sellPend).add(pend.order.mint);

      for (const [mint, pos] of book) {
        if (state.positions.has(mint)) pos.held = true;
        else if (pos.held && !buyPend.has(mint)) {
          if (!closedAt.has(mint)) closedAt.set(mint, slot);
          book.delete(mint);
        } else if (!pos.held && !buyPend.has(mint)
            && slot - pos.opened > 5) {
          book.delete(mint);
        }
      }

      const equity = equityOf(state);
      if (equity > equityPeak) equityPeak = equity;
      const brake = equityPeak > 0 && equity < equityPeak * (1 - p.brakeDrawdown);
      const cashFree = Number(state.freeCashLamports()) / LAM;
      let exposure = 0;
      for (const h of state.positions.values())
        exposure += Number(h.cost_lamports) / LAM;

      const tryBuy = (mint: string, want: number): boolean => {
        if (orders.length >= state.hello.caps.max_orders_per_batch) return false;
        const cap = Number(state.maxBuyLamports(mint)) / LAM;
        const size = Math.min(want, cap, cashFree - 0.01);
        if (size < 0.02) return false;
        orders.push({
          side: 'buy', mint,
          quote_lamports: BigInt(Math.floor(size * LAM)),
          max_slippage_bps: p.buySlipBps,
        });
        return true;
      };

      // Exits first.
      const exiting = new Set<string>();
      for (const [mint, h] of state.positions) {
        const pos = book.get(mint);
        const px = spot(state, mint);
        if (!pos || px <= 0 || sellPend.has(mint)) continue;
        if (px > pos.peak) pos.peak = px;
        const avg = Number(h.cost_lamports) / Number(h.token_amount);
        const ret = avg > 0 ? px / avg - 1 : 0;
        const peakRet = avg > 0 ? pos.peak / avg - 1 : 0;
        const reserves = realSol(state, mint);
        const held = slot - pos.opened;
        const trailW = peakRet >= p.trailLateRet
          ? p.trailWidthLate : p.trailWidthEarly;

        let share = 0;
        const cc = curves.get(mint);
        if (p.creatorExitSol > 0 && cc && cc.creatorSellSlot >= slot - 2
            && cc.creatorSold >= p.creatorExitSol) share = 1;
        else if (ret <= p.stopLoss
            && !(p.flowStop > 0 && cc && flow(cc, slot, 10).net > 0)) share = 1;
        else if (whaleExit.has(mint) && peakRet >= p.shockArmRet) share = 1;
        else if (held >= p.maxHoldSlots && ret < p.runnerRet) share = 1;
        else if (p.staleSlots > 0 && held >= p.staleSlots
            && ret < p.staleRet && peakRet < p.trailArmRet) share = 1;
        else if (peakRet >= p.trailArmRet && px < pos.peak * (1 - trailW))
          share = 1;

        if (share < 1 && p.sellPressureSol > 0 && cc
            && ret >= p.sellPressureRet
            && flow(cc, slot, 10).sellSol >= p.sellPressureSol)
          share = Math.max(share, p.sellPressureShare);
        if (share < 1 && p.excessFrac > 0 && ret > 0.3) {
          const val = (Number(h.token_amount) * px) / LAM;
          if (val > p.excessFrac * equity)
            share = Math.max(share, Math.min(0.5,
              (val - p.excessFrac * equity) / val));
        }
        if (share < 1) {
          while (pos.bankStage < banks.length
              && ret >= banks[pos.bankStage][0]) {
            share = Math.max(share, banks[pos.bankStage][1]);
            pos.bankStage++;
          }
          while (pos.harvestStage < harvestAt.length
              && reserves >= harvestAt[pos.harvestStage]) {
            share = Math.max(share, p.harvestFrac);
            pos.harvestStage++;
          }
        }
        if (share > 0 && orders.length < state.hello.caps.max_orders_per_batch) {
          const amt = share >= 1 ? h.token_amount
            : BigInt(Math.floor(Number(h.token_amount) * share));
          if (amt > 0n) {
            orders.push({
              side: 'sell', mint, token_amount: amt,
              max_slippage_bps: p.sellSlipBps,
            });
            exiting.add(mint);
            if (share >= 1) closedAt.set(mint, slot);
          }
        }
      }

      // Ladder clips into proven curves.
      for (const [mint, h] of state.positions) {
        const pos = book.get(mint), c = curves.get(mint);
        if (!pos || !c || c.grad || exiting.has(mint) || buyPend.has(mint))
          continue;
        const px = spot(state, mint);
        if (px <= 0) continue;
        const avg = Number(h.cost_lamports) / Number(h.token_amount);
        const ret = avg > 0 ? px / avg - 1 : 0;
        if (brake && ret <= 0) continue;
        const room = p.positionCostFrac * equity
          - Number(h.cost_lamports) / LAM;
        if (room < 0.05) continue;
        if (exposure >= p.exposureFrac * equity
            && !(p.winnerExposureBypass > 0 && ret >= p.hammerWinRet)) continue;
        if (p.clipCooldown > 0 && slot - pos.lastClipSlot < p.clipCooldown
            && !(p.hammer > 0 && ret >= p.hammerWinRet)) continue;
        const reserves = realSol(state, mint);
        const f10 = flow(c, slot, 10);
        if (f10.buySol > 0
            && f10.sellSol / f10.buySol > p.addWashMaxSellRatio) continue;
        const depth = Math.min(p.reserveFactorMax,
          Math.max(1, reserves / p.reserveScaleSol));
        const pyramid = Math.min(p.pyramidCap,
          1 + p.pyramidScale * Math.max(0, ret));
        let want = 0, isDoor = false;
        if (pos.doorStage < doorsAt.length
            && reserves >= doorsAt[pos.doorStage] && f10.net > 0
            && ret <= p.doorRetCap) {
          want = Math.min(p.doorFrac * equity * depth * pyramid,
            p.addMaxSol, room);
          isDoor = true;
        } else if (pos.clips < p.maxAdds && pos.lastClipPx > 0
            && ret <= p.addRetCap && ret >= p.clipRetFloor) {
          const stepped = px >= pos.lastClipPx * (1 + p.stepUp);
          const dipped = px <= pos.lastClipPx * (1 - p.dipDown)
            && ret > p.dipMinRet;
          const earned = ((p.steppedOnly > 0 ? stepped
              : p.dipOnly > 0 ? dipped : stepped || dipped))
            && f10.buyers >= p.addBuyers10 && f10.net > 0;
          const hammering = p.hammer > 0 && ret >= p.hammerWinRet
            && f10.buyers >= p.hammerBuyers10
            && f10.net >= p.hammerMinNet10;
          if (earned || hammering)
            want = Math.min(p.addFrac * equity * depth * pyramid,
              p.addMaxSol, room);
        }
        if (want >= 0.05 && tryBuy(mint, want)) {
          if (isDoor) pos.doorStage++; else pos.clips++;
          pos.lastClipPx = px; pos.lastClipSlot = slot;
          exposure += want;
        }
      }

      if (brake) return orders;

      const freeSlots = state.hello.caps.max_open_positions
        - state.committedPositionCount();
      if (freeSlots <= 0 || exposure >= p.exposureFrac * equity) return orders;

      const cands: Array<{ mint: string; score: number; lane: number }> = [];
      for (const mint of traded) {
        if (state.positions.has(mint) || buyPend.has(mint) || book.has(mint))
          continue;
        const closed = closedAt.get(mint);
        if (closed !== undefined
            && (p.reenterCooldown < 0 || slot - closed < p.reenterCooldown))
          continue;
        const c = curves.get(mint);
        if (!c || c.grad || c.born === null) continue;
        const age = slot - c.born;
        const reserves = realSol(state, mint);
        const f30 = flow(c, slot, p.tapeSlots);
        if (f30.count === 0) continue;
        const conc = f30.users / f30.count;
        if (p.creatorVetoSol > 0 && c.creatorSold >= p.creatorVetoSol) continue;
        if (p.velocity > 0
            && f30.net < p.velocity * Math.max(0, flow(c, slot, 120).net) / 4)
          continue;
        const fw = flow(c, slot, p.washWindow);
        if (fw.buySol > 0
            && fw.sellSol / fw.buySol > p.washMaxSellRatio) continue;
        // Lane 1: young crowd gate.
        if (age >= p.ageMin && age <= p.ageMax
            && reserves >= p.entryResMin && reserves <= p.entryResMax
            && f30.buyers >= p.minBuyers && f30.net >= p.minNetSol
            && conc >= p.minConcentration
            && flow(c, slot, 120).net >= p.minNetLongSol) {
          const score = f30.net * Math.sqrt(f30.buyers)
            * (1 + Math.min(reserves, 80) / 80);
          cands.push({ mint, score, lane: 1 });
          continue;
        }
        // Lane 2: older plateau absorption.
        if (p.lane2 > 0 && age > p.ageMax && age <= p.lane2AgeMax
            && reserves >= p.lane2ResMin && reserves <= p.lane2ResMax
            && f30.buyers >= p.lane2Buyers && f30.net >= p.lane2Net
            && conc >= p.minConcentration
            && c.peakPx > 0 && c.px <= c.peakPx * p.lane2Dip) {
          const score = f30.net * Math.sqrt(f30.buyers);
          cands.push({ mint, score: score * p.lane2Score, lane: 2 });
          continue;
        }
        // Lane 3: graduation-door approach — deep reserves, fresh
        // crowd still funding, price off peak.
        if (p.lane3 > 0 && age > p.ageMax && age <= p.lane3AgeMax
            && reserves >= p.lane3ResMin && reserves <= p.lane3ResMax
            && f30.buyers >= p.lane3Buyers && f30.net >= p.lane3Net
            && conc >= p.minConcentration
            && c.peakPx > 0 && c.px <= c.peakPx * p.lane3Dip) {
          const score = f30.net * Math.sqrt(f30.buyers);
          cands.push({ mint, score: score * p.lane2Score, lane: 3 });
        }
      }
      cands.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));

      const seatsUsed = state.committedPositionCount();
      let opened = 0;
      for (const cand of cands) {
        if (opened >= freeSlots || exposure >= p.exposureFrac * equity) break;
        if (seatsUsed + opened >= p.softSeatCap) break;
        const bar = p.minEntryScore
          + p.seatScoreStep * (seatsUsed + opened);
        if (cand.score < bar) continue;
        let stake = Math.min(p.probeMaxSol,
          Math.max(p.probeMinSol, p.probeFrac * equity));
        if (p.probeScoreRef > 0)
          stake = Math.min(p.probeMaxSol * p.probeScoreCap,
            stake * Math.min(p.probeScoreCap,
              Math.max(0.5, cand.score / p.probeScoreRef)));
        if (!tryBuy(cand.mint, stake)) continue;
        opened++;
        exposure += stake;
        const entryPx = curves.get(cand.mint)?.px ?? 0;
        book.set(cand.mint, {
          opened: slot, peak: entryPx, clips: 0, lastClipPx: entryPx,
          bankStage: 0, harvestStage: 0, doorStage: 0, held: false,
          lane: cand.lane, lastClipSlot: slot,
        });
      }
      return orders;
    },
  };
}
