// Offline backtest of strategy.ts on the kit's dev window with the
// kit pilot's local engine port (tools/sim.ts, import path adjusted).
//   node tools/backtest.ts <kit dir> ['{"addFrac":0.04}'] [--trips]
// Local research only; the bot never imports this file.

import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
if (kit === undefined) {
  console.error('usage: node tools/backtest.ts <kit dir> [params json] [--trips]');
  process.exit(2);
}
const overrides = process.argv[3] !== undefined && process.argv[3].startsWith('{')
  ? (JSON.parse(process.argv[3]) as Partial<Params>) : {};
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('pilot-pumpfun-replay', 'dev', ds.sha256));
const params = { ...DEFAULT_PARAMS, ...overrides };
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(6);

const r = simulate(ds, hello, createStrategy(params));
const pnls = r.trips.map((t) => Number(t.pnl) / 1e9).sort((a, b) => b - a);
const net = Number(r.netPnl) / 1e9;
console.log(`net ${sol(r.netPnl)} SOL  fills ${r.fills}  coins ${r.mints}  trips ${r.trips.length}  wins ${r.trips.filter((t) => t.pnl > 0n).length}  dd ${r.maxDrawdown.toFixed(4)}  rejected ${r.rejected} ${JSON.stringify(r.rejectReasons)}  failed ${r.failed}`);
console.log(`exTop1 ${(net - (pnls[0] ?? 0)).toFixed(3)}  exTop3 ${(net - (pnls[0] ?? 0) - (pnls[1] ?? 0) - (pnls[2] ?? 0)).toFixed(3)}  top3 ${pnls.slice(0, 3).map((x) => x.toFixed(2)).join('/')}`);
const noFail = simulate(ds, hello, createStrategy(params), { failKey: null });
const twoX = simulate(ds, hello, createStrategy(params), { feeMultiplier: 2n });
console.log(`without failed txs ${sol(noFail.netPnl)}  at 2x fees ${sol(twoX.netPnl)}`);
if (process.argv.includes('--trips')) {
  for (const t of r.trips) console.log(t.mint, t.open, t.close - t.open, sol(t.pnl));
}
