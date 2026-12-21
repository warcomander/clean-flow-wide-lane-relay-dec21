import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';
const kit = process.argv[2]!;
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('pilot-pumpfun-replay', 'dev', ds.sha256));
for (const label of process.argv.slice(3)) {
  const [name, json] = label.split('=', 2) as [string, string];
  const params = { ...DEFAULT_PARAMS, ...(JSON.parse(json) as Partial<Params>) };
  const nets: number[] = []; let ex = 0, dd = 0, fills = 1e9, coins = 1e9;
  for (let k = 1; k <= 12; k++) {
    const r = simulate(ds, hello, createStrategy(params), { failKey: BigInt(k * 111) });
    const net = Number(r.netPnl) / 1e9; nets.push(net);
    const pnls = r.trips.map(t => Number(t.pnl) / 1e9).sort((a, b) => b - a);
    ex += (net - (pnls[0] ?? 0) - (pnls[1] ?? 0) - (pnls[2] ?? 0)) / 12;
    dd = Math.max(dd, r.maxDrawdown); fills = Math.min(fills, r.fills); coins = Math.min(coins, r.mints);
  }
  nets.sort((a, b) => a - b);
  const mean = nets.reduce((a, b) => a + b, 0) / nets.length;
  const twoX = Number(simulate(ds, hello, createStrategy(params), { feeMultiplier: 2n }).netPnl) / 1e9;
  console.log(`${name} mean12 ${mean.toFixed(3)} worst ${nets[0]!.toFixed(3)} p25 ${nets[3]!.toFixed(3)} median ${nets[6]!.toFixed(3)} exTop3 ${ex.toFixed(3)} 2x ${twoX.toFixed(3)} fills>=${fills} coins>=${coins} dd<=${dd.toFixed(3)}`);
}
