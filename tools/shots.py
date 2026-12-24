#!/usr/bin/env python3
"""Render the 4 BotArena screenshots (1280x800) as faithful panels of the app UI,
using the real duel/league/compare data computed by tools/shots-data.mjs from the
app's own engine (no browser available in this environment).
Usage: node tools/shots-data.mjs && python3 tools/shots.py
"""
import json
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "tools" / "shots-data.json").read_text())
W, H = 1280, 800
BG, PANEL, PANEL2, INK, MUTED = "#0d1220", "#161e33", "#1c2742", "#e8edf7", "#93a1bd"
ACCENT, TEAL, LINE, BAD = "#ffb02e", "#38d6c4", "#2a3757", "#ff6b6b"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"


def font(size, bold=False, mono=False):
    return ImageFont.truetype(MONO if mono else BOLD if bold else SANS, size)


def canvas(tab):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 150], fill="#141d36")
    d.text((40, 22), "BotArena", font=font(44, bold=True), fill=INK)
    d.text((330, 42), "sealed-bid delivery duels · replayable from the seed", font=font(20), fill=MUTED)
    d.text((40, 82), "30 orders · size 1-5 · ceiling 8-28 · cost 3/unit · 24 capacity · lowest valid bid wins · ties -> Seat A · twice, seats swapped",
           font=font(17), fill=TEAL)
    tabs = ["Arena", "Replay", "Leaderboard", "Version comparison", "Developer"]
    x = 40
    for t in tabs:
        w = d.textlength(t, font=font(18, bold=True)) + 30
        active = t == tab
        d.rounded_rectangle([x, 112, x + w, 146], 9, fill=ACCENT if active else PANEL2, outline=LINE)
        d.text((x + 15, 118), t, font=font(18, bold=True), fill="#1a1200" if active else INK)
        x += w + 10
    return img, d


def card(d, box, fill=PANEL, outline=LINE, width=1):
    d.rounded_rectangle(box, 14, fill=fill, outline=outline, width=width)


def seed_hash(d, y, seed, hash_, extra_label, extra_val):
    card(d, [40, y, W - 40, y + 96])
    for x, label, val, color in [(64, "SEED", seed, ACCENT), (430, "DUEL-LOG HASH", hash_, TEAL),
                                  (1010, extra_label, extra_val, INK)]:
        d.text((x, y + 10), label, font=font(15, bold=True), fill=MUTED)
        d.text((x, y + 32), val, font=font(48, mono=True), fill=color)


def bot_card(d, box, name, seat_line, score, capacity, winner=False):
    card(d, box, outline=ACCENT if winner else LINE, width=3 if winner else 1)
    x0, y0, x1, _ = box
    cx = (x0 + x1) // 2
    d.text((cx, y0 + 12), seat_line, font=font(15, bold=True), fill=MUTED, anchor="ma")
    d.text((cx, y0 + 36), name, font=font(30, bold=True), fill=INK, anchor="ma")
    d.text((cx, y0 + 72), str(score), font=font(64, bold=True), fill=ACCENT if winner else INK, anchor="ma")
    d.rounded_rectangle([x0 + 30, y0 + 152, x1 - 30, y0 + 164], 6, fill="#0a0f1c")
    d.rounded_rectangle([x0 + 30, y0 + 152, x0 + 30 + (x1 - x0 - 60) * capacity / 24, y0 + 164], 6, fill=TEAL)
    d.text((cx, y0 + 170), f"capacity left this playing: {capacity} / 24", font=font(17), fill=MUTED, anchor="ma")


def bid_box(d, box, name, seat, bid, note, won):
    card(d, box, fill=PANEL2, outline=ACCENT if won else LINE, width=3 if won else 1)
    x0, y0, x1, _ = box
    cx = (x0 + x1) // 2
    d.text((cx, y0 + 8), f"{name} (Seat {seat})", font=font(18), fill=INK, anchor="ma")
    d.text((cx, y0 + 34), "pass" if bid is None else str(bid), font=font(40, bold=True),
           fill=ACCENT if won else INK, anchor="ma")
    d.text((cx, y0 + 86), note, font=font(16), fill=TEAL if won else MUTED, anchor="ma")


def wrap(d, text, fnt, max_w):
    words, lines, cur = text.split(), [], ""
    for w_ in words:
        trial = f"{cur} {w_}".strip()
        if d.textlength(trial, font=fnt) > max_w and cur:
            lines.append(cur)
            cur = w_
        else:
            cur = trial
    if cur:
        lines.append(cur)
    return lines


def save(img, name):
    path = ROOT / "screenshots" / name
    img.save(path, optimize=True)
    print(name, path.stat().st_size, "bytes")


duel = DATA["duel"]
entries = duel["entries"]

# 1 — Arena, mid-duel (order 14 of leg 1 revealed, as the app opens) ----------
img, d = canvas("Arena")
cur = entries[13]
seed_hash(d, 166, duel["seed"], duel["hash"], "PROGRESS", "14 / 60")
cap_a = cur["capacityAfter"]["A"]
cap_b = cur["capacityAfter"]["B"]
bot_card(d, [40, 278, 560, 478], duel["first"], "SEAT A · TIE PRIORITY · LEG 1 OF 2", cur["running"]["first"], cap_a)
bot_card(d, [720, 278, 1240, 478], duel["second"], "SEAT B · LEG 1 OF 2", cur["running"]["second"], cap_b)
d.text((640, 340), "VS", font=font(36, bold=True), fill=MUTED, anchor="ma")
d.text((640, 392), "play / pause / step", font=font(16), fill=MUTED, anchor="ma")
card(d, [40, 494, 1240, 756])
d.text((640, 508), f"Leg {cur['leg']} · Order {cur['n']} / 30 — size {cur['size']} · ceiling {cur['ceiling']} · cost {cur['cost']}",
       font=font(28, bold=True), fill=INK, anchor="ma")
for box, seat, bid, valid in [([150, 556, 590, 672], "A", cur["bidA"], cur["validA"]),
                              ([690, 556, 1130, 672], "B", cur["bidB"], cur["validB"])]:
    won = cur["winnerSeat"] == seat
    name = cur["seatA"] if seat == "A" else cur["seatB"]
    note = f"wins · +{cur['profit']} profit" if won else ("valid, but not lowest" if valid else "pass / invalid")
    bid_box(d, box, name, seat, bid, note, won)
y = 686
for line in wrap(d, cur["explanation"], font(19), 1120):
    d.text((640, y), line, font=font(19), fill=INK, anchor="ma")
    y += 26
save(img, "1-arena.png")

# 2 — Replay, finished duel ---------------------------------------------------
img, d = canvas("Replay")
seed_hash(d, 166, duel["seed"], duel["hash"], "RESULT", f"{duel['totals']['first']}:{duel['totals']['second']}")
last = entries[-1]
first_won = duel["totals"]["first"] > duel["totals"]["second"]
bot_card(d, [40, 278, 560, 478], duel["first"], "LEG 2: SEAT B (SWAPPED)", duel["totals"]["first"],
         last["capacityAfter"]["B"], winner=first_won)
bot_card(d, [720, 278, 1240, 478], duel["second"], "LEG 2: SEAT A · TIE PRIORITY", duel["totals"]["second"],
         last["capacityAfter"]["A"], winner=not first_won)
d.text((640, 340), "VS", font=font(36, bold=True), fill=MUTED, anchor="ma")
d.text((640, 392), duel["result"], font=font(19, bold=True), fill=ACCENT, anchor="ma")
card(d, [40, 494, 1240, 756])
d.text((64, 508), "Why each order was won or lost (leg 1, orders 10-14; step through all 60):", font=font(20, bold=True), fill=INK)
y = 542
for e in entries[9:14]:
    line = (f"L{e['leg']} #{e['n']:>2}  size {e['size']} ceil {e['ceiling']:>2}  "
            f"{e['seatA']}: {'pass' if e['bidA'] is None else e['bidA']}  vs  {e['seatB']}: {'pass' if e['bidB'] is None else e['bidB']}  "
            f"-> {e['winner'] or 'nobody'}{f' +{e['profit']}' if e['profit'] else ''}   running {e['running']['first']}:{e['running']['second']}")
    d.text((64, y), line, font=font(19, mono=True), fill=INK)
    y += 30
d.text((64, y + 4), "Same seed + same bots = identical log hash, every replay.", font=font(19), fill=TEAL)
save(img, "2-replay.png")

# 3 — Leaderboard --------------------------------------------------------------
img, d = canvas("Leaderboard")
league = DATA["league"]
card(d, [40, 166, 1240, 222])
d.text((64, 184), f"Round-robin, both seat orders · seeds {', '.join(league['seeds'])} · {league['duels']} duels · 3/1 pts",
       font=font(21, bold=True), fill=INK)
cols = [(64, "#"), (120, "BOT"), (520, "PLAYED"), (650, "WINS"), (760, "DRAWS"), (880, "LOSSES"), (1000, "POINTS"), (1120, "AVG")]
y = 246
card(d, [40, y, 1240, y + 46], fill=PANEL2)
for x, label in cols:
    d.text((x, y + 10), label, font=font(17, bold=True), fill=MUTED)
y += 58
for i, r in enumerate(league["rows"]):
    top = i == 0
    card(d, [40, y, 1240, y + 72], outline=ACCENT if top else LINE, width=3 if top else 1)
    vals = [str(i + 1), r["name"], str(r["played"]), str(r["wins"]), str(r["draws"]), str(r["losses"]),
            str(r["points"]), f"{r['avgScore']:.1f}"]
    for (x, _), v in zip(cols, vals):
        d.text((x, y + 18), v, font=font(28, bold=True), fill=ACCENT if top else INK)
    y += 86
d.text((64, y + 6), "Each duel: the same 30 orders played twice, seats swapped. Avg = average total score per duel.",
       font=font(19), fill=MUTED)
save(img, "3-leaderboard.png")

# 4 — Version comparison --------------------------------------------------------
img, d = canvas("Version comparison")
c = DATA["compare"]
card(d, [40, 166, 1240, 286])
stats = [(64, f"{c['nameX'].upper()} TOTAL", str(c["totalX"]), INK),
         (380, f"{c['nameY'].upper()} TOTAL", str(c["totalY"]), ACCENT),
         (700, "DIFF (Y - X)", f"+{c['diff']}" if c["diff"] >= 0 else str(c["diff"]), TEAL),
         (960, "ORDERS CHANGED", str(c["changedCount"]), INK)]
for x, label, val, color in stats:
    d.text((x, 182), label, font=font(16, bold=True), fill=MUTED)
    d.text((x, 208), val, font=font(54, bold=True), fill=color)
d.text((64, 302), "Same 3 opponents, same seeds, same seat — only the bot version changes:", font=font(20, bold=True), fill=INK)
y = 340
cols = [(64, "OPPONENT"), (330, "SEED"), (560, c["nameX"].upper()), (760, c["nameY"].upper()), (980, "DIFF")]
card(d, [40, y, 1240, y + 40], fill=PANEL2)
for x, label in cols:
    d.text((x, y + 8), label, font=font(16, bold=True), fill=MUTED)
y += 48
for m in c["matches"]:
    d.text((64, y), m["opponent"], font=font(20), fill=INK)
    d.text((330, y), m["seed"], font=font(20), fill=MUTED)
    d.text((560, y), f"{m['scoreX']} : {m['oppScoreX']}", font=font(20), fill=INK)
    d.text((760, y), f"{m['scoreY']} : {m['oppScoreY']}", font=font(20, bold=True), fill=INK)
    d.text((980, y), f"+{m['diff']}" if m["diff"] >= 0 else str(m["diff"]), font=font(20, bold=True),
           fill=TEAL if m["diff"] >= 0 else BAD)
    y += 32
y += 8
d.text((64, y), f"Orders where the result changed ({c['changedCount']} total), first examples:", font=font(20, bold=True), fill=INK)
y += 36
for o in c["changed"][:3]:
    line = (f"vs {o['opponent']} {o['seed']} L{o['leg']} #{o['orderIndex'] + 1} "
            f"size {o['order']['size']}/ceil {o['order']['ceiling']}:  {c['nameX']} {o['outcomeX']}"
            f"{f' +{o['profitX']}' if o['profitX'] else ''}  ->  {c['nameY']} {o['outcomeY']}"
            f"{f' +{o['profitY']}' if o['profitY'] else ''}")
    d.text((64, y), line, font=font(19, mono=True), fill=INK)
    y += 30
save(img, "4-compare.png")
print("done")
