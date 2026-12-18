"""Hand sketches and drawn plans WITH WRITTEN DIMENSIONS, for testing true-size reading.

A real hand sketch is rarely to scale: one room is drawn too wide, another too short. The numbers
written on it are the truth. So each sketch here is a random apartment drawn deliberately out of
proportion (every span between walls stretched or squeezed by up to +-35%), with pen walls,
door gaps, and its sizes written the ways people write them:

  room   "3.40 x 2.80" (or "340x280") under the room name
  walls  a number along the top and the left wall inside each room
  chain  dimension lines outside the plan with ticks or arrows, a number per stretch + overall

Units vary (3.4 / 3.40 / 340 / 3.40m). Paper varies (white, grid, cream), some are phone photos
(shading, rotation, blur). A few have no numbers at all (the reader must then ask for one length).
Some are "ruler" sketches drawn to scale, as a control.

Writes <name>.png and <name>.truth.json:
  rooms:  name, box_m (true, meters), box_px (as drawn, image pixels)
  dims:   every number written: value_m, text, axis, a_px/b_px (span it measures, along the axis),
          at_px (where the text is) -- the "perfect reader" answer
  xmap/ymap: true meters -> sketch px breakpoints (the distortion)

    python3 gen_sketches.py OUT_DIR [count] [seed]

Needs handwriting fonts (OFL, from Google Fonts) in $HAND_FONTS (default /tmp/hfonts):
Caveat.ttf, PatrickHand.ttf, Kalam.ttf, GochiHand.ttf, ArchitectsDaughter.ttf. See README.md.
"""

import json
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_plans import split_rooms  # noqa: E402

FONT_DIR = os.environ.get("HAND_FONTS", "/tmp/hfonts")
HANDS = ["Caveat.ttf", "PatrickHand.ttf", "Kalam.ttf", "GochiHand.ttf", "ArchitectsDaughter.ttf"]
SS = 2  # supersampling


def hand_font(name, px):
    return ImageFont.truetype(os.path.join(FONT_DIR, name), max(8, int(px)))


def layout(rng):
    W, H = round(rng.uniform(7, 13), 1), round(rng.uniform(6, 10.5), 1)
    rs, cuts = split_rooms(rng, 0, 0, W, H, rng.choice([2, 3, 3]), rng.uniform(2.3, 3.0))
    names = ["Living", "Kitchen", "Bedroom", "Master", "Bath", "WC", "Study", "Kids", "Dining", "Hall", "Laundry", "Mamad"]
    rooms = [dict(name=rng.choice(names), box=r) for r in rs]
    return W, H, rooms, cuts


def make_map(rng, stops, loose):
    """Piecewise-linear true-meters -> drawn-units map, each span stretched by its own factor."""
    stops = sorted(set(round(s, 3) for s in stops))
    out = [(stops[0], 0.0)]
    for a, b in zip(stops, stops[1:]):
        f = 1 + rng.uniform(-loose, loose)
        out.append((b, out[-1][1] + (b - a) * f))
    return out


def apply_map(m, v):
    for (a, A), (b, B) in zip(m, m[1:]):
        if v <= b + 1e-9:
            return A + (v - a) * (B - A) / ((b - a) or 1e-9)
    (a, A), (b, B) = m[-2], m[-1]
    return B + (v - b) * (B - A) / ((b - a) or 1e-9)


def fmt(rng, meters, unit):
    if unit == "cm":
        return f"{round(meters * 100 / 5) * 5:.0f}"
    if unit == "mm":
        return f"{round(meters * 1000 / 10) * 10:.0f}"
    if unit == "m1":
        return f"{meters:.1f}".rstrip("0").rstrip(".") if rng.random() < 0.3 else f"{meters:.2f}"
    return f"{meters:.2f}m"


def written_value(text, unit):
    t = text.lower().replace("m", "")
    v = float(t)
    return v / 100 if unit == "cm" else v / 1000 if unit == "mm" else v


class Pen:
    def __init__(self, img, rng, ink, width):
        self.d = ImageDraw.Draw(img)
        self.rng, self.ink, self.w = rng, ink, width

    def stroke(self, a, b, width=None, wobble=1.0):
        """A hand line: slight bow, jitter and overshoot."""
        rng = self.rng
        width = width or self.w
        L = math.dist(a, b)
        if L < 1:
            return
        n = max(2, int(L / (14 * SS)))
        nx, ny = -(b[1] - a[1]) / L, (b[0] - a[0]) / L
        bow = rng.uniform(-1, 1) * min(6 * SS, L * 0.008) * wobble
        over = rng.uniform(-2, 5) * SS * wobble
        ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        a = (a[0] - ux * over, a[1] - uy * over)
        b = (b[0] + ux * rng.uniform(-2, 5) * SS * wobble, b[1] + uy * rng.uniform(-2, 5) * SS * wobble)
        pts = []
        for i in range(n + 1):
            t = i / n
            off = bow * math.sin(math.pi * t) + rng.uniform(-0.8, 0.8) * SS * wobble
            pts.append((a[0] + (b[0] - a[0]) * t + nx * off, a[1] + (b[1] - a[1]) * t + ny * off))
        self.d.line(pts, fill=self.ink, width=int(width), joint="curve")

    def text(self, img, xy, s, font, rot=0):
        tw, th = font.getbbox(s)[2] + 8, font.getbbox(s)[3] + 8
        t = Image.new("L", (int(tw), int(th)), 0)
        ImageDraw.Draw(t).text((4, 4), s, fill=255, font=font)
        t = t.rotate(rot + self.rng.uniform(-4, 4), expand=True, resample=Image.BICUBIC)
        x, y = int(xy[0] - t.width / 2), int(xy[1] - t.height / 2)
        img.paste(Image.new("RGB", t.size, self.ink), (x, y), t)


def paper(rng, w, h, kind):
    if kind == "grid":
        img = Image.new("RGB", (w, h), (238, 236, 228))
        d = ImageDraw.Draw(img)
        step = int(rng.choice([20, 24, 28]) * SS)
        for x in range(0, w, step):
            d.line([(x, 0), (x, h)], fill=(170, 190, 215), width=SS)
        for y in range(0, h, step):
            d.line([(0, y), (w, y)], fill=(170, 190, 215), width=SS)
        return img
    if kind == "cream":
        return Image.new("RGB", (w, h), (243, 236, 218))
    return Image.new("RGB", (w, h), (250, 250, 248))


def degrade(img, rng, kind):
    """Returns the image and the rotation applied (degrees, counter-clockwise)."""
    if kind == "clean":
        return img, 0.0
    a = np.array(img).astype(np.float32)
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    shade = 1 - 0.3 * (((xx - w * rng.uniform(0.2, 0.8)) / w) ** 2 + ((yy - h * rng.uniform(0.2, 0.8)) / h) ** 2)
    a = a * shade[..., None] * rng.uniform(0.85, 0.97)
    a += np.random.default_rng(rng.randint(0, 1 << 30)).normal(0, 7, a.shape)
    out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    out = out.filter(ImageFilter.GaussianBlur(rng.uniform(0.6, 1.2)))
    ang = rng.uniform(-3, 3)
    return out.rotate(ang, fillcolor=(120, 115, 105), resample=Image.BICUBIC, expand=False), ang


def make_sketch(seed, name, out_dir):
    rng = random.Random(seed)
    W, H, rooms, cuts = layout(rng)
    style = rng.choice(["ruler", "loose", "loose", "very-loose"])
    loose = {"ruler": 0.0, "loose": 0.2, "very-loose": 0.35}[style]
    xs = [0, W] + [c for o, c, a, b in cuts if o == "v"]
    ys = [0, H] + [c for o, c, a, b in cuts if o == "h"]
    xmap, ymap = make_map(rng, xs, loose), make_map(rng, ys, loose)
    target = rng.choice([1400, 1800, 2400, 3000])
    dw, dh = xmap[-1][1], ymap[-1][1]
    margin = 3.0
    ppu = target / (dw + 2 * margin)
    Wpx, Hpx = int((dw + 2 * margin) * ppu), int((dh + 2 * margin) * ppu)
    P = lambda x, y: ((apply_map(xmap, x) + margin) * ppu * SS, (apply_map(ymap, y) + margin) * ppu * SS)

    kind = rng.choice(["white", "grid", "cream"])
    img = paper(rng, Wpx * SS, Hpx * SS, kind)
    ink = rng.choice([(40, 40, 45), (30, 40, 90), (60, 60, 66)])
    wall_w = rng.uniform(2.5, 5) * SS
    pen = Pen(img, rng, ink, wall_w)
    font_name = rng.choice(HANDS)
    fsize = ppu * rng.uniform(0.32, 0.45) * SS
    font = hand_font(font_name, fsize)
    small = hand_font(font_name, fsize * 0.85)

    # walls: outer box + cuts; door gaps (plain gap, sometimes an arc) on inner walls, window marks on outer
    segs = [("h", 0, 0, W, True), ("h", H, 0, W, True), ("v", 0, 0, H, True), ("v", W, 0, H, True)] + [(o, c, a, b, False) for o, c, a, b in cuts]
    for o, c, a, b, outer in segs:
        L = b - a
        gaps = []
        if not outer and L > 1.4 and rng.random() < 0.85:
            g0 = rng.uniform(a + 0.25, b - 1.05)
            gaps.append((g0, g0 + 0.85, "door"))
        if outer and L > 2.5 and rng.random() < 0.6:
            g0 = rng.uniform(a + 0.5, b - 1.7)
            gaps.append((g0, g0 + 1.2, "window"))
        cur = a
        for g0, g1, k in gaps + [(b, b, None)]:
            p0 = P(*((cur, c) if o == "h" else (c, cur)))
            p1 = P(*((g0, c) if o == "h" else (c, g0)))
            pen.stroke(p0, p1)
            if k == "window":
                q0 = P(*((g0, c) if o == "h" else (c, g0)))
                q1 = P(*((g1, c) if o == "h" else (c, g1)))
                pen.stroke(q0, q1, width=SS * 1.2, wobble=0.5)
            elif k == "door" and rng.random() < 0.5:
                q0 = P(*((g0, c) if o == "h" else (c, g0)))
                q1 = P(*((g1, c) if o == "h" else (c, g1)))
                r = math.dist(q0, q1)
                bb = [q0[0] - r, q0[1] - r, q0[0] + r, q0[1] + r]
                start = 0 if o == "h" else 90
                ImageDraw.Draw(img).arc(bb, start, start + 90, fill=ink, width=int(SS * 1.2))
            cur = g1

    dims = []
    numbers = rng.random() > 0.1
    modes = rng.sample(["room", "walls", "chain"], rng.choice([1, 1, 2])) if numbers else []
    unit = rng.choice(["m2", "m2", "m1", "cm", "cm", "mm"] if "chain" in modes else ["m2", "m2", "m1", "cm", "cm"])

    def add_dim(text, axis, a_m, b_m, at):
        a_px = (apply_map(xmap, a_m) if axis == "x" else apply_map(ymap, a_m)) + margin
        b_px = (apply_map(xmap, b_m) if axis == "x" else apply_map(ymap, b_m)) + margin
        dims.append(dict(text=text, value_m=round(written_value(text, unit), 3), true_m=round(b_m - a_m, 3), axis=axis,
                         a_px=round(a_px * ppu, 1), b_px=round(b_px * ppu, 1), at_px=[round(at[0] / SS, 1), round(at[1] / SS, 1)]))

    for r in rooms:
        x0, y0, x1, y1 = r["box"]
        cx, cy = P((x0 + x1) / 2, (y0 + y1) / 2)
        pen.text(img, (cx, cy - fsize * 0.6), r["name"], font)
        if "room" in modes:
            t1, t2 = fmt(rng, x1 - x0, unit), fmt(rng, y1 - y0, unit)
            s = f"{t1} x {t2}" if rng.random() < 0.7 else f"{t1}x{t2}"
            pen.text(img, (cx, cy + fsize * 0.7), s, small)
            add_dim(t1, "x", x0, x1, (cx, cy + fsize * 0.7))
            add_dim(t2, "y", y0, y1, (cx, cy + fsize * 0.7))
        if "walls" in modes:
            t1 = fmt(rng, x1 - x0, unit)
            at = P((x0 + x1) / 2, y0)
            at = (at[0], at[1] + fsize * 0.75)
            pen.text(img, at, t1, small)
            add_dim(t1, "x", x0, x1, at)
            t2 = fmt(rng, y1 - y0, unit)
            at = P(x0, (y0 + y1) / 2)
            at = (at[0] + fsize * 0.75, at[1])
            pen.text(img, at, t2, small, rot=90 if rng.random() < 0.6 else 0)
            add_dim(t2, "y", y0, y1, at)
    if "chain" in modes:
        for axis in ("x", "y"):
            # an outer chain marks where walls meet the outline (top edge for x, left edge for y)
            meet = [c for o, c, a, b in cuts if o == ("v" if axis == "x" else "h") and a < 0.01]
            stops = sorted(set(round(v, 3) for v in [0, W if axis == "x" else H] + meet))
            off = -1.0
            for row, ts in enumerate([stops, [stops[0], stops[-1]]] if len(stops) > 2 else [stops]):
                o = off - row * 0.8
                pt = (lambda v, o=o: P(v, 0)[0:1] + (P(0, 0)[1] + o * ppu * SS,)) if axis == "x" else (lambda v, o=o: (P(0, 0)[0] + o * ppu * SS,) + P(0, v)[1:2])
                pen.stroke(pt(ts[0]), pt(ts[-1]), width=SS * 1.3, wobble=0.6)
                arrows = rng.random() < 0.5
                for v in ts:
                    p = pt(v)
                    if axis == "x":
                        pen.stroke((p[0], p[1] - 8 * SS), (p[0], p[1] + 8 * SS), width=SS * 1.3, wobble=0.3)
                    else:
                        pen.stroke((p[0] - 8 * SS, p[1]), (p[0] + 8 * SS, p[1]), width=SS * 1.3, wobble=0.3)
                for v0, v1 in zip(ts, ts[1:]):
                    a, b = pt(v0), pt(v1)
                    if arrows:
                        for q, sgn in ((a, 1), (b, -1)):
                            if axis == "x":
                                pen.stroke(q, (q[0] + sgn * 10 * SS, q[1] - 5 * SS), width=SS * 1.2, wobble=0.2)
                                pen.stroke(q, (q[0] + sgn * 10 * SS, q[1] + 5 * SS), width=SS * 1.2, wobble=0.2)
                            else:
                                pen.stroke(q, (q[0] - 5 * SS, q[1] + sgn * 10 * SS), width=SS * 1.2, wobble=0.2)
                                pen.stroke(q, (q[0] + 5 * SS, q[1] + sgn * 10 * SS), width=SS * 1.2, wobble=0.2)
                    t = fmt(rng, v1 - v0, unit)
                    m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                    at = (m[0], m[1] - fsize * 0.6) if axis == "x" else (m[0] - fsize * 0.6, m[1])
                    pen.text(img, at, t, small, rot=0 if axis == "x" else 90)
                    add_dim(t, axis, v0, v1, at)

    img = img.resize((Wpx, Hpx), Image.LANCZOS)
    deg = rng.choice(["clean", "clean", "photo"])
    img, ang = degrade(img, rng, deg)
    img.save(os.path.join(out_dir, name + ".png"))
    k = ppu
    th = math.radians(ang)
    cx, cy = Wpx / 2, Hpx / 2

    def rot(x, y):  # where a point of the flat drawing ends up in the saved (rotated) image
        return (cx + (x - cx) * math.cos(th) + (y - cy) * math.sin(th), cy - (x - cx) * math.sin(th) + (y - cy) * math.cos(th))

    for dm in dims:
        dm["at_px"] = [round(v, 1) for v in rot(*dm["at_px"])]
    truth = dict(
        name=name, seed=seed, size=[Wpx, Hpx], kind="sketch", text_px=round(fsize * 0.85 / SS, 1),
        style=dict(scale=style, paper=kind, font=font_name, modes=modes, unit=unit, degrade=deg),
        overall_m=[W, H],
        rooms=[dict(name=r["name"], box_m=[round(v, 3) for v in r["box"]],
                    box_px=[round(v, 1) for v in rot(*(c / SS for c in P(r["box"][0], r["box"][1]))) + rot(*(c / SS for c in P(r["box"][2], r["box"][3])))]) for r in rooms],
        rotation=round(ang, 2),
        dims=dims,
        xmap=[[a, round((A + margin) * k, 1)] for a, A in xmap],
        ymap=[[a, round((A + margin) * k, 1)] for a, A in ymap],
    )
    with open(os.path.join(out_dir, name + ".truth.json"), "w") as f:
        json.dump(truth, f)
    return truth


if __name__ == "__main__":
    out = sys.argv[1]
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 20
    seed0 = int(sys.argv[3]) if len(sys.argv) > 3 else 3000
    os.makedirs(out, exist_ok=True)
    for i in range(n):
        t = make_sketch(seed0 + i, f"sk-{seed0 + i}", out)
        print(t["name"], t["size"], t["style"], len(t["dims"]), "numbers")
