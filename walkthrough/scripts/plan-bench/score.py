"""Score the plan reader's output against the generated answers.

    python3 score.py TRUTH_DIR PRED_DIR [--quiet]

PRED_DIR holds <name>.json (the drawing the reader produced: walls and openings in image pixels).
Per plan and overall it reports:
  walls   recall / precision of wall length (solid wall only, openings excluded)
  doors   read as door / as window / left open (no wall, acceptable) / BLOCKED by a wall
  windows read as window / as door / left open / BLOCKED
  passages blocked, and openings invented inside solid wall
"""

import glob
import json
import math
import os
import sys


def seg_dist(p, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy or 1e-9
    t = max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2))
    return math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy), t


def truth_pieces(w):
    """Solid stretches and opening stretches of a truth wall, as (a, b, kind|None)."""
    a, b = w["a"], w["b"]
    L = math.dist(a, b) or 1e-9
    pos = lambda p: math.dist(a, p) / L
    cuts = sorted(((pos(o["a"]), pos(o["b"]), o["kind"]) for o in w["openings"]), key=lambda c: min(c[0], c[1]))
    out, cur = [], 0.0
    for f, t, k in cuts:
        f, t = min(f, t), max(f, t)
        out.append((cur, f, None))
        out.append((f, t, k))
        cur = t
    out.append((cur, 1.0, None))
    lerp = lambda t: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    return [(lerp(f), lerp(t), k) for f, t, k in out if t > f]


def pred_pieces(d):
    mpp = d["metersPerPx"]
    out = []
    for w in d["walls"]:
        a, b = (w["a"]["x"], w["a"]["y"]), (w["b"]["x"], w["b"]["y"])
        L = math.dist(a, b) or 1e-9
        ops = sorted(
            ((o["t"] - o["width"] / mpp / 2 / L, o["t"] + o["width"] / mpp / 2 / L, o["kind"]) for o in d["openings"] if o["wallId"] == w["id"]),
        )
        cur = 0.0
        lerp = lambda t: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        th = w["thickness"] / mpp
        for f, t, k in ops:
            if f > cur:
                out.append((lerp(cur), lerp(f), None, th))
            out.append((lerp(max(0, f)), lerp(min(1, t)), k, th))
            cur = max(cur, t)
        if cur < 1:
            out.append((lerp(cur), lerp(1.0), None, th))
    return out


def samples(a, b, step):
    L = math.dist(a, b)
    n = max(1, int(L / step))
    return [((a[0] + (b[0] - a[0]) * (i + 0.5) / n), (a[1] + (b[1] - a[1]) * (i + 0.5) / n)) for i in range(n)]


def state_at(p, pieces, tol):
    """What the prediction has at point p: None (no wall), 'wall', 'door' or 'window'."""
    best, bd = None, 1e9
    for a, b, k, th in pieces:
        d, _ = seg_dist(p, a, b)
        lim = max(tol, th / 2 + 2)
        if d <= lim and d < bd:
            bd, best = d, (k or "wall")
    return best


def score(truth, pred):
    ppm = truth["px_per_m"]
    tol = 0.18 * ppm
    step = 0.1 * ppm
    tp = truth_pieces
    tsolid, topen = [], []
    for w in truth["walls"]:
        for a, b, k in tp(w):
            (topen if k else tsolid).append((a, b, k, w["t"]))
    pp = pred_pieces(pred) if pred else []
    r = dict(wall_rec=0, wall_prec=0)
    # wall recall: truth solid covered by predicted solid
    n = c = 0
    for a, b, _, t in tsolid:
        for p in samples(a, b, step):
            n += 1
            c += state_at(p, pp, max(tol, t / 2)) == "wall"
    r["wall_rec"] = c / max(1, n)
    # wall precision: predicted solid lying on truth solid
    n = c = 0
    for a, b, k, th in pp:
        if k:
            continue
        for p in samples(a, b, step):
            n += 1
            c += any(seg_dist(p, ta, tb)[0] <= max(tol, tt / 2 + 2) for ta, tb, _, tt in tsolid)
    r["wall_prec"] = c / max(1, n) if n else 0
    # openings
    cnt = {}
    for a, b, k, t in topen:
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        st = state_at(mid, pp, max(tol, t / 2))
        k2 = {"double": "door", "slider": "door"}.get(k, k)
        res = {None: "open", "wall": "BLOCKED", "door": "door", "window": "window"}[st]
        cnt[(k2, res)] = cnt.get((k2, res), 0) + 1
    r["open"] = cnt
    # invented openings inside solid truth wall
    inv = 0
    for a, b, k, th in pp:
        if not k:
            continue
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        if any(seg_dist(mid, ta, tb)[0] <= max(tol, tt / 2 + 2) for ta, tb, _, tt in tsolid) and not any(seg_dist(mid, ta, tb)[0] <= max(tol, tt / 2 + 2) for ta, tb, _, tt in topen):
            inv += 1
    r["invented"] = inv
    # rooms: a truth room is found when a read room overlaps it by IoU >= 0.5
    def iou(a, b):
        ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
        iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
        inter = ix * iy
        ua = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
        return inter / ua if ua > 0 else 0
    pr = [(min(q["a"]["x"], q["b"]["x"]), min(q["a"]["y"], q["b"]["y"]), max(q["a"]["x"], q["b"]["x"]), max(q["a"]["y"], q["b"]["y"])) for q in (pred or {}).get("rooms", [])]
    tr = [t["box"] for t in truth.get("rooms", [])]
    r["rooms"] = (sum(any(iou(t, q) >= 0.5 for q in pr) for t in tr), len(tr), len(pr))
    return r


def main():
    tdir, pdir = sys.argv[1], sys.argv[2]
    quiet = "--quiet" in sys.argv
    tot = dict(n=0, rec=0, prec=0, inv=0, missing=0, rf=0, rt=0, rp=0)
    agg = {}
    for tf in sorted(glob.glob(os.path.join(tdir, "*.truth.json"))):
        truth = json.load(open(tf))
        pf = os.path.join(pdir, truth["name"] + ".json")
        pred = json.load(open(pf)) if os.path.exists(pf) else None
        if pred is None:
            tot["missing"] += 1
        r = score(truth, pred)
        tot["n"] += 1
        tot["rec"] += r["wall_rec"]
        tot["prec"] += r["wall_prec"]
        tot["inv"] += r["invented"]
        tot["rf"] += r["rooms"][0]
        tot["rt"] += r["rooms"][1]
        tot["rp"] += r["rooms"][2]
        for k, v in r["open"].items():
            agg[k] = agg.get(k, 0) + v
        if not quiet:
            o = r["open"]
            f = lambda kind: " ".join(f"{res}:{o.get((kind, res), 0)}" for res in ("door", "window", "open", "BLOCKED") if o.get((kind, res)))
            s = truth["style"]
            print(f"{truth['name']:10s} walls rec {r['wall_rec']:.2f} prec {r['wall_prec']:.2f} | doors {f('door'):32s} | windows {f('window'):34s} | passage {f('passage'):10s} | invented {r['invented']} | rooms {r['rooms'][0]}/{r['rooms'][1]} ({r['rooms'][2]} read)  [{s['outer']}/{s['inner']} {s['degrade']}{' dashed' if s['door']['dashed'] else ''}]")
    n = max(1, tot["n"])
    print(f"\nOVERALL {tot['n']} plans ({tot['missing']} failed): wall recall {tot['rec'] / n:.3f}, precision {tot['prec'] / n:.3f}, invented openings {tot['inv']}, rooms found {tot['rf']}/{tot['rt']} ({tot['rp']} read)")
    for kind in ("door", "window", "passage"):
        total = sum(v for (k, _), v in agg.items() if k == kind)
        if not total:
            continue
        parts = ", ".join(f"{res} {agg.get((kind, res), 0)} ({100 * agg.get((kind, res), 0) / total:.0f}%)" for res in ("door", "window", "open", "BLOCKED"))
        print(f"  {kind:8s} n={total}: {parts}")


if __name__ == "__main__":
    main()
