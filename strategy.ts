// Clean-Flow Wide-Lane Relay (Dec 21 edition), pumpfun-replay/v2.
//
// Two entry lanes share one sizing/exit engine:
//  lane A "young crowd": curve aged 33-120 slots, at least 8 SOL of
//    real reserves, 12+ distinct buyers and 5.5+ SOL net buying in
//    the last 30 slots, distinct-user concentration at least 0.45,
//    and 2+ SOL net over 120 slots.
//  lane B "absorption": older curve (to slot 500) holding 15-68
//    SOL real reserves, 8+ buyers / 7+ SOL net in 30 slots, spot at
//    most 92% of its peak.
// Both lanes first pass the clean-flow filter added this edition:
// sell volume over 30 slots must stay under 80% of buy volume, so
// churn dressed as demand never spends one of the five seats.
// Probes are 5% of equity (cap 1 SOL); proven curves receive
// earned clips of 5% equity scaled by reserve depth (cap 3 SOL)
// on +1% steps or -5% dips while fresh flow stays positive, plus
// graduation-door clips at 55/70 SOL reserves. Position cost and
// total exposure are each capped at 62% of equity. Exits: -21%
// stop, whale-sell shock exit once up 100%, 1100-slot max hold,
// trailing stop armed at +40% (35% wide, 15% past +200%), banks
// of 30/30/50% at +80/+100/+300%, 80% harvests at 70/78/83 SOL
// reserves, 35% equity drawdown brake, 45-slot re-entry cooldown.
//
// Evidence on this kit's dev window (dataset b661ceee): 12
// failed-tx draws mean +50.49 SOL, worst +45.97, ex-top-3 +23.75,
// +37.78 at double fees, drawdown at most 25.6%, 889+ fills over
// 111+ coins; grader-condition grade-local +51.76 SOL. Swept and
// rejected: wash ratios 0.3-0.75, early banks, sell-pressure
// exits, add-side wash, stepped-only/dip-only clips, pyramid
// sizing, score floors, a third graduation lane. Rejected levers
// remain parameters defaulting to the shipped behaviour.
// Deterministic: only the batch stream is read.

import type { Batch, BotState, OrderInput } from './vendor/makefun-bot.ts';

const LAMPORTS = 1e9;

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
  ageMin: 33, ageMax: 120, tapeSlots: 30, minBuyers: 12,
  minNetSol: 5.5, minNetLongSol: 2, minConcentration: 0.45,
  probeFrac: 0.05, probeMinSol: 0.05, probeMaxSol: 1,
  maxAdds: 60, stepUp: 0.01, dipDown: 0.05, dipMinRet: -0.05,
  addBuyers10: 10, addFrac: 0.05, addMaxSol: 3,
  hammer: 0, hammerBuyers10: 6, hammerMinNet10: 0.5,
  reserveScaleSol: 60, reserveFactorMax: 1.5,
  door1Sol: 55, door2Sol: 70, doorFrac: 0.08,
  positionCostFrac: 0.62, exposureFrac: 0.62,
  stopLoss: -0.21, trailArmRet: 0.4, trailWidthEarly: 0.35,
  trailWidthLate: 0.15, trailLateRet: 2,
  tp1Ret: 0.8, tp1Frac: 0.3, tp2Ret: 1, tp2Frac: 0.3,
  tp3Ret: 3, tp3Frac: 0.5,
  harvest1Sol: 70, harvest2Sol: 78, harvest3Sol: 83, harvestFrac: 0.8,
  shockSellSol: 4, shockArmRet: 1, maxHoldSlots: 1100,
  brakeDrawdown: 0.35, reenterCooldown: 45,
  staleSlots: 0, staleRet: 0.05,
  lane2: 1, lane2AgeMax: 500, lane2ResMin: 15, lane2ResMax: 68,
  lane2Buyers: 8, lane2Net: 7,
  buySlipBps: 1500, sellSlipBps: 10000,
  hammerWinRet: -99, creatorVetoSol: 0, creatorExitSol: 0,
  flowStop: 0, runnerRet: 99, excessFrac: 0, velocity: 0,
  entryResMin: 8, entryResMax: 9999, clipCooldown: 0,
  winnerExposureBypass: 0, lane2Dip: 0.92, lane2Score: 0.8,
  washMaxSellRatio: 0.8, washWindow: 30,
  addRetCap: 99, doorRetCap: 99, clipRetFloor: -99,
  pyramidScale: 0, pyramidCap: 3, minEntryScore: 0,
  seatScoreStep: 0, softSeatCap: 99, probeScoreRef: 0,
  probeScoreCap: 2, tp0Ret: 0.35, tp0Frac: 0,
  tp15Ret: 1.8, tp15Frac: 0,
  lane3: 0, lane3ResMin: 68, lane3ResMax: 86, lane3Buyers: 8,
  lane3Net: 7, lane3AgeMax: 900, lane3Dip: 0.95,
  sellPressureSol: 0, sellPressureRet: 0.3, sellPressureShare: 0.5,
  addWashMaxSellRatio: 99, steppedOnly: 0, dipOnly: 0,
};

type Tape = { slot: number; user: string; buy: boolean; sol: number };
type CurveState = {
  bornAt: number | null; tape: Tape[]; lastPx: number; peakPx: number;
  graduated: boolean; creator: string; creatorSoldSol: number;
  creatorSellSlot: number;
};
type Seat = {
  openedAt: number; peakPx: number; clipsUsed: number;
  lastClipPx: number; lastClipSlot: number; bankIdx: number;
  harvestIdx: number; doorIdx: number; filled: boolean; lane: number;
};

export function createStrategy(cfg: Params = DEFAULT_PARAMS) {
  const curves = new Map<string, CurveState>();
  const seats = new Map<string, Seat>();
  const closedAtSlot = new Map<string, number>();
  let peakEquity = 0;

  const ensureCurve = (mint: string): CurveState => {
    let found = curves.get(mint);
    if (found === undefined) {
      found = {
        bornAt: null, tape: [], lastPx: 0, peakPx: 0, graduated: false,
        creator: '', creatorSoldSol: 0, creatorSellSlot: -9999,
      };
      curves.set(mint, found);
    }
    return found;
  };
  const spotPrice = (state: BotState, mint: string): number => {
    const onChain = state.curves.get(mint);
    if (onChain === undefined || onChain.virtual_token_reserves === 0n) {
      return curves.get(mint)?.lastPx ?? 0;
    }
    return Number(onChain.virtual_quote_reserves)
      / Number(onChain.virtual_token_reserves);
  };
  const reserveSol = (state: BotState, mint: string): number =>
    Number(state.curves.get(mint)?.real_quote_reserves ?? 0n) / LAMPORTS;
  const windowFlow = (curve: CurveState, now: number, span: number) => {
    let netSol = 0, printCount = 0, boughtSol = 0, soldSol = 0;
    const buyerSet = new Set<string>(), userSet = new Set<string>();
    for (const print of curve.tape) {
      if (print.slot <= now - span) continue;
      printCount += 1;
      userSet.add(print.user);
      if (print.buy) {
        netSol += print.sol; boughtSol += print.sol;
        buyerSet.add(print.user);
      } else {
        netSol -= print.sol; soldSol += print.sol;
      }
    }
    return {
      net: netSol, count: printCount, buyers: buyerSet.size,
      users: userSet.size, buySol: boughtSol, sellSol: soldSol,
    };
  };
  const markEquity = (state: BotState): number => {
    let totalSol = Number(state.cash) / LAMPORTS;
    for (const [mint, holding] of state.positions) {
      totalSol += Number(holding.token_amount)
        * spotPrice(state, mint) / LAMPORTS;
    }
    return totalSol;
  };
  const bankRungs = ([
    [cfg.tp0Ret, cfg.tp0Frac], [cfg.tp1Ret, cfg.tp1Frac],
    [cfg.tp2Ret, cfg.tp2Frac], [cfg.tp15Ret, cfg.tp15Frac],
    [cfg.tp3Ret, cfg.tp3Frac],
  ] as Array<[number, number]>)
    .filter((rung) => rung[1] > 0)
    .sort((left, right) => left[0] - right[0]);
  const harvestLevels = [cfg.harvest1Sol, cfg.harvest2Sol, cfg.harvest3Sol];
  const doorLevels = [cfg.door1Sol, cfg.door2Sol];

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const outgoing: OrderInput[] = [];
      const touchedMints = new Set<string>();
      const whaleSoldMints = new Set<string>();

      for (const event of batch.events) {
        if (event.event === 'CreateEvent') {
          const curve = ensureCurve(event.mint);
          curve.bornAt = event.slot;
          curve.creator = event.creator;
          const tokenReserve = BigInt(event.virtual_token_reserves);
          if (tokenReserve > 0n) {
            curve.lastPx = Number(BigInt(event.virtual_quote_reserves))
              / Number(tokenReserve);
          }
          curve.peakPx = curve.lastPx;
        } else if (event.event === 'TradeEvent') {
          const curve = ensureCurve(event.mint);
          const tokenReserve = BigInt(event.virtual_token_reserves);
          const tradePx = tokenReserve > 0n
            ? Number(BigInt(event.virtual_quote_reserves))
              / Number(tokenReserve)
            : curve.lastPx;
          const rawAmount = BigInt(event.sol_amount) > 0n
            ? BigInt(event.sol_amount) : BigInt(event.quote_amount);
          const tradeSol = Number(rawAmount) / LAMPORTS;
          curve.tape.push({
            slot: event.slot, user: event.user,
            buy: event.is_buy, sol: tradeSol,
          });
          curve.lastPx = tradePx;
          curve.peakPx = Math.max(curve.peakPx, tradePx);
          touchedMints.add(event.mint);
          if (!event.is_buy && curve.creator !== ''
              && event.user === curve.creator) {
            curve.creatorSoldSol += tradeSol;
            curve.creatorSellSlot = event.slot;
          }
          if (!event.is_buy && tradeSol >= cfg.shockSellSol) {
            whaleSoldMints.add(event.mint);
          }
          while (curve.tape.length > 0
              && curve.tape[0].slot <= now - 150) {
            curve.tape.shift();
          }
        } else {
          ensureCurve(event.mint).graduated = true;
        }
      }

      const pendingBuys = new Set<string>();
      const pendingSells = new Set<string>();
      for (const pending of state.pending.values()) {
        const bucket = pending.order.side === 'buy'
          ? pendingBuys : pendingSells;
        bucket.add(pending.order.mint);
      }

      for (const [mint, seat] of seats) {
        if (state.positions.has(mint)) {
          seat.filled = true;
        } else if (seat.filled && !pendingBuys.has(mint)) {
          if (!closedAtSlot.has(mint)) closedAtSlot.set(mint, now);
          seats.delete(mint);
        } else if (!seat.filled && !pendingBuys.has(mint)
            && now - seat.openedAt > 5) {
          seats.delete(mint);
        }
      }

      const equitySol = markEquity(state);
      peakEquity = Math.max(peakEquity, equitySol);
      const brakeOn = peakEquity > 0
        && equitySol < peakEquity * (1 - cfg.brakeDrawdown);
      const freeCashSol = Number(state.freeCashLamports()) / LAMPORTS;
      let exposureSol = 0;
      for (const holding of state.positions.values()) {
        exposureSol += Number(holding.cost_lamports) / LAMPORTS;
      }

      const placeBuy = (mint: string, wantedSol: number): boolean => {
        if (outgoing.length >= state.hello.caps.max_orders_per_batch) {
          return false;
        }
        const sizeCap = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        const sizeSol = Math.min(wantedSol, sizeCap, freeCashSol - 0.01);
        if (sizeSol < 0.02) return false;
        outgoing.push({
          side: 'buy', mint,
          quote_lamports: BigInt(Math.floor(sizeSol * LAMPORTS)),
          max_slippage_bps: cfg.buySlipBps,
        });
        return true;
      };

      // Phase 1: exits and partial banks/harvests.
      const exitingMints = new Set<string>();
      for (const [mint, holding] of state.positions) {
        const seat = seats.get(mint);
        const pxNow = spotPrice(state, mint);
        if (seat === undefined || pxNow <= 0 || pendingSells.has(mint)) {
          continue;
        }
        seat.peakPx = Math.max(seat.peakPx, pxNow);
        const avgCost = Number(holding.cost_lamports)
          / Number(holding.token_amount);
        const returnNow = avgCost > 0 ? pxNow / avgCost - 1 : 0;
        const peakReturn = avgCost > 0 ? seat.peakPx / avgCost - 1 : 0;
        const reservesNow = reserveSol(state, mint);
        const heldSlots = now - seat.openedAt;
        const trailWidth = peakReturn >= cfg.trailLateRet
          ? cfg.trailWidthLate : cfg.trailWidthEarly;
        const curveHere = curves.get(mint);

        let sellShare = 0;
        if (cfg.creatorExitSol > 0 && curveHere !== undefined
            && curveHere.creatorSellSlot >= now - 2
            && curveHere.creatorSoldSol >= cfg.creatorExitSol) {
          sellShare = 1;
        } else if (returnNow <= cfg.stopLoss
            && !(cfg.flowStop > 0 && curveHere !== undefined
              && windowFlow(curveHere, now, 10).net > 0)) {
          sellShare = 1;
        } else if (whaleSoldMints.has(mint)
            && peakReturn >= cfg.shockArmRet) {
          sellShare = 1;
        } else if (heldSlots >= cfg.maxHoldSlots
            && returnNow < cfg.runnerRet) {
          sellShare = 1;
        } else if (cfg.staleSlots > 0 && heldSlots >= cfg.staleSlots
            && returnNow < cfg.staleRet
            && peakReturn < cfg.trailArmRet) {
          sellShare = 1;
        } else if (peakReturn >= cfg.trailArmRet
            && pxNow < seat.peakPx * (1 - trailWidth)) {
          sellShare = 1;
        }

        if (sellShare < 1 && cfg.sellPressureSol > 0
            && curveHere !== undefined
            && returnNow >= cfg.sellPressureRet
            && windowFlow(curveHere, now, 10).sellSol
              >= cfg.sellPressureSol) {
          sellShare = Math.max(sellShare, cfg.sellPressureShare);
        }
        if (sellShare < 1 && cfg.excessFrac > 0 && returnNow > 0.3) {
          const positionValue = Number(holding.token_amount)
            * pxNow / LAMPORTS;
          if (positionValue > cfg.excessFrac * equitySol) {
            sellShare = Math.max(sellShare, Math.min(0.5,
              (positionValue - cfg.excessFrac * equitySol)
                / positionValue));
          }
        }
        if (sellShare < 1) {
          while (seat.bankIdx < bankRungs.length
              && returnNow >= bankRungs[seat.bankIdx][0]) {
            sellShare = Math.max(sellShare, bankRungs[seat.bankIdx][1]);
            seat.bankIdx += 1;
          }
          while (seat.harvestIdx < harvestLevels.length
              && reservesNow >= harvestLevels[seat.harvestIdx]) {
            sellShare = Math.max(sellShare, cfg.harvestFrac);
            seat.harvestIdx += 1;
          }
        }
        if (sellShare > 0
            && outgoing.length < state.hello.caps.max_orders_per_batch) {
          const tokenAmount = sellShare >= 1
            ? holding.token_amount
            : BigInt(Math.floor(
              Number(holding.token_amount) * sellShare));
          if (tokenAmount > 0n) {
            outgoing.push({
              side: 'sell', mint, token_amount: tokenAmount,
              max_slippage_bps: cfg.sellSlipBps,
            });
            exitingMints.add(mint);
            if (sellShare >= 1) closedAtSlot.set(mint, now);
          }
        }
      }

      // Phase 2: earned clips and graduation-door clips.
      for (const [mint, holding] of state.positions) {
        const seat = seats.get(mint);
        const curve = curves.get(mint);
        if (seat === undefined || curve === undefined || curve.graduated
            || exitingMints.has(mint) || pendingBuys.has(mint)) {
          continue;
        }
        const pxNow = spotPrice(state, mint);
        if (pxNow <= 0) continue;
        const avgCost = Number(holding.cost_lamports)
          / Number(holding.token_amount);
        const returnNow = avgCost > 0 ? pxNow / avgCost - 1 : 0;
        if (brakeOn && returnNow <= 0) continue;
        const costRoom = cfg.positionCostFrac * equitySol
          - Number(holding.cost_lamports) / LAMPORTS;
        if (costRoom < 0.05) continue;
        const exposureFull = exposureSol >= cfg.exposureFrac * equitySol;
        if (exposureFull
            && !(cfg.winnerExposureBypass > 0
              && returnNow >= cfg.hammerWinRet)) {
          continue;
        }
        if (cfg.clipCooldown > 0
            && now - seat.lastClipSlot < cfg.clipCooldown
            && !(cfg.hammer > 0 && returnNow >= cfg.hammerWinRet)) {
          continue;
        }
        const reservesNow = reserveSol(state, mint);
        const flow10 = windowFlow(curve, now, 10);
        if (flow10.buySol > 0
            && flow10.sellSol / flow10.buySol
              > cfg.addWashMaxSellRatio) {
          continue;
        }
        const depthFactor = Math.min(cfg.reserveFactorMax,
          Math.max(1, reservesNow / cfg.reserveScaleSol));
        const pyramidFactor = Math.min(cfg.pyramidCap,
          1 + cfg.pyramidScale * Math.max(0, returnNow));
        let clipSol = 0;
        let isDoorClip = false;
        if (seat.doorIdx < doorLevels.length
            && reservesNow >= doorLevels[seat.doorIdx]
            && flow10.net > 0 && returnNow <= cfg.doorRetCap) {
          clipSol = Math.min(
            cfg.doorFrac * equitySol * depthFactor * pyramidFactor,
            cfg.addMaxSol, costRoom);
          isDoorClip = true;
        } else if (seat.clipsUsed < cfg.maxAdds && seat.lastClipPx > 0
            && returnNow <= cfg.addRetCap
            && returnNow >= cfg.clipRetFloor) {
          const steppedUp = pxNow >= seat.lastClipPx * (1 + cfg.stepUp);
          const dippedDown = pxNow <= seat.lastClipPx * (1 - cfg.dipDown)
            && returnNow > cfg.dipMinRet;
          const moveEarned = cfg.steppedOnly > 0 ? steppedUp
            : cfg.dipOnly > 0 ? dippedDown : steppedUp || dippedDown;
          const clipEarned = moveEarned
            && flow10.buyers >= cfg.addBuyers10 && flow10.net > 0;
          const hammering = cfg.hammer > 0
            && returnNow >= cfg.hammerWinRet
            && flow10.buyers >= cfg.hammerBuyers10
            && flow10.net >= cfg.hammerMinNet10;
          if (clipEarned || hammering) {
            clipSol = Math.min(
              cfg.addFrac * equitySol * depthFactor * pyramidFactor,
              cfg.addMaxSol, costRoom);
          }
        }
        if (clipSol >= 0.05 && placeBuy(mint, clipSol)) {
          if (isDoorClip) seat.doorIdx += 1;
          else seat.clipsUsed += 1;
          seat.lastClipPx = pxNow;
          seat.lastClipSlot = now;
          exposureSol += clipSol;
        }
      }

      if (brakeOn) return outgoing;

      // Phase 3: spend free seats on the best gated candidates.
      const freeSeatCount = state.hello.caps.max_open_positions
        - state.committedPositionCount();
      if (freeSeatCount <= 0
          || exposureSol >= cfg.exposureFrac * equitySol) {
        return outgoing;
      }

      type Candidate = { mint: string; score: number; lane: number };
      const candidates: Candidate[] = [];
      for (const mint of touchedMints) {
        if (state.positions.has(mint) || pendingBuys.has(mint)
            || seats.has(mint)) {
          continue;
        }
        const closedSlot = closedAtSlot.get(mint);
        if (closedSlot !== undefined
            && (cfg.reenterCooldown < 0
              || now - closedSlot < cfg.reenterCooldown)) {
          continue;
        }
        const curve = curves.get(mint);
        if (curve === undefined || curve.graduated
            || curve.bornAt === null) {
          continue;
        }
        const ageSlots = now - curve.bornAt;
        const reservesNow = reserveSol(state, mint);
        const flow30 = windowFlow(curve, now, cfg.tapeSlots);
        if (flow30.count === 0) continue;
        const concentration = flow30.users / flow30.count;
        if (cfg.creatorVetoSol > 0
            && curve.creatorSoldSol >= cfg.creatorVetoSol) {
          continue;
        }
        if (cfg.velocity > 0
            && flow30.net < cfg.velocity
              * Math.max(0, windowFlow(curve, now, 120).net) / 4) {
          continue;
        }
        const washFlow = windowFlow(curve, now, cfg.washWindow);
        if (washFlow.buySol > 0
            && washFlow.sellSol / washFlow.buySol
              > cfg.washMaxSellRatio) {
          continue;
        }
        const youngCrowd = ageSlots >= cfg.ageMin
          && ageSlots <= cfg.ageMax
          && reservesNow >= cfg.entryResMin
          && reservesNow <= cfg.entryResMax
          && flow30.buyers >= cfg.minBuyers
          && flow30.net >= cfg.minNetSol
          && concentration >= cfg.minConcentration
          && windowFlow(curve, now, 120).net >= cfg.minNetLongSol;
        if (youngCrowd) {
          const crowdScore = flow30.net * Math.sqrt(flow30.buyers)
            * (1 + Math.min(reservesNow, 80) / 80);
          candidates.push({ mint, score: crowdScore, lane: 1 });
          continue;
        }
        const absorption = cfg.lane2 > 0 && ageSlots > cfg.ageMax
          && ageSlots <= cfg.lane2AgeMax
          && reservesNow >= cfg.lane2ResMin
          && reservesNow <= cfg.lane2ResMax
          && flow30.buyers >= cfg.lane2Buyers
          && flow30.net >= cfg.lane2Net
          && concentration >= cfg.minConcentration
          && curve.peakPx > 0
          && curve.lastPx <= curve.peakPx * cfg.lane2Dip;
        if (absorption) {
          const absorbScore = flow30.net * Math.sqrt(flow30.buyers);
          candidates.push({
            mint, score: absorbScore * cfg.lane2Score, lane: 2,
          });
          continue;
        }
        const doorApproach = cfg.lane3 > 0 && ageSlots > cfg.ageMax
          && ageSlots <= cfg.lane3AgeMax
          && reservesNow >= cfg.lane3ResMin
          && reservesNow <= cfg.lane3ResMax
          && flow30.buyers >= cfg.lane3Buyers
          && flow30.net >= cfg.lane3Net
          && concentration >= cfg.minConcentration
          && curve.peakPx > 0
          && curve.lastPx <= curve.peakPx * cfg.lane3Dip;
        if (doorApproach) {
          const doorScore = flow30.net * Math.sqrt(flow30.buyers);
          candidates.push({
            mint, score: doorScore * cfg.lane2Score, lane: 3,
          });
        }
      }
      candidates.sort((left, right) => right.score - left.score
        || (left.mint < right.mint ? -1 : 1));

      const seatsTaken = state.committedPositionCount();
      let seatsOpened = 0;
      for (const candidate of candidates) {
        if (seatsOpened >= freeSeatCount
            || exposureSol >= cfg.exposureFrac * equitySol) {
          break;
        }
        if (seatsTaken + seatsOpened >= cfg.softSeatCap) break;
        const scoreBar = cfg.minEntryScore
          + cfg.seatScoreStep * (seatsTaken + seatsOpened);
        if (candidate.score < scoreBar) continue;
        let probeSol = Math.min(cfg.probeMaxSol,
          Math.max(cfg.probeMinSol, cfg.probeFrac * equitySol));
        if (cfg.probeScoreRef > 0) {
          probeSol = Math.min(cfg.probeMaxSol * cfg.probeScoreCap,
            probeSol * Math.min(cfg.probeScoreCap,
              Math.max(0.5, candidate.score / cfg.probeScoreRef)));
        }
        if (!placeBuy(candidate.mint, probeSol)) continue;
        seatsOpened += 1;
        exposureSol += probeSol;
        const entryPx = curves.get(candidate.mint)?.lastPx ?? 0;
        seats.set(candidate.mint, {
          openedAt: now, peakPx: entryPx, clipsUsed: 0,
          lastClipPx: entryPx, lastClipSlot: now, bankIdx: 0,
          harvestIdx: 0, doorIdx: 0, filled: false, lane: candidate.lane,
        });
      }
      return outgoing;
    },
  };
}
