"""HARD hand sketches, with known answers for shape AND size.

Harder than gen_sketches.py on purpose, to find where the reader breaks:
  - outlines that are not a box: L-shapes and notches (corner rooms cut away)
  - walls drawn four ways: a pen line, a thick marker line, two parallel lines, two lines hatched
  - doors as a bare gap, gap + swing arc, gap + arc + leaf; windows as a thin line, two or three lines
  - furniture doodles (beds, tables, sofas), room names, scribbles, arrows
  - written sizes (room "a x b", along walls, dimension chains) in m / cm / mm
  - out of proportion (each stretch +-0..35%)
  - phone photos: paper lying on a table (background around it), turned, slight perspective, shading

Writes <name>.png and <name>.truth.json with BOTH formats:
  for score.py (shape): px_per_m, style, walls (a, b, t, outer, openings), rooms[].box
  for score_measure.py (size): rooms[].box_m / box_px, dims
All pixel positions are in the final (photographed) image.

    python3 gen_sketches2.py OUT_DIR [count] [seed]
"""

import json
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_plans import split_rooms  # noqa: E402
from gen_sketches import HANDS, Pen, apply_map, fmt, hand_font, make_map, paper, written_value  # noqa: E402

SS = 2
NAMES = ["Living", "Kitchen", "Bedroom", "Master", "Bath", "WC", "Study", "Kids", "Dining", "Hall", "Laundry", "Mamad", "Salon"]


# ------------------------------------------------------------------ layout


def layout(rng):
    W, H = round(rng.uniform(8, 14), 1), round(rng.uniform(6.5, 11), 1)
    rs, _ = split_rooms(rng, 0, 0, W, H, rng.choice([3, 3, 4]), rng.uniform(2.2, 2.9))
    rooms = [list(r) for r in rs]
    shape = "box"
    # cut away one or two corner rooms: L-shape / notch
    if len(rooms) >= 5 and rng.random() < 0.55:
        corner = [r for r in rooms if (r[0] < 0.01 or r[2] > W - 0.01) and (r[1] < 0.01 or r[3] > H - 0.01)]
        cut = rng.sample(corner, min(len(corner), rng.choice([1, 1, 2])))
        rooms = [r for r in rooms if r not in cut]
        shape = "L" if len(cut) == 1 else "notched"
    return W, H, [dict(name=rng.choice(NAMES), box=tuple(r)) for r in rooms], shape


def walls_from_rooms(rooms):
    """Every room edge, merged per line: stretches with a room on both sides are inner walls."""
    lines = {}
    for i, r in enumerate(rooms):
        x0, y0, x1, y1 = r["box"]
        for o, c, a, b, side in (("h", y0, x0, x1, 1), ("h", y1, x0, x1, -1), ("v", x0, y0, y1, 1), ("v", x1, y0, y1, -1)):
            lines.setdefault((o, round(c, 3)), []).append((a, b, side, i))
    walls = []
    for (o, c), ivs in lines.items():
        cuts = sorted({round(v, 3) for a, b, _, _ in ivs for v in (a, b)})
        run = None
        for p, q in zip(cuts, cuts[1:]):
            m = (p + q) / 2
            sides = {s for a, b, s, _ in ivs if a <= m <= b}
            rooms_here = tuple(sorted(i for a, b, s, i in ivs if a <= m <= b))
            if not sides:
                if run:
                    walls.append(run)
                run = None
                continue
            outer = len(sides) == 1
            if run and run["outer"] == outer and abs(run["b"] - p) < 1e-6 and run["rooms"] == rooms_here:
                run["b"] = q
            else:
                if run:
                    walls.append(run)
                run = dict(o=o, c=c, a=p, b=q, outer=outer, rooms=rooms_here)
        if run:
            walls.append(run)
    # join consecutive pieces of one line with the same outer/inner kind (only split where rooms change for doors)
    return walls


def place_openings(rng, walls):
    entrance = False
    for wl in walls:
        L = wl["b"] - wl["a"]
        wl["openings"] = []
        if not wl["outer"]:
            if L > 1.3 and rng.random() < 0.85:
                w = rng.choice([0.8, 0.8, 0.9, 1.0])
                g0 = rng.uniform(wl["a"] + 0.2, wl["b"] - 0.2 - w)
                wl["openings"].append(dict(kind="door", f=g0, t=g0 + w))
        else:
            if not entrance and L > 2.0 and rng.random() < 0.3:
                g0 = rng.uniform(wl["a"] + 0.3, wl["b"] - 1.3)
                wl["openings"].append(dict(kind="door", f=g0, t=g0 + 1.0))
                entrance = True
            elif L > 2.2 and rng.random() < 0.7:
                w = rng.choice([1.0, 1.2, 1.5, 1.8])
                if w < L - 0.6:
                    g0 = rng.uniform(wl["a"] + 0.3, wl["b"] - 0.3 - w)
                    wl["openings"].append(dict(kind="window", f=g0, t=g0 + w))


# ------------------------------------------------------------------ photo geometry


def homography(src, dst):
    A, b = [], []
    for (x, y), (u, v) in zip(src, dst):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); b.append(v)
    h = np.linalg.solve(np.array(A, float), np.array(b, float))
    return np.append(h, 1).reshape(3, 3)


def apply_h(Hm, x, y):
    p = Hm @ np.array([x, y, 1.0])
    return float(p[0] / p[2]), float(p[1] / p[2])


def photograph(img, rng, kind):
    """Paper flat (scan) or lying on a table (photo). Returns image and paper->image homography."""
    w, h = img.size
    if kind == "clean":
        return img, np.eye(3)
    if kind == "scan":
        a = np.array(img).astype(np.float32) * rng.uniform(0.9, 0.97) + np.random.default_rng(rng.randint(0, 1 << 30)).normal(0, 5, (h, w, 3))
        return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)), np.eye(3)
    # photo: the page sits inside a bigger frame, a little turned and in perspective
    pad = rng.uniform(0.04, 0.12)
    W2, H2 = int(w * (1 + 2 * pad)), int(h * (1 + 2 * pad))
    ang = math.radians(rng.uniform(-4, 4))
    cx, cy = W2 / 2, H2 / 2
    src = [(0, 0), (w, 0), (w, h), (0, h)]
    dst = []
    for (x, y) in src:
        dx, dy = x - w / 2, y - h / 2
        rx, ry = dx * math.cos(ang) - dy * math.sin(ang), dx * math.sin(ang) + dy * math.cos(ang)
        dst.append((cx + rx + rng.uniform(-0.025, 0.025) * w, cy + ry + rng.uniform(-0.025, 0.025) * h))
    Hm = homography(src, dst)
    inv = np.linalg.inv(Hm)
    inv = inv / inv[2, 2]
    table = rng.choice([(120, 85, 55), (70, 70, 72), (180, 175, 165), (40, 35, 30)])
    bg = Image.new("RGB", (W2, H2), table)
    page = img.transform((W2, H2), Image.PERSPECTIVE, tuple(inv.flatten()[:8]), resample=Image.BICUBIC, fillcolor=None)
    mask = Image.new("L", (w, h), 255).transform((W2, H2), Image.PERSPECTIVE, tuple(inv.flatten()[:8]), resample=Image.BILINEAR)
    bg.paste(page, (0, 0), mask)
    a = np.array(bg).astype(np.float32)
    yy, xx = np.mgrid[0:H2, 0:W2]
    shade = 1 - 0.35 * (((xx - W2 * rng.uniform(0.2, 0.8)) / W2) ** 2 + ((yy - H2 * rng.uniform(0.2, 0.8)) / H2) ** 2)
    if rng.random() < 0.4:  # a soft shadow across part of the page (phone/hand)
        sx = rng.uniform(0.2, 0.8) * W2
        shade *= 1 - 0.18 * (1 / (1 + np.exp(-(xx - sx) / (0.05 * W2))))
    a = a * shade[..., None] + np.random.default_rng(rng.randint(0, 1 << 30)).normal(0, 6, a.shape)
    out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(rng.uniform(0.6, 1.1)))
    return out, Hm


# ------------------------------------------------------------------ drawing


def make_sketch(seed, name, out_dir):
    rng = random.Random(seed)
    W, H, rooms, shape = layout(rng)
    walls = walls_from_rooms(rooms)
    place_openings(rng, walls)
    loose = rng.choice([0.0, 0.15, 0.25, 0.35])
    xs = sorted({r["box"][0] for r in rooms} | {r["box"][2] for r in rooms})
    ys = sorted({r["box"][1] for r in rooms} | {r["box"][3] for r in rooms})
    xmap, ymap = make_map(rng, xs, loose), make_map(rng, ys, loose)
    target = rng.choice([1600, 2000, 2600, 3200])
    margin = 2.4
    dw, dh = xmap[-1][1], ymap[-1][1]
    ppu = target / (dw + 2 * margin)
    Wpx, Hpx = int((dw + 2 * margin) * ppu), int((dh + 2 * margin) * ppu)
    Pm = lambda x, y: ((apply_map(xmap, x) + margin) * ppu, (apply_map(ymap, y) + margin) * ppu)  # final px, flat page
    P = lambda x, y: tuple(v * SS for v in Pm(x, y))

    paper_kind = rng.choice(["white", "white", "grid", "cream"])
    img = paper(rng, Wpx * SS, Hpx * SS, paper_kind)
    ink = rng.choice([(35, 35, 40), (30, 40, 95), (55, 55, 60)])
    wall_style = rng.choice(["pen", "pen", "marker", "double", "double", "hatched"])
    pen_w = {"pen": rng.uniform(2.5, 4.5), "marker": rng.uniform(6, 10), "double": rng.uniform(1.8, 3), "hatched": rng.uniform(1.8, 3)}[wall_style] * SS
    pen = Pen(img, rng, ink, pen_w)
    draw = ImageDraw.Draw(img)
    thin = max(SS, pen_w * 0.45)
    tw = rng.uniform(0.15, 0.25)  # drawn wall thickness for double lines (m, roughly)
    door_style = rng.choice(["gap", "arc", "arc+leaf"])
    win_style = rng.choice(["one", "two", "three"])

    def wall_pts(wl, s, off=0.0):
        return P(s, wl["c"] + off) if wl["o"] == "h" else P(wl["c"] + off, s)

    for wl in walls:
        cur = wl["a"]
        pieces = []
        for op in sorted(wl["openings"], key=lambda o: o["f"]) + [dict(f=wl["b"], t=wl["b"], kind=None)]:
            if op["f"] > cur:
                pieces.append((cur, op["f"]))
            cur = op["t"]
        for p0, p1 in pieces:
            if wall_style in ("pen", "marker"):
                pen.stroke(wall_pts(wl, p0), wall_pts(wl, p1))
            else:
                e0 = p0 - (tw / 2 if abs(p0 - wl["a"]) < 1e-6 else 0)
                e1 = p1 + (tw / 2 if abs(p1 - wl["b"]) < 1e-6 else 0)
                for off in (-tw / 2, tw / 2):
                    pen.stroke(wall_pts(wl, e0, off), wall_pts(wl, e1, off), wobble=0.6)
                # close the ends at openings
                for e, at_end in ((p0, abs(p0 - wl["a"]) > 1e-6), (p1, abs(p1 - wl["b"]) > 1e-6)):
                    if at_end:
                        pen.stroke(wall_pts(wl, e, -tw / 2), wall_pts(wl, e, tw / 2), wobble=0.2)
                if wall_style == "hatched":
                    s = p0
                    while s < p1 - 0.05:
                        a0 = wall_pts(wl, s, -tw / 2)
                        a1 = wall_pts(wl, min(p1, s + tw), tw / 2)
                        draw.line([a0, a1], fill=ink, width=int(SS * 1.2))
                        s += 0.12
        for op in wl["openings"]:
            q0, q1 = wall_pts(wl, op["f"]), wall_pts(wl, op["t"])
            if op["kind"] == "window":
                n = {"one": 1, "two": 2, "three": 3}[win_style]
                for k in range(n):
                    off = (k - (n - 1) / 2) * 0.07
                    pen.stroke(wall_pts(wl, op["f"], off), wall_pts(wl, op["t"], off), width=thin * 0.8, wobble=0.3)
            elif door_style != "gap":
                r = math.dist(q0, q1)
                side = rng.choice([-1, 1])
                if wl["o"] == "h":
                    start = 0 if side > 0 else 270
                else:
                    start = 90 if side > 0 else 0
                draw.arc([q0[0] - r, q0[1] - r, q0[0] + r, q0[1] + r], start, start + 90, fill=ink, width=int(thin * 0.8))
                if door_style == "arc+leaf":
                    lp = (q0[0], q0[1] + side * r) if wl["o"] == "h" else (q0[0] + side * r, q0[1])
                    pen.stroke(q0, lp, width=thin, wobble=0.3)

    font_name = rng.choice(HANDS)
    fsize = ppu * rng.uniform(0.3, 0.42) * SS
    font, small = hand_font(font_name, fsize), hand_font(font_name, fsize * 0.85)
    # furniture doodles and labels
    for r in rooms:
        x0, y0, x1, y1 = r["box"]
        cx, cy = P((x0 + x1) / 2, (y0 + y1) / 2)
        pen.text(img, (cx, cy - fsize * 0.6), r["name"], font)
        if rng.random() < 0.5 and (x1 - x0) > 2.6 and (y1 - y0) > 2.6:
            kind = rng.choice(["bed", "table", "sofa"])
            a = P(x0 + 0.5, y1 - 2.4)
            if kind == "bed":
                b = P(x0 + 2.1, y1 - 0.4)
                draw.rectangle([a, b], outline=ink, width=int(thin * 0.7))
                draw.line([a[0], a[1] + (b[1] - a[1]) * 0.2, b[0], a[1] + (b[1] - a[1]) * 0.2], fill=ink, width=int(thin * 0.6))
            elif kind == "table":
                c = P(x1 - 1.2, y1 - 1.2)
                rr = 0.5 * ppu * SS
                draw.ellipse([c[0] - rr, c[1] - rr, c[0] + rr, c[1] + rr], outline=ink, width=int(thin * 0.7))
            else:
                b = P(x0 + 2.4, y1 - 1.5)
                draw.rectangle([a, b], outline=ink, width=int(thin * 0.7))
        if rng.random() < 0.15:  # a scribbled arrow
            s = P(x0 + 0.4, y0 + 0.5)
            e = P(x0 + 1.3, y0 + 0.9)
            pen.stroke(s, e, width=thin * 0.7)

    # written sizes
    dims = []
    numbers = rng.random() > 0.08
    modes = rng.sample(["room", "walls", "chain"], rng.choice([1, 1, 2])) if numbers else []
    unit = rng.choice(["m2", "m2", "m1", "cm", "cm", "mm"])

    def add_dim(text, axis, a_m, b_m, at, inner):
        dims.append(dict(text=text, value_m=round(written_value(text, unit), 3), axis=axis, inner=inner, a_m=a_m, b_m=b_m, at_flat=[at[0] / SS, at[1] / SS]))

    for r in rooms:
        x0, y0, x1, y1 = r["box"]
        cx, cy = P((x0 + x1) / 2, (y0 + y1) / 2)
        if "room" in modes:
            t1, t2 = fmt(rng, x1 - x0, unit), fmt(rng, y1 - y0, unit)
            at = (cx, cy + fsize * 0.7)
            pen.text(img, at, f"{t1} x {t2}" if rng.random() < 0.7 else f"{t1}x{t2}", small)
            add_dim(t1, "x", x0, x1, at, True)
            add_dim(t2, "y", y0, y1, at, True)
        if "walls" in modes:
            t1 = fmt(rng, x1 - x0, unit)
            at = P((x0 + x1) / 2, y0)
            at = (at[0], at[1] + fsize * 0.8)
            pen.text(img, at, t1, small)
            add_dim(t1, "x", x0, x1, at, True)
    if "chain" in modes:
        bx0, by0 = min(r["box"][0] for r in rooms), min(r["box"][1] for r in rooms)
        top = [r for r in rooms if r["box"][1] < 0.01]
        left = [r for r in rooms if r["box"][0] < 0.01]
        for axis, rs in (("x", top), ("y", left)):
            stops = sorted({round(v, 3) for r in rs for v in ((r["box"][0], r["box"][2]) if axis == "x" else (r["box"][1], r["box"][3]))})
            o = -1.0
            pt = (lambda v: (P(v, 0)[0], P(0, 0)[1] + o * ppu * SS)) if axis == "x" else (lambda v: (P(0, 0)[0] + o * ppu * SS, P(0, v)[1]))
            pen.stroke(pt(stops[0]), pt(stops[-1]), width=SS * 1.3, wobble=0.5)
            for v in stops:
                p = pt(v)
                d8 = 8 * SS
                pen.stroke((p[0], p[1] - d8), (p[0], p[1] + d8)) if axis == "x" else pen.stroke((p[0] - d8, p[1]), (p[0] + d8, p[1]))
            for v0, v1 in zip(stops, stops[1:]):
                a, b = pt(v0), pt(v1)
                t = fmt(rng, v1 - v0, unit)
                m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                at = (m[0], m[1] - fsize * 0.6) if axis == "x" else (m[0] - fsize * 0.6, m[1])
                pen.text(img, at, t, small, rot=0 if axis == "x" else 90)
                add_dim(t, axis, v0, v1, at, False)

    img = img.resize((Wpx, Hpx), Image.LANCZOS)
    deg = rng.choice(["clean", "scan", "photo", "photo"])
    img, Hm = photograph(img, rng, deg)
    img.save(os.path.join(out_dir, name + ".png"))
    T = lambda x, y: [round(v, 1) for v in apply_h(Hm, x, y)]
    Tm = lambda x, y: T(*Pm(x, y))

    def box_px(b):
        pts = [Tm(b[0], b[1]), Tm(b[2], b[1]), Tm(b[2], b[3]), Tm(b[0], b[3])]
        return [min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)]

    wthick = (pen_w / SS) if wall_style in ("pen", "marker") else tw * ppu
    truth = dict(
        name=name, seed=seed, size=list(img.size), kind="sketch2", text_px=round(fsize * 0.85 / SS, 1), px_per_m=round(ppu, 2),
        style=dict(outer=wall_style, inner=wall_style, door=dict(dashed=False, style=door_style), window=win_style, degrade=deg,
                   scale=f"loose{loose:.2f}", shape=shape, paper=paper_kind, modes=modes, unit=unit, font=font_name),
        overall_m=[W, H],
        rooms=[dict(name=r["name"], box_m=[round(v, 3) for v in r["box"]], box=box_px(r["box"]), box_px=box_px(r["box"])) for r in rooms],
        walls=[dict(a=Tm(*((w["a"], w["c"]) if w["o"] == "h" else (w["c"], w["a"]))), b=Tm(*((w["b"], w["c"]) if w["o"] == "h" else (w["c"], w["b"]))),
                    t=round(max(3.0, wthick), 1), outer=w["outer"],
                    openings=[dict(kind=o["kind"], a=Tm(*((o["f"], w["c"]) if w["o"] == "h" else (w["c"], o["f"]))), b=Tm(*((o["t"], w["c"]) if w["o"] == "h" else (w["c"], o["t"])))) for o in w["openings"]])
               for w in walls],
        dims=[dict(text=d["text"], value_m=d["value_m"], true_m=round(d["b_m"] - d["a_m"], 3), axis=d["axis"], inner=d["inner"], at_px=T(*d["at_flat"]),
                   a_px=round(Tm(d["a_m"], d["a_m"])[0 if d["axis"] == "x" else 1], 1), b_px=round(Tm(d["b_m"], d["b_m"])[0 if d["axis"] == "x" else 1], 1)) for d in dims],
    )
    with open(os.path.join(out_dir, name + ".truth.json"), "w") as f:
        json.dump(truth, f)
    return truth


if __name__ == "__main__":
    out = sys.argv[1]
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 30
    seed0 = int(sys.argv[3]) if len(sys.argv) > 3 else 5000
    os.makedirs(out, exist_ok=True)
    for i in range(n):
        t = make_sketch(seed0 + i, f"hs-{seed0 + i}", out)
        s = t["style"]
        print(t["name"], t["size"], s["outer"], s["shape"], s["degrade"], s["door"]["style"], s["modes"], len(t["rooms"]), "rooms")
