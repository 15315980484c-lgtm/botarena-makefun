# botarena-makefun

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/15315980484c-lgtm/botarena-makefun/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/15315980484c-lgtm/botarena-makefun/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a replayable duel arena for autonomous bots: sealed-bid delivery-order
duels in a static browser app — live arena, seed replay with a duel-log hash,
round-robin leaderboard, bot-version comparison, and a developer page with JSON
log export/import. No network, no build step.

## Run it

```sh
# open the app (any static server, or just open game/index.html in a browser)
python3 -m http.server 8080 --directory game
# then visit http://localhost:8080

node --test test/engine.test.mjs   # engine tests (determinism, invariants, league)
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # copies game/ + screenshots/, writes dossier.json
```

## The discipline: sealed-bid delivery orders

- A duel has **exactly 30 orders**. Each order needs **1–5 capacity units** and pays
  at most its **price ceiling of 8–28 points**.
- Each bot starts each playing with **24 capacity**. Per order, both bots see the
  order size, the ceiling and their own remaining capacity, then submit **one hidden
  integer bid or pass**.
- A bid is valid only if it is **above the bot's cost (3 points per capacity unit)**,
  **not above the ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins**; equal bids go to **Seat A** (fixed seat priority,
  shown in the UI). The winner spends the capacity and earns **bid − cost**.
  With no valid bid, the order goes to **nobody**.
- The same 30-order sequence is **played twice with seats swapped**; the higher
  total wins, equal totals are a **draw**.

Built-in bots: **Sprint** (low-volume, small orders), **Marge** (margin first, bids
near the ceiling), **Taktik v1 / v2** (adaptive value-density strategies, two
tuned versions), **Zufall-fix** (seeded pseudo-random). All deterministic:
same seed + same bots = identical log and hash.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play order by order with both bids,
   winner, capacity and running score visible; play/pause/step forward/back.
2. **Replay** — reopen a finished duel from its seed, step through all 60 orders,
   read why each order was won or lost; seed and duel-log hash in large type.
3. **Leaderboard** — round-robin over all built-ins, each pair in both seat
   orders; wins/draws/losses, league points (3/1) and average score.
4. **Version comparison** — bot version X vs Y (default Taktik v1 vs v2) against
   the same 3 opponents on the same seeds: score diff plus every order whose
   result changed.
5. **Developer** — the bot interface, how to add a bot, and JSON export/import
   of the full duel log (import replays the seed and verifies the hash).

## Bot interface

A bot is a plain JavaScript function. It receives only what it may see and returns
one hidden integer bid, or `null` to pass. It never sees the opponent's bid or
remaining capacity.

```js
const myBot = {
  id: 'my-bot', name: 'MyBot',
  bid(state) {
    // state = { seed, leg, seat, orderIndex, ordersLeft,
    //           order: { size, ceiling, cost },
    //           ownCapacity, ownScore, history: [revealed past orders] }
    if (state.ownCapacity < state.order.size) return null; // pass
    const bid = state.order.cost + 2;                      // margin of 2
    return bid <= state.order.ceiling ? bid : null;
  },
};
```

**Add a bot:** append an object like the one above to `BOTS` in
`game/src/engine.js` (or pass any `{id, name, bid(state)}` object to `playDuel`).
It then appears in every picker, the leaderboard and the version comparison
automatically. Keep it deterministic — derive any randomness from `state.seed`
(see Zufall-fix) so replays stay identical.

## Layout

- `game/index.html`, `game/src/engine.js` (pure deterministic engine, also
  importable from Node), `game/src/app.js`, `game/src/style.css`
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes
  `dossier.json` via the vendored `vendor/makefun-game.ts` (unchanged)
- `test/engine.test.mjs` — determinism (same seed = identical hash), capacity/score
  invariants, leaderboard and comparison totals
- `tools/shots-data.mjs` + `tools/shots.py` — screenshots are rendered from real
  engine data (duel `arena-42`, league and comparison runs), no mock numbers

MIT licensed.

---

<sub>Entered on [make.fun](https://make.fun/?ref=15315980484c-lgtm&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
