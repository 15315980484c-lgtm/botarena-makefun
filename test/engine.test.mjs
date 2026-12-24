import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOTS, generateOrders, validateBid, playDuel, leaderboard, compareVersions,
  ORDERS_PER_DUEL, START_CAPACITY, COST_PER_UNIT,
} from '../game/src/engine.js';

test('orders: exactly 30, size 1-5, ceiling 8-28', () => {
  for (const seed of ['a', 'arena-42', 7]) {
    const orders = generateOrders(seed);
    assert.equal(orders.length, ORDERS_PER_DUEL);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
    }
  }
});

test('bid validation: above cost, not above ceiling, enough capacity', () => {
  const order = { size: 2, ceiling: 20 }; // cost 6
  assert.equal(validateBid(6, order, 24).valid, false); // not above cost
  assert.equal(validateBid(7, order, 24).valid, true);
  assert.equal(validateBid(21, order, 24).valid, false); // above ceiling
  assert.equal(validateBid(10, order, 1).valid, false); // not enough capacity
  assert.equal(validateBid(null, order, 24).pass, true);
  assert.equal(validateBid(10.5, order, 24).valid, false); // not an integer
});

test('determinism: same seed + bots = identical log and hash', () => {
  const one = playDuel({ seed: 'arena-42', botA: 'taktik-v2', botB: 'sprint' });
  const two = playDuel({ seed: 'arena-42', botA: 'taktik-v2', botB: 'sprint' });
  assert.equal(one.hash, two.hash);
  assert.deepEqual(one.entries, two.entries);
  const other = playDuel({ seed: 'arena-43', botA: 'taktik-v2', botB: 'sprint' });
  assert.notEqual(one.hash, other.hash);
});

test('duel invariants: 60 orders, seats swapped, capacity/score bookkeeping', () => {
  for (const a of BOTS) for (const b of BOTS) {
    if (a.id === b.id) continue;
    const log = playDuel({ seed: 'invariants', botA: a.id, botB: b.id });
    assert.equal(log.entries.length, 60);
    assert.equal(log.entries[0].seatA, a.id);
    assert.equal(log.entries[30].seatA, b.id); // seats swapped in leg 2
    assert.deepEqual(log.entries.slice(0, 30).map((e) => e.order),
      log.entries.slice(30).map((e) => e.order)); // same sequence twice
    for (const leg of [1, 2]) {
      const entries = log.entries.filter((e) => e.leg === leg);
      const spent = { A: 0, B: 0 };
      for (const e of entries) {
        assert.ok(e.capacityAfter.A >= 0 && e.capacityAfter.B >= 0);
        if (e.winnerSeat) {
          spent[e.winnerSeat] += e.order.size;
          const bid = e.winnerSeat === 'A' ? e.bidA : e.bidB;
          assert.equal(e.profit, bid - COST_PER_UNIT * e.order.size);
          assert.ok(e.profit > 0);
        } else {
          assert.equal(e.profit, 0);
          assert.ok(!e.validA && !e.validB);
        }
        if (e.validA && e.validB) {
          assert.equal(e.winnerSeat, e.bidA <= e.bidB ? 'A' : 'B'); // lowest, tie -> Seat A
        }
      }
      const last = entries[entries.length - 1];
      assert.equal(last.capacityAfter.A, START_CAPACITY - spent.A);
      assert.equal(last.capacityAfter.B, START_CAPACITY - spent.B);
    }
    const sumProfit = (id) => log.entries.filter((e) => e.winner === id).reduce((s, e) => s + e.profit, 0);
    assert.equal(log.totals[a.id], sumProfit(a.id));
    assert.equal(log.totals[b.id], sumProfit(b.id));
    if (log.totals[a.id] === log.totals[b.id]) assert.equal(log.winner, null);
  }
});

test('leaderboard totals: points and W/D/L add up', () => {
  const { rows, duels } = leaderboard(['league-1', 'league-2']);
  assert.equal(rows.length, BOTS.length);
  // 5 bots -> 10 pairs x 2 seeds x 2 seat orders = 40 duels
  assert.equal(duels.length, 40);
  const totalPlayed = rows.reduce((s, r) => s + r.played, 0);
  assert.equal(totalPlayed, duels.length * 2);
  for (const r of rows) {
    assert.equal(r.wins + r.draws + r.losses, r.played);
    assert.equal(r.points, r.wins * 3 + r.draws);
    assert.ok(Math.abs(r.avgScore - r.scoreTotal / r.played) < 1e-9);
  }
  const decisive = duels.filter((d) => d.winner).length;
  const drawn = duels.length - decisive;
  assert.equal(rows.reduce((s, r) => s + r.wins, 0), decisive);
  assert.equal(rows.reduce((s, r) => s + r.draws, 0), drawn * 2);
});

test('version comparison: same opponents/seeds, diff is consistent', () => {
  const c = compareVersions({});
  assert.equal(c.matches.length, 9); // 3 opponents x 3 seeds
  assert.equal(c.diff, c.totalY - c.totalX);
  assert.equal(c.matches.reduce((s, m) => s + m.diff, 0), c.diff);
  for (const o of c.changedOrders) assert.notEqual(
    `${o.outcomeX}:${o.profitX}`, `${o.outcomeY}:${o.profitY}`);
});
