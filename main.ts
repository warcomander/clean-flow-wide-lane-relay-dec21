// Clean-Flow Wide-Lane Relay entrypoint.
// The grader runs `node main.ts` with no arguments and no network.
// The vendored shim streams hello/batch/orders/slot events in;
// strategy.ts makes every trading decision.
import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy } from './strategy.ts';

await runBot(createStrategy());
