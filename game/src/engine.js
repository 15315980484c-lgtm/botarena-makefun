// BotArena engine — sealed-bid delivery-order duels. Pure, deterministic, no I/O.
// Rules: a duel is exactly 30 orders. Each order needs 1-5 capacity units and pays at
// most its price ceiling (8-28 points). Each bot starts each playing with 24 capacity.
// Per order both bots see the order size, the ceiling and their own remaining capacity,
// then submit one hidden integer bid or pass. A bid is valid only if it is above the
// bot's cost (3 points per capacity unit), not above the ceiling, and the bot has
// enough capacity left. The lowest valid bid wins; equal bids go to Seat A (fixed seat
// priority). The winner spends the capacity and earns bid minus cost. With no valid
// bid the order goes to nobody. The same 30-order sequence is played twice with seats
// swapped; the higher total wins, equal totals are a draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_SEAT = 'A'; // fixed seat priority on equal bids

/** Stable 32-bit string hash (FNV-1a). */
export function hashString(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic PRNG (mulberry32) seeded from any string/number. */
export function rngFromSeed(seed) {
  let a = hashString(seed) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders for a seed: size 1-5, ceiling 8-28. Same seed, same sequence. */
export function generateOrders(seed) {
  const rand = rngFromSeed(`orders:${seed}`);
  return Array.from({ length: ORDERS_PER_DUEL }, (_, i) => ({
    index: i,
    size: 1 + Math.floor(rand() * 5),
    ceiling: 8 + Math.floor(rand() * 21),
  }));
}

export const orderCost = (order) => COST_PER_UNIT * order.size;

/**
 * Validate one bid. Returns {valid, reason}. Pass is represented as null.
 * Valid: integer, > cost, <= ceiling, enough capacity left.
 */
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, pass: true, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'bid is not an integer' };
  if (capacityLeft < order.size) return { valid: false, reason: `not enough capacity (${capacityLeft} left, needs ${order.size})` };
  if (bid <= orderCost(order)) return { valid: false, reason: `bid ${bid} is not above cost ${orderCost(order)}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid' };
}

// ---------------------------------------------------------------------------
// Built-in bots. Bot interface: bid(state) -> integer bid, or null to pass.
// state = { seed, leg, seat, orderIndex, ordersLeft, order:{size,ceiling,cost},
//           ownCapacity, ownScore, history:[revealed past orders of this playing] }
// A bot sees only the order, its own capacity/score and revealed history —
// never the opponent's hidden bid or remaining capacity.
// ---------------------------------------------------------------------------

function clampBid(bid, state) {
  const { order, ownCapacity } = state;
  if (ownCapacity < order.size) return null;
  if (order.ceiling <= order.cost) return null; // no profitable valid bid exists
  return Math.max(order.cost + 1, Math.min(order.ceiling, Math.round(bid)));
}

export const BOTS = [
  {
    id: 'sprint', name: 'Sprint', tagline: 'Low volume, wins small orders cheap',
    description: 'Bids cost + 20% of the available margin on orders of size 1-3 and passes on anything bigger, hoarding capacity for cheap small wins.',
    bid(state) {
      if (state.order.size > 3) return null;
      return clampBid(state.order.cost + Math.max(1, Math.round(0.2 * (state.order.ceiling - state.order.cost))), state);
    },
  },
  {
    id: 'marge', name: 'Marge', tagline: 'Margin first, bids near the ceiling',
    description: 'Only plays when the ceiling leaves at least 6 points of margin, then bids ceiling-2. Rarely wins, earns a lot when she does.',
    bid(state) {
      if (state.order.ceiling - state.order.cost < 6) return null;
      return clampBid(state.order.ceiling - 2, state);
    },
  },
  {
    id: 'taktik-v1', name: 'Taktik v1', tagline: 'Adaptive, steady margin',
    description: 'Bids cost + ~50% of the available margin, but only on orders whose margin per capacity unit clears a threshold; adapts the fraction to capacity pressure and recent win rate.',
    bid(state) { return taktikBid(state, { fraction: 0.5, density: 1.6, reserve: 0 }); },
  },
  {
    id: 'taktik-v2', name: 'Taktik v2', tagline: 'Adaptive, aggressive + capacity reserve',
    description: 'Same adaptive core as v1, tuned: a higher margin fraction (~65%), a stricter value-density threshold, and a capacity reserve for late, valuable orders.',
    bid(state) { return taktikBid(state, { fraction: 0.65, density: 2.6, reserve: 4 }); },
  },
  {
    id: 'zufall-fix', name: 'Zufall-fix', tagline: 'Seeded pseudo-random, fully replayable',
    description: 'Bids a pseudo-random amount between cost+1 and the ceiling (passing ~20% of orders). The randomness is seeded by duel seed + leg + order, so replays are identical.',
    bid(state) {
      const rand = rngFromSeed(`zufall:${state.seed}:${state.leg}:${state.seat}:${state.orderIndex}`);
      if (rand() < 0.2) return null;
      const lo = state.order.cost + 1;
      if (lo > state.order.ceiling) return null;
      return clampBid(lo + Math.floor(rand() * (state.order.ceiling - lo + 1)), state);
    },
  },
];

function taktikBid(state, { fraction, density, reserve }) {
  const { order, ownCapacity, ordersLeft, history } = state;
  const headroom = order.ceiling - order.cost;
  if (headroom <= 0) return null;
  // Value density: margin available per capacity unit. Capacity (24) is scarce
  // against ~90 units of demand, so skip low-density orders early; relax late.
  const threshold = ordersLeft <= 6 ? density * 0.4 : density;
  if (headroom / order.size < threshold) return null;
  // Keep a reserve while many orders remain; spend it down near the end.
  if (ordersLeft > 6 && ownCapacity - order.size < reserve && headroom / order.size < density * 1.8) return null;
  let f = fraction;
  // Capacity pressure: plenty of capacity per remaining order -> bid lower to win
  // more; scarce capacity -> demand more margin per unit.
  const pressure = ownCapacity / Math.max(1, ordersLeft);
  if (pressure > 1.2) f -= 0.15;
  if (pressure < 0.5) f += 0.1;
  // Adapt to recent outcomes: losing a lot -> bid lower; winning a lot -> take more.
  const recent = history.slice(-6);
  if (recent.length >= 3) {
    const wins = recent.filter((h) => h.winnerSeat === state.seat).length;
    if (wins === 0) f -= 0.1;
    if (wins >= 4) f += 0.05;
  }
  f = Math.max(0.1, Math.min(0.9, f));
  return clampBid(order.cost + Math.max(1, Math.round(f * headroom)), state);
}

export const botById = (id) => BOTS.find((b) => b.id === id) || BOTS[0];

// ---------------------------------------------------------------------------
// Playing a duel
// ---------------------------------------------------------------------------

function explain(entry, nameA, nameB) {
  const { order, bidA, bidB, validA, validB, winnerSeat, profit } = entry;
  const label = (seat, bid, valid) => {
    const name = seat === 'A' ? nameA : nameB;
    if (bid === null) return `${name} (Seat ${seat}) passed`;
    return `${name} (Seat ${seat}) bid ${bid}${valid ? '' : ' (invalid)'}`;
  };
  const head = `${label('A', bidA, validA)}; ${label('B', bidB, validB)}.`;
  if (!winnerSeat) return `${head} No valid bid — order goes to nobody.`;
  const winnerName = winnerSeat === 'A' ? nameA : nameB;
  let why;
  if (validA && validB && bidA === bidB) why = `Equal bids — fixed seat priority gives it to Seat ${TIE_SEAT}.`;
  else if (validA && validB) why = 'Lowest valid bid wins.';
  else why = 'Only one valid bid.';
  return `${head} ${why} ${winnerName} spends ${order.size} capacity and earns ${profit} (bid − cost ${orderCost(order)}).`;
}

/** One playing of the 30 orders with botSeatA in Seat A and botSeatB in Seat B. */
export function playLeg(orders, botSeatA, botSeatB, seed, leg) {
  const bots = { A: botSeatA, B: botSeatB };
  const capacity = { A: START_CAPACITY, B: START_CAPACITY };
  const score = { A: 0, B: 0 };
  const entries = [];
  orders.forEach((order, i) => {
    const mkState = (seat) => ({
      seed, leg, seat, orderIndex: i, ordersLeft: ORDERS_PER_DUEL - i,
      order: { size: order.size, ceiling: order.ceiling, cost: orderCost(order) },
      ownCapacity: capacity[seat], ownScore: score[seat],
      history: entries.map((e) => ({ ...e })),
    });
    // Sealed bids: both are collected before either is revealed or resolved.
    const rawA = bots.A.bid(mkState('A'));
    const rawB = bots.B.bid(mkState('B'));
    const bidA = rawA === undefined ? null : rawA;
    const bidB = rawB === undefined ? null : rawB;
    const checkA = validateBid(bidA, order, capacity.A);
    const checkB = validateBid(bidB, order, capacity.B);
    let winnerSeat = null;
    if (checkA.valid && checkB.valid) winnerSeat = bidA <= bidB ? 'A' : 'B'; // tie -> Seat A
    else if (checkA.valid) winnerSeat = 'A';
    else if (checkB.valid) winnerSeat = 'B';
    let profit = 0;
    if (winnerSeat) {
      const winningBid = winnerSeat === 'A' ? bidA : bidB;
      profit = winningBid - orderCost(order);
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    const entry = {
      leg, orderIndex: i,
      order: { size: order.size, ceiling: order.ceiling, cost: orderCost(order) },
      seatA: botSeatA.id, seatB: botSeatB.id,
      bidA, bidB, validA: checkA.valid, validB: checkB.valid,
      reasonA: checkA.reason, reasonB: checkB.reason,
      winnerSeat, winner: winnerSeat ? bots[winnerSeat].id : null, profit,
      capacityAfter: { ...capacity }, scoreAfter: { ...score },
    };
    entry.explanation = explain(entry, botSeatA.name, botSeatB.name);
    entries.push(entry);
  });
  return { entries, score, capacityLeft: capacity };
}

/**
 * Full duel: the same 30-order sequence played twice, seats swapped in leg 2.
 * botA starts in Seat A in leg 1; in leg 2 botB sits in Seat A (and gets tie priority).
 */
export function playDuel({ seed, botA, botB }) {
  const a = typeof botA === 'string' ? botById(botA) : botA;
  const b = typeof botB === 'string' ? botById(botB) : botB;
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, a, b, seed, 1);
  const leg2 = playLeg(orders, b, a, seed, 2); // seats swapped
  const totals = {
    [a.id]: leg1.score.A + leg2.score.B,
    [b.id]: leg1.score.B + leg2.score.A,
  };
  // Per-bot running totals after each of the 60 orders (for UI step-through).
  const entries = [...leg1.entries, ...leg2.entries];
  let runA = 0, runB = 0;
  entries.forEach((e) => {
    if (e.winner === a.id) runA += e.profit;
    if (e.winner === b.id) runB += e.profit;
    e.runningTotals = { [a.id]: runA, [b.id]: runB };
  });
  const winner = totals[a.id] === totals[b.id] ? null : (totals[a.id] > totals[b.id] ? a.id : b.id);
  const log = {
    game: 'botarena', version: 1, seed: String(seed),
    bots: { first: a.id, second: b.id }, tieSeat: TIE_SEAT,
    orders, entries, totals, winner,
    result: winner === null ? 'draw' : `${botById(winner).name} wins`,
  };
  log.hash = logHash(log);
  return log;
}

/** Short deterministic hash of the duel log (seed + bots + every bid/outcome). */
export function logHash(log) {
  const core = {
    seed: log.seed, bots: log.bots, orders: log.orders, totals: log.totals, winner: log.winner,
    entries: log.entries.map((e) => [e.leg, e.orderIndex, e.bidA, e.bidB, e.winnerSeat, e.profit]),
  };
  const s = JSON.stringify(core);
  // cyrb53 -> 13 hex chars, stable across runs and platforms.
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(5, '0').slice(0, 5);
}

/** Round-robin: every pair of built-ins, both seat orders, on each seed. 3/1/0 league points. */
export function leaderboard(seeds = ['league-1', 'league-2']) {
  const table = new Map(BOTS.map((b) => [b.id, {
    id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreTotal: 0,
  }]));
  const duels = [];
  for (let i = 0; i < BOTS.length; i++) {
    for (let j = i + 1; j < BOTS.length; j++) {
      for (const seed of seeds) {
        for (const [first, second] of [[BOTS[i], BOTS[j]], [BOTS[j], BOTS[i]]]) { // both seat orders
          const log = playDuel({ seed, botA: first, botB: second });
          duels.push({ seed, first: first.id, second: second.id, totals: log.totals, winner: log.winner, hash: log.hash });
          for (const bot of [first, second]) {
            const row = table.get(bot.id);
            row.played += 1;
            row.scoreTotal += log.totals[bot.id];
            if (log.winner === null) { row.draws += 1; row.points += 1; }
            else if (log.winner === bot.id) { row.wins += 1; row.points += 3; }
            else row.losses += 1;
          }
        }
      }
    }
  }
  const rows = [...table.values()].map((r) => ({ ...r, avgScore: r.played ? r.scoreTotal / r.played : 0 }));
  rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  return { seeds, rows, duels };
}

/**
 * Version comparison: version X and version Y each face the same opponents on the
 * same seeds (same seat). Reports score diff and the orders whose outcome changed.
 */
export function compareVersions({ versionX = 'taktik-v1', versionY = 'taktik-v2',
  opponents = ['sprint', 'marge', 'zufall-fix'], seeds = ['compare-1', 'compare-2', 'compare-3'] } = {}) {
  const matches = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, drawsX = 0, drawsY = 0;
  for (const opp of opponents) {
    for (const seed of seeds) {
      const logX = playDuel({ seed, botA: versionX, botB: opp });
      const logY = playDuel({ seed, botA: versionY, botB: opp });
      totalX += logX.totals[versionX]; totalY += logY.totals[versionY];
      if (logX.winner === versionX) winsX++; else if (logX.winner === null) drawsX++;
      if (logY.winner === versionY) winsY++; else if (logY.winner === null) drawsY++;
      matches.push({
        opponent: opp, seed,
        scoreX: logX.totals[versionX], oppScoreX: logX.totals[opp], hashX: logX.hash,
        scoreY: logY.totals[versionY], oppScoreY: logY.totals[opp], hashY: logY.hash,
        diff: logY.totals[versionY] - logX.totals[versionX],
      });
      logX.entries.forEach((ex, k) => {
        const ey = logY.entries[k];
        const outcomeX = ex.winner === versionX ? 'won' : ex.winner === opp ? 'lost' : 'nobody';
        const outcomeY = ey.winner === versionY ? 'won' : ey.winner === opp ? 'lost' : 'nobody';
        if (outcomeX !== outcomeY || (outcomeX === 'won' && ex.profit !== ey.profit)) {
          changedOrders.push({
            opponent: opp, seed, leg: ex.leg, orderIndex: ex.orderIndex,
            order: ex.order, outcomeX, outcomeY,
            profitX: ex.winner === versionX ? ex.profit : 0,
            profitY: ey.winner === versionY ? ey.profit : 0,
          });
        }
      });
    }
  }
  return {
    versionX, versionY, opponents, seeds, matches, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY, drawsX, drawsY,
  };
}
