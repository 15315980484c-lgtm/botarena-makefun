// Computes the real data shown in the screenshots, using the app's own engine.
// Usage: node tools/shots-data.mjs  -> writes tools/shots-data.json
import { writeFileSync } from 'node:fs';
import { BOTS, botById, playDuel, leaderboard, compareVersions } from '../game/src/engine.js';

const duel = playDuel({ seed: 'arena-42', botA: 'taktik-v2', botB: 'zufall-fix' });
const league = leaderboard(['league-1', 'league-2']);
const compare = compareVersions({});

const name = (id) => botById(id).name;
const data = {
  bots: BOTS.map((b) => ({ id: b.id, name: b.name, tagline: b.tagline })),
  duel: {
    seed: duel.seed, hash: duel.hash, result: duel.result,
    first: name(duel.bots.first), second: name(duel.bots.second),
    totals: { first: duel.totals[duel.bots.first], second: duel.totals[duel.bots.second] },
    entries: duel.entries.map((e) => ({
      leg: e.leg, n: e.orderIndex + 1, size: e.order.size, ceiling: e.order.ceiling, cost: e.order.cost,
      seatA: name(e.seatA), seatB: name(e.seatB), bidA: e.bidA, bidB: e.bidB,
      validA: e.validA, validB: e.validB, winner: e.winner ? name(e.winner) : null,
      winnerSeat: e.winnerSeat, profit: e.profit, explanation: e.explanation,
      capacityAfter: e.capacityAfter,
      running: { first: e.runningTotals[duel.bots.first], second: e.runningTotals[duel.bots.second] },
    })),
  },
  league: { seeds: league.seeds, duels: league.duels.length, rows: league.rows },
  compare: {
    nameX: name(compare.versionX), nameY: name(compare.versionY),
    totalX: compare.totalX, totalY: compare.totalY, diff: compare.diff,
    winsX: compare.winsX, winsY: compare.winsY,
    matches: compare.matches.map((m) => ({ ...m, opponent: name(m.opponent) })),
    changed: compare.changedOrders.slice(0, 8).map((o) => ({ ...o, opponent: name(o.opponent) })),
    changedCount: compare.changedOrders.length,
  },
};
writeFileSync(new URL('./shots-data.json', import.meta.url), JSON.stringify(data, null, 2));
console.log(`shots-data.json: duel ${duel.seed} hash ${duel.hash} ${data.duel.totals.first}:${data.duel.totals.second}, ` +
  `league leader ${league.rows[0].name} ${league.rows[0].points}pts, compare diff ${compare.diff}, changed ${compare.changedOrders.length}`);
