// BotArena UI — all five screens are driven by the real engine in engine.js.
import { BOTS, botById, playDuel, leaderboard, compareVersions, logHash, START_CAPACITY } from './engine.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Tabs ----------------------------------------------------------------------
document.querySelectorAll('#tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${btn.dataset.tab}`));
  });
});

function fillBotSelect(sel, selected) {
  sel.innerHTML = BOTS.map((b) => `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${esc(b.name)} — ${esc(b.tagline)}</option>`).join('');
}

// Shared duel viewer (Arena + Replay): cursor = how many of the 60 orders are revealed.
function makeViewer(prefix) {
  const view = { log: null, cursor: 0, timer: null };
  const els = {
    a: $(`${prefix}-a`), b: $(`${prefix}-b`), seed: $(`${prefix}-seed`),
    board: $(`${prefix}-board`), log: $(`${prefix}-log`),
    play: $(`${prefix}-play`), step: $(`${prefix}-step`), back: $(`${prefix}-back`),
  };

  function render() {
    const log = view.log;
    if (!log) { els.board.innerHTML = ''; els.log.innerHTML = ''; return; }
    const first = botById(log.bots.first), second = botById(log.bots.second);
    const revealed = log.entries.slice(0, view.cursor);
    const last = revealed[revealed.length - 1];
    const totals = last ? last.runningTotals : { [first.id]: 0, [second.id]: 0 };
    // Capacity in the current playing: from the last revealed entry of that leg.
    const leg = last ? last.leg : 1;
    const capOf = (botId) => {
      if (!last) return START_CAPACITY;
      const seat = last.seatA === botId ? 'A' : 'B';
      return last.capacityAfter[seat];
    };
    const seatOf = (botId) => (leg === 1 ? (botId === first.id ? 'A' : 'B') : (botId === first.id ? 'B' : 'A'));
    const done = view.cursor >= log.entries.length;
    const botCard = (bot) => `
      <div class="botcard${done && log.winner === bot.id ? ' winner' : ''}">
        <div class="seat">Seat ${seatOf(bot.id)}${seatOf(bot.id) === 'A' ? ' · tie priority' : ''} · leg ${leg} of 2</div>
        <div class="name">${esc(bot.name)}</div>
        <div class="score">${totals[bot.id]}</div>
        <div class="capbar"><i style="width:${(capOf(bot.id) / START_CAPACITY) * 100}%"></i></div>
        <div class="cap">capacity left this playing: <strong>${capOf(bot.id)} / ${START_CAPACITY}</strong></div>
      </div>`;
    const orderHtml = last ? `
      <div class="card ordercard">
        <div class="big">Leg ${last.leg} · Order ${last.orderIndex + 1} / 30 — size ${last.order.size} · ceiling ${last.order.ceiling} · cost ${last.order.cost}</div>
        <div class="bids">
          ${['A', 'B'].map((seat) => {
            const bot = botById(seat === 'A' ? last.seatA : last.seatB);
            const bid = seat === 'A' ? last.bidA : last.bidB;
            const valid = seat === 'A' ? last.validA : last.validB;
            const reason = seat === 'A' ? last.reasonA : last.reasonB;
            return `<div class="bid${last.winnerSeat === seat ? ' win' : ''}">
              <div>${esc(bot.name)} (Seat ${seat})</div>
              <div class="amt">${bid === null ? 'pass' : bid}</div>
              <div class="why">${last.winnerSeat === seat ? `🏆 wins · +${last.profit} profit` : esc(valid ? 'valid, but not lowest' : reason)}</div>
            </div>`;
          }).join('')}
        </div>
        <p class="explain">${esc(last.explanation)}</p>
      </div>` : `<div class="card ordercard"><div class="big">Press ▶ Play or Step to reveal the first sealed bids.</div></div>`;

    els.board.innerHTML = `
      <div class="seedhash">
        <div><div class="lbl">Seed</div><div class="val">${esc(log.seed)}</div></div>
        <div><div class="lbl">Duel-log hash</div><div class="val hash">${esc(log.hash)}</div></div>
        <div><div class="lbl">Progress</div><div class="val">${view.cursor} / 60</div></div>
        <div><div class="lbl">Result</div><div class="val">${done ? esc(log.result) : '…'}</div></div>
      </div>
      <div class="scoreboard">${botCard(first)}<div class="vs">VS<br><span class="muted" style="font-size:14px">leg ${leg}: ${esc(botById(leg === 1 ? first.id : second.id).name)} sits in Seat A</span></div>${botCard(second)}</div>
      ${orderHtml}`;

    els.log.innerHTML = `<table><thead><tr><th>Leg</th><th>#</th><th>Size</th><th>Ceil.</th><th>Cost</th>
      <th>Seat A bid</th><th>Seat B bid</th><th>Winner</th><th>Profit</th><th>Running ${esc(first.name)} : ${esc(second.name)}</th><th>Why</th></tr></thead>
      <tbody>${log.entries.map((e, i) => `<tr class="${i === view.cursor - 1 ? 'current' : i >= view.cursor ? 'future' : ''}">
        <td>${e.leg}</td><td>${e.orderIndex + 1}</td><td>${e.order.size}</td><td>${e.order.ceiling}</td><td>${e.order.cost}</td>
        <td>${esc(botById(e.seatA).name)}: ${e.bidA === null ? 'pass' : e.bidA}${e.validA ? '' : ' ✗'}</td>
        <td>${esc(botById(e.seatB).name)}: ${e.bidB === null ? 'pass' : e.bidB}${e.validB ? '' : ' ✗'}</td>
        <td>${e.winner ? esc(botById(e.winner).name) : 'nobody'}</td><td>${e.profit || ''}</td>
        <td>${i < view.cursor ? `${e.runningTotals[first.id]} : ${e.runningTotals[second.id]}` : ''}</td>
        <td style="text-align:left">${i < view.cursor ? esc(e.explanation) : ''}</td></tr>`).join('')}</tbody></table>`;
    const cur = els.log.querySelector('tr.current');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
    els.play.textContent = view.timer ? '⏸ Pause' : '▶ Play';
  }

  function stop() { if (view.timer) { clearInterval(view.timer); view.timer = null; } }
  function stepBy(d) {
    stop();
    view.cursor = Math.max(0, Math.min(view.log.entries.length, view.cursor + d));
    render();
  }
  view.open = (cursor = 0) => {
    stop();
    view.log = playDuel({ seed: els.seed.value.trim() || 'arena-42', botA: els.a.value, botB: els.b.value });
    view.cursor = cursor;
    render();
    return view.log;
  };
  els.step.addEventListener('click', () => stepBy(1));
  els.back.addEventListener('click', () => stepBy(-1));
  els.play.addEventListener('click', () => {
    if (view.timer) { stop(); render(); return; }
    if (view.cursor >= view.log.entries.length) view.cursor = 0;
    const speedEl = $(`${prefix}-speed`);
    view.timer = setInterval(() => {
      view.cursor += 1;
      if (view.cursor >= view.log.entries.length) stop();
      render();
    }, speedEl ? Number(speedEl.value) : 450);
    render();
  });
  view.render = render;
  return view;
}

// Arena ---------------------------------------------------------------------
fillBotSelect($('arena-a'), 'taktik-v2');
fillBotSelect($('arena-b'), 'zufall-fix');
const arena = makeViewer('arena');
arena.open(14); // land mid-duel so the first screen already shows real bids
$('arena-new').addEventListener('click', () => arena.open(0));

// Replay --------------------------------------------------------------------
fillBotSelect($('replay-a'), 'taktik-v2');
fillBotSelect($('replay-b'), 'zufall-fix');
const replay = makeViewer('replay');
replay.open(60); // a finished duel, fully revealed, seed + hash on top
$('replay-open').addEventListener('click', () => replay.open(0));

// Leaderboard ---------------------------------------------------------------
function runLeague() {
  const seeds = $('league-seeds').value.split(',').map((s) => s.trim()).filter(Boolean);
  const { rows, duels } = leaderboard(seeds.length ? seeds : ['league-1']);
  $('league-out').innerHTML = `
    <div class="card"><strong>${duels.length} duels</strong> · every pair, both seat orders, seeds ${seeds.map(esc).join(', ')} ·
    each duel = 30 orders played twice with seats swapped · 3 pts win / 1 pt draw</div>
    <table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>Wins</th><th>Draws</th><th>Losses</th><th>League points</th><th>Avg score / duel</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr class="${i === 0 ? 'top' : ''}"><td>${i + 1}</td><td style="text-align:left"><strong>${esc(r.name)}</strong></td>
      <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><strong>${r.points}</strong></td><td>${r.avgScore.toFixed(1)}</td></tr>`).join('')}</tbody></table>`;
}
$('league-run').addEventListener('click', runLeague);
runLeague();

// Version comparison ----------------------------------------------------------
fillBotSelect($('compare-x'), 'taktik-v1');
fillBotSelect($('compare-y'), 'taktik-v2');
function runCompare() {
  const seeds = $('compare-seeds').value.split(',').map((s) => s.trim()).filter(Boolean);
  const c = compareVersions({ versionX: $('compare-x').value, versionY: $('compare-y').value, seeds: seeds.length ? seeds : ['compare-1'] });
  const nameX = botById(c.versionX).name, nameY = botById(c.versionY).name;
  $('compare-out').innerHTML = `
    <div class="seedhash">
      <div><div class="lbl">${esc(nameX)} total</div><div class="val">${c.totalX}</div></div>
      <div><div class="lbl">${esc(nameY)} total</div><div class="val">${c.totalY}</div></div>
      <div><div class="lbl">Diff (Y − X)</div><div class="val hash">${c.diff >= 0 ? '+' : ''}${c.diff}</div></div>
      <div><div class="lbl">Duel wins X / Y</div><div class="val">${c.winsX} / ${c.winsY}</div></div>
      <div><div class="lbl">Orders changed</div><div class="val">${c.changedOrders.length}</div></div>
    </div>
    <table><thead><tr><th>Opponent</th><th>Seed</th><th>${esc(nameX)}</th><th>Opp.</th><th>${esc(nameY)}</th><th>Opp.</th><th>Diff</th></tr></thead>
    <tbody>${c.matches.map((m) => `<tr><td style="text-align:left">${esc(botById(m.opponent).name)}</td><td>${esc(m.seed)}</td>
      <td>${m.scoreX}</td><td>${m.oppScoreX}</td><td>${m.scoreY}</td><td>${m.oppScoreY}</td>
      <td class="${m.diff >= 0 ? 'pos' : 'neg'}">${m.diff >= 0 ? '+' : ''}${m.diff}</td></tr>`).join('')}</tbody></table>
    <div class="card log" style="margin-top:14px"><h3>Orders where the result changed (${c.changedOrders.length})</h3>
    <table><thead><tr><th>Opponent</th><th>Seed</th><th>Leg</th><th>#</th><th>Size/Ceil/Cost</th><th>${esc(nameX)}</th><th>${esc(nameY)}</th></tr></thead>
    <tbody>${c.changedOrders.map((o) => `<tr><td style="text-align:left">${esc(botById(o.opponent).name)}</td><td>${esc(o.seed)}</td>
      <td>${o.leg}</td><td>${o.orderIndex + 1}</td><td>${o.order.size}/${o.order.ceiling}/${o.order.cost}</td>
      <td>${o.outcomeX}${o.profitX ? ` (+${o.profitX})` : ''}</td><td>${o.outcomeY}${o.profitY ? ` (+${o.profitY})` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
$('compare-run').addEventListener('click', runCompare);
runCompare();

// Developer -------------------------------------------------------------------
$('dev-bots').innerHTML = `<h3>Built-in bots</h3><table><thead><tr><th>Bot</th><th>Strategy</th></tr></thead>
  <tbody>${BOTS.map((b) => `<tr><td style="text-align:left"><strong>${esc(b.name)}</strong><br><code>${esc(b.id)}</code></td>
  <td style="text-align:left">${esc(b.description)}</td></tr>`).join('')}</tbody></table>`;

$('dev-export').addEventListener('click', () => {
  $('dev-json').value = JSON.stringify(arena.log, null, 2);
  $('dev-status').textContent = `Exported seed ${arena.log.seed}, hash ${arena.log.hash}.`;
});
$('dev-download').addEventListener('click', () => {
  if (!$('dev-json').value) $('dev-export').click();
  const url = URL.createObjectURL(new Blob([$('dev-json').value], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `botarena-${arena.log.seed}-${arena.log.hash}.json`; a.click();
  URL.revokeObjectURL(url);
});
$('dev-import').addEventListener('click', () => {
  try {
    const imported = JSON.parse($('dev-json').value);
    const recomputed = logHash(imported);
    const replayed = playDuel({ seed: imported.seed, botA: imported.bots.first, botB: imported.bots.second });
    const ok = recomputed === imported.hash && replayed.hash === imported.hash;
    $('dev-status').textContent = ok
      ? `✓ Verified: hash ${imported.hash} matches, and replaying seed ${imported.seed} reproduces the identical log.`
      : `✗ Mismatch: imported hash ${imported.hash}, recomputed ${recomputed}, replayed ${replayed.hash}.`;
    if (ok) {
      $('replay-a').value = imported.bots.first;
      $('replay-b').value = imported.bots.second;
      $('replay-seed').value = imported.seed;
      replay.open(60);
    }
  } catch (err) {
    $('dev-status').textContent = `✗ Import failed: ${err.message}`;
  }
});
