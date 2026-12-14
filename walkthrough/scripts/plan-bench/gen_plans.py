"""Synthetic architectural floor plans with known answers, for testing the plan reader.

Each plan is a random apartment (or a floor of several apartments) drawn the way real plans are:
thick walls (solid, grey, hatched or outlined), door gaps with a leaf and a swing arc (solid or
dashed, sometimes with a threshold line), windows as glass lines in the outer walls, sliding
balcony doors, columns, dimension chains, room names and areas, furniture, grid axes and a
title block. Some plans are degraded like scans or phone photos.

Writes <name>.png and <name>.truth.json (walls and openings in image pixels).

    python3 gen_plans.py OUT_DIR [count] [seed]
"""

import json
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT_DIRS = ["/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/truetype/liberation", "/usr/share/fonts/truetype/freefont"]


def font(size, bold=False):
    names = ["DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf"] if bold else ["DejaVuSans.ttf", "LiberationSans-Regular.ttf", "FreeSans.ttf"]
    for d in FONT_DIRS:
        for n in names:
            p = os.path.join(d, n)
            if os.path.exists(p):
                return ImageFont.truetype(p, max(6, int(size)))
    return ImageFont.load_default()


# ---------------------------------------------------------------- layout (meters)


def split_rooms(rng, x0, y0, x1, y1, depth, min_side):
    """Recursive cut of a rectangle into rooms; returns rooms and interior cut lines."""
    w, h = x1 - x0, y1 - y0
    if depth == 0 or (w < 2 * min_side and h < 2 * min_side) or (depth < 3 and rng.random() < 0.25 and w * h < 30):
        return [(x0, y0, x1, y1)], []
    vertical = w > h if abs(w - h) > 1 else rng.random() < 0.5
    if vertical and w < 2 * min_side:
        vertical = False
    if not vertical and h < 2 * min_side:
        vertical = True
    if vertical:
        c = round(rng.uniform(x0 + min_side, x1 - min_side) * 10) / 10
        a, la = split_rooms(rng, x0, y0, c, y1, depth - 1, min_side)
        b, lb = split_rooms(rng, c, y0, x1, y1, depth - 1, min_side)
        return a + b, la + lb + [("v", c, y0, y1)]
    c = round(rng.uniform(y0 + min_side, y1 - min_side) * 10) / 10
    a, la = split_rooms(rng, x0, y0, x1, c, depth - 1, min_side)
    b, lb = split_rooms(rng, x0, c, x1, y1, depth - 1, min_side)
    return a + b, la + lb + [("h", c, x0, x1)]


def make_layout(rng):
    units = rng.choice([1, 1, 2, 2, 3, 4])
    walls = []  # dict(o, c, a, b, t, outer)
    rooms = []
    if units == 1:
        W, H = rng.uniform(9, 15), rng.uniform(7, 12)
        boxes = [(0, 0, W, H)]
    else:
        # a floor: units side by side (and maybe two rows) around a stair core
        cols = units if units <= 2 else 2
        rows = 1 if units <= 2 else 2
        uw, uh = rng.uniform(8, 12), rng.uniform(7, 10)
        core = rng.uniform(2.6, 3.4)
        W = cols * uw + (core if cols == 2 else 0)
        H = rows * uh
        boxes = []
        for r in range(rows):
            for c in range(cols):
                x = c * (uw + core)
                boxes.append((x, r * uh, x + uw, (r + 1) * uh))
        if cols == 2:
            # core walls
            walls.append(dict(o="v", c=uw, a=0, b=H, t=0.25, outer=False))
            walls.append(dict(o="v", c=uw + core, a=0, b=H, t=0.25, outer=False))
            if rows == 2:
                walls.append(dict(o="h", c=uh, a=0, b=uw, t=0.25, outer=False))
                walls.append(dict(o="h", c=uh, a=uw + core, b=W, t=0.25, outer=False))
            rooms.append(dict(name="Stairs", box=(uw, 0, uw + core, H), stairs=True))
    tout = rng.choice([0.2, 0.25, 0.25, 0.3])
    tin = rng.choice([0.1, 0.1, 0.12, 0.15])
    walls += [
        dict(o="h", c=0, a=0, b=W, t=tout, outer=True),
        dict(o="h", c=H, a=0, b=W, t=tout, outer=True),
        dict(o="v", c=0, a=0, b=H, t=tout, outer=True),
        dict(o="v", c=W, a=0, b=H, t=tout, outer=True),
    ]
    names = ["Living", "Kitchen", "Bedroom", "Master bedroom", "Bath", "WC", "Study", "Laundry", "Safe room", "Dining", "Hall", "Storage", "Kids room"]
    for (bx0, by0, bx1, by1) in boxes:
        rs, cuts = split_rooms(rng, bx0, by0, bx1, by1, rng.choice([3, 3, 4]), rng.uniform(2.2, 2.8))
        for o, c, a, b in cuts:
            walls.append(dict(o=o, c=c, a=a, b=b, t=tin if rng.random() < 0.8 else 0.2, outer=False))
        for r in rs:
            rooms.append(dict(name=rng.choice(names), box=r))
    return W, H, walls, rooms, units


def interval_free(openings, a, b, pad):
    return all(b + pad <= o["from"] or a - pad >= o["to"] for o in openings)


def place_openings(rng, walls, rooms, W, H):
    """Doors on inner walls between rooms, windows/sliders on outer walls."""
    for wl in walls:
        wl["openings"] = []
    # perpendicular walls that meet each wall: keep openings clear of them
    def junctions(wl):
        js = [wl["a"], wl["b"]]
        for q in walls:
            if q["o"] != wl["o"] and q["a"] - 0.01 <= wl["c"] <= q["b"] + 0.01 and wl["a"] - 0.01 <= q["c"] <= wl["b"] + 0.01:
                js.append(q["c"])
        return sorted(js)

    for wl in walls:
        js = junctions(wl)
        for s0, s1 in zip(js, js[1:]):
            span = s1 - s0
            if wl["outer"]:
                # windows: 0-2 per stretch, sometimes a balcony slider
                n = rng.choice([0, 1, 1, 1, 2]) if span > 1.6 else 0
                for _ in range(n):
                    kind = "slider" if rng.random() < 0.15 and span > 3.2 else "window"
                    width = rng.uniform(2.0, 3.2) if kind == "slider" else rng.choice([0.8, 1.0, 1.2, 1.5, 1.8, 2.4])
                    if width > span - 0.6:
                        continue
                    for _try in range(6):
                        a = rng.uniform(s0 + 0.3 + wl["t"] / 2, s1 - 0.3 - wl["t"] / 2 - width)
                        if interval_free(wl["openings"], a, a + width, 0.4):
                            wl["openings"].append({"from": a, "to": a + width, "kind": kind})
                            break
            else:
                # one door in most inner stretches long enough; sometimes an open passage
                if span < 1.3 or rng.random() < 0.15:
                    continue
                kind = "door"
                width = rng.choice([0.7, 0.8, 0.8, 0.9, 0.9, 1.0])
                if rng.random() < 0.08 and span > 2.5:
                    kind, width = "passage", rng.uniform(1.4, 2.2)
                elif rng.random() < 0.08 and span > 2.2:
                    kind, width = "double", rng.choice([1.4, 1.6])
                if width > span - 0.4:
                    continue
                near_end = rng.random() < 0.6
                lo, hi = s0 + wl["t"] / 2 + 0.1, s1 - wl["t"] / 2 - 0.1 - width
                if hi <= lo:
                    continue
                a = (lo if rng.random() < 0.5 else hi) if near_end else rng.uniform(lo, hi)
                wl["openings"].append({"from": a, "to": a + width, "kind": kind, "hinge": rng.choice([0, 1]), "side": rng.choice([-1, 1])})
    # an entrance door in an outer or core wall
    cand = [w for w in walls if w["t"] >= 0.2]
    rng.shuffle(cand)
    for wl in cand:
        js = junctions(wl)
        for s0, s1 in zip(js, js[1:]):
            if s1 - s0 > 2.0:
                a = (s0 + s1) / 2 - 0.5
                if interval_free(wl["openings"], a, a + 1.0, 0.3):
                    wl["openings"].append({"from": a, "to": a + 1.0, "kind": "door", "hinge": rng.choice([0, 1]), "side": rng.choice([-1, 1])})
                    return


# ---------------------------------------------------------------- drawing


class Canvas:
    def __init__(self, W, H, ppm, margin, ss):
        self.ppm, self.m, self.ss = ppm, margin, ss
        self.w = int((W + 2 * margin) * ppm)
        self.h = int((H + 2 * margin) * ppm)
        self.img = Image.new("L", (self.w * ss, self.h * ss), 255)
        self.d = ImageDraw.Draw(self.img)

    def P(self, x, y):
        return ((x + self.m) * self.ppm * self.ss, (y + self.m) * self.ppm * self.ss)

    def px(self, v):  # meters -> supersampled px
        return v * self.ppm * self.ss

    def lw(self, px_final):
        return max(1, int(round(px_final * self.ss)))

    def line(self, a, b, width=1.0, fill=0, dash=None):
        p, q = self.P(*a), self.P(*b)
        if not dash:
            self.d.line([p, q], fill=fill, width=self.lw(width))
            return
        L = math.dist(p, q)
        on, off = self.px(dash[0]), self.px(dash[1])
        t = 0
        while t < L:
            t1 = min(L, t + on)
            f0, f1 = t / L, t1 / L
            self.d.line([(p[0] + (q[0] - p[0]) * f0, p[1] + (q[1] - p[1]) * f0), (p[0] + (q[0] - p[0]) * f1, p[1] + (q[1] - p[1]) * f1)], fill=fill, width=self.lw(width))
            t = t1 + off

    def rect(self, x0, y0, x1, y1, outline=0, fill=None, width=1.0):
        a, b = self.P(min(x0, x1), min(y0, y1)), self.P(max(x0, x1), max(y0, y1))
        self.d.rectangle([a, b], outline=outline, fill=fill, width=self.lw(width) if outline is not None else 0)

    def arc(self, cx, cy, r, a0, a1, width=1.0, dashed=False):
        c = self.P(cx, cy)
        R = self.px(r)
        box = [c[0] - R, c[1] - R, c[0] + R, c[1] + R]
        if not dashed:
            self.d.arc(box, a0, a1, fill=0, width=self.lw(width))
            return
        step = 6
        a = a0
        while a < a1:
            self.d.arc(box, a, min(a1, a + step * 0.55), fill=0, width=self.lw(width))
            a += step

    def text(self, x, y, s, size_m, bold=False, anchor="mm", rot=0):
        f = font(self.px(size_m), bold)
        if not rot:
            self.d.text(self.P(x, y), s, fill=0, font=f, anchor=anchor)
            return
        tw = int(self.px(size_m) * (len(s) * 0.7 + 2))
        th = int(self.px(size_m) * 1.6)
        t = Image.new("L", (tw, th), 0)
        ImageDraw.Draw(t).text((tw / 2, th / 2), s, fill=255, font=f, anchor="mm")
        t = t.rotate(rot, expand=True)
        p = self.P(x, y)
        self.img.paste(0, (int(p[0] - t.width / 2), int(p[1] - t.height / 2)), t)


def wall_mask(cv, walls, which, with_openings=True):
    """Supersampled boolean mask of the wall material (openings cut out)."""
    m = Image.new("1", cv.img.size, 0)
    d = ImageDraw.Draw(m)
    for wl in walls:
        if not which(wl):
            continue
        t = wl["t"]
        cuts = sorted(wl["openings"], key=lambda o: o["from"]) if with_openings else []
        pieces, cur = [], wl["a"] - t / 2
        for o in cuts:
            pieces.append((cur, o["from"]))
            cur = o["to"]
        pieces.append((cur, wl["b"] + t / 2))
        for a, b in pieces:
            if b - a <= 0.001:
                continue
            if wl["o"] == "h":
                p0, p1 = cv.P(a, wl["c"] - t / 2), cv.P(b, wl["c"] + t / 2)
            else:
                p0, p1 = cv.P(wl["c"] - t / 2, a), cv.P(wl["c"] + t / 2, b)
            d.rectangle([p0, (p1[0] - 1, p1[1] - 1)], fill=1)
    return np.array(m, dtype=bool)


def draw_walls(cv, rng, walls, style_outer, style_inner):
    arr = np.array(cv.img)
    for style, which in ((style_outer, lambda w: w["t"] >= 0.2), (style_inner, lambda w: w["t"] < 0.2)):
        m = wall_mask(cv, walls, which)
        if not m.any():
            continue
        ss = cv.ss
        lw = max(1, int(round(rng.uniform(0.8, 1.6) * ss)))
        er = m.copy()
        for dx, dy in ((lw, 0), (-lw, 0), (0, lw), (0, -lw)):
            er &= np.roll(np.roll(m, dx, 1), dy, 0)
        edge = m & ~er
        if style == "solid":
            arr[m] = 0
        elif style == "grey":
            arr[m] = rng.randint(70, 150)
            arr[edge] = 0
        elif style == "hatch":
            yy, xx = np.indices(m.shape)
            sp = int(rng.uniform(3.5, 7) * ss)
            hl = ((xx + yy) % sp) < max(1, ss)
            if rng.random() < 0.3:
                hl |= ((xx - yy) % sp) < max(1, ss)
            arr[m & hl] = 0
            arr[edge] = 0
        elif style == "outline":
            arr[edge] = 0
    cv.img = Image.fromarray(arr)
    cv.d = ImageDraw.Draw(cv.img)


def wall_xy(wl, along, across=0.0):
    return (along, wl["c"] + across) if wl["o"] == "h" else (wl["c"] + across, along)


def draw_openings(cv, rng, walls, door_style):
    thin = rng.uniform(0.7, 1.2)
    for wl in walls:
        t = wl["t"]
        for o in wl["openings"]:
            a, b, k = o["from"], o["to"], o["kind"]
            if k in ("window", "slider"):
                nl = rng.choice([2, 2, 3]) if k == "window" else 2
                if k == "window":
                    offs = [-t / 2, t / 2] if nl == 2 else [-t / 2, 0, t / 2]
                    if rng.random() < 0.5:
                        offs = [-t / 6, t / 6] if nl == 2 else [-t / 4, 0, t / 4]
                    for off in offs:
                        cv.line(wall_xy(wl, a, off), wall_xy(wl, b, off), thin)
                    # jamb lines
                    cv.line(wall_xy(wl, a, -t / 2), wall_xy(wl, a, t / 2), thin)
                    cv.line(wall_xy(wl, b, -t / 2), wall_xy(wl, b, t / 2), thin)
                else:
                    mid = (a + b) / 2
                    cv.rect(*wall_xy(wl, a, -0.06), *wall_xy(wl, mid + 0.1, -0.01), outline=0, width=thin)
                    cv.rect(*wall_xy(wl, mid - 0.1, 0.01), *wall_xy(wl, b, 0.06), outline=0, width=thin)
                    cv.line(wall_xy(wl, a, -t / 2), wall_xy(wl, a, t / 2), thin)
                    cv.line(wall_xy(wl, b, -t / 2), wall_xy(wl, b, t / 2), thin)
                continue
            if k == "passage":
                continue
            side = o.get("side", 1)
            face = side * t / 2
            if door_style["threshold"]:
                cv.line(wall_xy(wl, a, -t / 2), wall_xy(wl, b, -t / 2), thin * 0.8)
                if rng.random() < 0.5:
                    cv.line(wall_xy(wl, a, t / 2), wall_xy(wl, b, t / 2), thin * 0.8)
            leaves = [(a, b - a, 1), (b, b - a, -1)] if k != "double" else [(a, (b - a) / 2, 1), (b, (b - a) / 2, -1)]
            if k != "double":
                leaves = [leaves[o.get("hinge", 0)]]
            for hinge, r, dirn in leaves:
                tip = wall_xy(wl, hinge, face + side * r)
                base = wall_xy(wl, hinge, face)
                if door_style["leaf"] == "rect":
                    lt = 0.04 * dirn
                    p0 = wall_xy(wl, hinge, face)
                    p1 = wall_xy(wl, hinge + lt, face + side * r)
                    cv.rect(p0[0], p0[1], p1[0], p1[1], outline=0, width=thin)
                else:
                    cv.line(base, tip, thin * 1.3)
                # arc from leaf tip to the far jamb
                cx, cy = base
                if wl["o"] == "h":
                    ang_leaf = 90 if side > 0 else -90
                    ang_far = 0 if dirn > 0 else 180
                else:
                    ang_leaf = 0 if side > 0 else 180
                    ang_far = 90 if dirn > 0 else -90
                a0, a1 = sorted([ang_leaf, ang_far])
                if a1 - a0 > 180:
                    a0, a1 = a1, a0 + 360
                cv.arc(cx, cy, r, a0, a1, thin * 0.8, door_style["dashed"])


def draw_noise(cv, rng, W, H, walls, rooms, level):
    thin = 0.8
    # dimension chains on two or four sides
    sides = ["top", "bottom", "left", "right"][: rng.choice([2, 4])]
    for side in sides:
        horiz = side in ("top", "bottom")
        off = (-1.2 if side in ("top", "left") else 1.2)
        base = (0 if side in ("top", "left") else (H if horiz else W)) + off
        ticks = {0.0, W if horiz else H}
        for wl in walls:
            if wl["outer"] and wl["o"] == ("h" if horiz else "v") and abs(wl["c"] - (0 if side in ("top", "left") else (H if horiz else W))) < 0.01:
                for o in wl["openings"]:
                    ticks |= {o["from"], o["to"]}
        ticks = sorted(ticks)
        for row, ts in enumerate([ticks, [ticks[0], ticks[-1]]]):
            c = base + row * off * 0.6
            p = (lambda v: (v, c)) if horiz else (lambda v: (c, v))
            cv.line(p(ts[0] - 0.2), p(ts[-1] + 0.2), thin)
            for v in ts:
                q0, q1 = ((v - 0.1, c + 0.1), (v + 0.1, c - 0.1)) if horiz else ((c - 0.1, v + 0.1), (c + 0.1, v - 0.1))
                cv.line(q0, q1, 2.0)
                # extension line toward the building
                e0 = (v, c - off * 0.15) if horiz else (c - off * 0.15, v)
                e1 = (v, c - off * 0.85) if horiz else (c - off * 0.85, v)
                cv.line(e0, e1, 0.6)
            for v0, v1 in zip(ts, ts[1:]):
                s = f"{(v1 - v0) * 100:.0f}"
                m = (v0 + v1) / 2
                if horiz:
                    cv.text(m, c - 0.18, s, 0.2)
                else:
                    cv.text(c - 0.18, m, s, 0.2, rot=90)
    # grid axes with bubbles
    if rng.random() < 0.4:
        for i, x in enumerate(sorted({w["c"] for w in walls if w["o"] == "v"})[:5]):
            cv.line((x, -2.6), (x, H + 2.6), 0.6, dash=(0.6, 0.15))
            cv.d.ellipse([cv.P(x - 0.3, -3.2), cv.P(x + 0.3, -2.6)], outline=0, width=cv.lw(1))
            cv.text(x, -2.9, "ABCDE"[i], 0.3)
    # room labels and furniture
    for r in rooms:
        x0, y0, x1, y1 = r["box"]
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        if r.get("stairs"):
            for k in range(14):
                y = y0 + 0.6 + k * 0.28
                if y < y1 - 0.6:
                    cv.line((x0 + 0.3, y), (x1 - 0.3, y), thin)
            continue
        cv.text(cx, cy - 0.2, r["name"].upper() if rng.random() < 0.3 else r["name"], rng.uniform(0.22, 0.35), bold=rng.random() < 0.4)
        cv.text(cx, cy + 0.2, f"{(x1 - x0) * (y1 - y0):.1f} m²", 0.18)
        if level < 1:
            continue
        w, h = x1 - x0, y1 - y0
        pick = rng.random()
        if "bed" in r["name"].lower() and w > 3 and h > 3:
            bx, by = x0 + w / 2 - 0.8, y0 + 0.3
            cv.rect(bx, by, bx + 1.6, by + 2.0, width=thin)
            cv.rect(bx + 0.1, by + 0.1, bx + 0.75, by + 0.45, width=thin)
            cv.rect(bx + 0.85, by + 0.1, bx + 1.5, by + 0.45, width=thin)
            cv.rect(x1 - 0.75, y0 + 0.15, x1 - 0.15, y0 + 2.2, width=thin)  # wardrobe
            cv.line((x1 - 0.75, y0 + 0.15), (x1 - 0.15, y0 + 2.2), thin)
        elif r["name"] in ("Bath", "WC"):
            cv.d.ellipse([cv.P(x0 + 0.2, y0 + 0.2), cv.P(x0 + 0.6, y0 + 0.75)], outline=0, width=cv.lw(thin))
            cv.rect(x0 + 0.15, y0 + 0.15, x0 + 0.65, y0 + 0.3, width=thin)
            if w > 1.8:
                cv.rect(x1 - 0.85, y0 + 0.15, x1 - 0.15, y0 + 1.85, width=thin)
                cv.d.rounded_rectangle([cv.P(x1 - 0.78, y0 + 0.25), cv.P(x1 - 0.22, y0 + 1.75)], radius=cv.px(0.2), outline=0, width=cv.lw(thin))
        elif r["name"] == "Kitchen" and w > 2.4:
            cv.line((x0 + 0.15, y0 + 0.75), (x1 - 0.15, y0 + 0.75), thin)
            cv.rect(x0 + 0.6, y0 + 0.2, x0 + 1.4, y0 + 0.65, width=thin)
            for k in range(4):
                cx2 = x0 + 1.8 + (k % 2) * 0.3
                cy2 = y0 + 0.3 + (k // 2) * 0.25
                cv.d.ellipse([cv.P(cx2 - 0.1, cy2 - 0.1), cv.P(cx2 + 0.1, cy2 + 0.1)], outline=0, width=cv.lw(thin))
        elif r["name"] in ("Living", "Dining") and w > 3.2 and h > 3:
            sx, sy = x0 + 0.4, y1 - 1.3
            cv.rect(sx, sy, sx + 2.2, sy + 0.9, width=thin)
            cv.rect(sx + 0.1, sy + 0.1, sx + 2.1, sy + 0.3, width=thin)
            cv.d.ellipse([cv.P(cx - 0.6, cy + 0.4), cv.P(cx + 0.6, cy + 1.6)], outline=0, width=cv.lw(thin))
        elif pick < 0.3:
            cv.rect(cx - 0.6, cy + 0.5, cx + 0.6, cy + 1.2, width=thin)
    # columns at a few outer corners / junctions
    if rng.random() < 0.4:
        for (x, y) in [(0, 0), (W, 0), (0, H), (W, H)]:
            s = 0.2
            cv.rect(x - s, y - s, x + s, y + s, outline=0, fill=0)
    # title block and north arrow
    if level >= 1:
        tx = W + 2.0
        cv.rect(tx, -1.5, tx + 1.4, H + 1.5, width=1.2)
        for i, s in enumerate(["PROJECT", "Residential", "SCALE 1:100", "DATE 2026", "DRAWING A-101"]):
            cv.text(tx + 0.7, -1.0 + i * 0.6, s, 0.16, bold=i == 0)
        cv.d.polygon([cv.P(-1.6, H + 1.6), cv.P(-1.4, H + 1.0), cv.P(-1.2, H + 1.6)], outline=0, fill=0)
        cv.text(-1.4, H + 0.8, "N", 0.25, bold=True)


def degrade(img, rng, kind):
    if kind == "clean":
        return img
    a = np.array(img).astype(np.float32)
    if kind in ("scan", "photo"):
        a = a * rng.uniform(0.85, 0.95) + rng.uniform(5, 20)
        a += np.random.default_rng(rng.randint(0, 1 << 30)).normal(0, 6 if kind == "scan" else 10, a.shape)
    if kind == "photo":
        h, w = a.shape
        yy, xx = np.mgrid[0:h, 0:w]
        shade = 1 - 0.25 * (((xx - w * rng.uniform(0.3, 0.7)) / w) ** 2 + ((yy - h * rng.uniform(0.3, 0.7)) / h) ** 2)
        a *= shade
    out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    out = out.filter(ImageFilter.GaussianBlur(rng.uniform(0.5, 1.0)))
    if kind == "photo":
        out = out.rotate(rng.uniform(-2.5, 2.5), fillcolor=int(rng.uniform(170, 210)), resample=Image.BICUBIC)
    return out


def make_plan(seed, name, out_dir):
    rng = random.Random(seed)
    W, H, walls, rooms, units = make_layout(rng)
    place_openings(rng, walls, rooms, W, H)
    # image size: real uploads are 1500-5000 px across
    target = rng.choice([1600, 2200, 2800, 3500, 4500])
    margin = 3.2
    ppm = target / (W + 2 * margin + 2)
    ss = 2
    cv = Canvas(W + 2, H, ppm, margin, ss)
    styles = ["solid", "grey", "hatch", "outline"]
    so = rng.choice(styles[:3] + ["solid", "grey"])
    si = so if rng.random() < 0.5 else rng.choice(styles)
    door_style = dict(dashed=rng.random() < 0.4, leaf=rng.choice(["line", "rect"]), threshold=rng.random() < 0.35)
    level = rng.choice([0, 1, 1, 2])
    draw_walls(cv, rng, walls, so, si)
    draw_openings(cv, rng, walls, door_style)
    draw_noise(cv, rng, W, H, walls, rooms, level)
    img = cv.img.resize((cv.w, cv.h), Image.LANCZOS)
    deg = rng.choice(["clean", "clean", "clean", "scan", "photo"])
    img = degrade(img, rng, deg)
    img.convert("RGB").save(os.path.join(out_dir, name + ".png"))
    k = ppm

    def P(x, y):
        return [round((x + margin) * k, 1), round((y + margin) * k, 1)]

    truth = dict(
        name=name,
        seed=seed,
        size=[cv.w, cv.h],
        px_per_m=k,
        style=dict(outer=so, inner=si, door=door_style, noise=level, degrade=deg, units=units),
        rooms=[dict(name=r["name"], box=P(r["box"][0], r["box"][1]) + P(r["box"][2], r["box"][3])) for r in rooms if not r.get("stairs")],
        walls=[
            dict(
                a=P(*wall_xy(wl, wl["a"])),
                b=P(*wall_xy(wl, wl["b"])),
                t=round(wl["t"] * k, 1),
                outer=wl["outer"],
                openings=[dict(kind=o["kind"], a=P(*wall_xy(wl, o["from"])), b=P(*wall_xy(wl, o["to"]))) for o in wl["openings"]],
            )
            for wl in walls
        ],
    )
    with open(os.path.join(out_dir, name + ".truth.json"), "w") as f:
        json.dump(truth, f)
    return truth


if __name__ == "__main__":
    out = sys.argv[1]
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 24
    seed0 = int(sys.argv[3]) if len(sys.argv) > 3 else 1000
    os.makedirs(out, exist_ok=True)
    for i in range(n):
        t = make_plan(seed0 + i, f"syn-{seed0 + i}", out)
        print(t["name"], t["size"], t["style"])
