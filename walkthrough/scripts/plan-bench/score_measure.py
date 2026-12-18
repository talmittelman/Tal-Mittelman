"""Score true sizes: how far each room's width and depth come out from the real ones.

    python3 score_measure.py TRUTH_DIR OUT_DIR

Room sizes are taken through each reader's px->meters map at the room's true corners in the image,
so this measures the SIZES only, apart from how well walls were found. Works for the sketch set
(gen_sketches.py: box_m + box_px) and the drawn set (gen_plans.py: box in px, px_per_m).
Prints per plan and per reader: median and worst room-size error, and share of rooms within 5%.
"""
import glob
import json
import math
import os
import sys


def map_at(M, v):
    px, m, r = M["px"], M["m"], M["r"]
    if not px:
        return v * r
    if v <= px[0]:
        return m[0] + (v - px[0]) * r
    for i in range(len(px) - 1):
        if v <= px[i + 1]:
            return m[i] + (v - px[i]) * (m[i + 1] - m[i]) / ((px[i + 1] - px[i]) or 1)
    return m[-1] + (v - px[-1]) * r


def rooms_of(t):
    out = []
    if "dims" in t:  # sketch set
        for r in t["rooms"]:
            x0, y0, x1, y1 = r["box_m"]
            out.append((r["box_px"], (x1 - x0, y1 - y0)))
    else:  # drawn set
        k = t["px_per_m"]
        for r in t["rooms"]:
            b = r["box"]
            out.append((b, ((b[2] - b[0]) / k, (b[3] - b[1]) / k)))
    return out


def main():
    tdir, odir = sys.argv[1], sys.argv[2]
    agg, aggset, plans = {}, {}, {}
    rows = []
    for mp in sorted(glob.glob(os.path.join(odir, "*.measure.json"))):
        name = os.path.basename(mp).replace(".measure.json", "")
        tp = os.path.join(tdir, name + ".truth.json")
        if not os.path.exists(tp):
            continue
        t, m = json.load(open(tp)), json.load(open(mp))
        a = m.get("angle", 0)
        cx, cy = m["size"][0] / 2, m["size"][1] / 2
        c, s = math.cos(-a), math.sin(-a)
        rot = lambda x, y: (cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c)
        line = [name, t.get("style", {}).get("scale", "drawn"), "/".join(t.get("style", {}).get("modes", [])) or ("-" if "dims" in t else "chain")]
        for rd, v in m["readers"].items():
            errs = []
            for box, (tw, th) in rooms_of(t):
                (x0, y0), (x1, y1) = rot(box[0], box[1]), rot(box[2], box[3])
                pw = abs(map_at(v["map"]["x"], x1) - map_at(v["map"]["x"], x0))
                ph = abs(map_at(v["map"]["y"], y1) - map_at(v["map"]["y"], y0))
                errs += [abs(pw - tw) / tw, abs(ph - th) / th]
            errs.sort()
            agg.setdefault(rd, []).extend(errs)
            if v.get("used", 0) or rd == "guess":
                aggset.setdefault(rd, []).extend(errs)
            plans.setdefault(rd, [0, 0])
            plans[rd][0] += 1
            plans[rd][1] += 1 if v.get("used", 0) else 0
            line.append(f"{rd}:{100 * errs[len(errs) // 2]:.0f}%/{100 * errs[-1]:.0f}% ({v.get('used', 0)})")
        rows.append(line)
    if "--quiet" not in sys.argv:
        for r in rows:
            print("  ".join(r))
    print()
    print(f"{'reader':8} {'sizes':>6} {'median err':>11} {'within 5%':>10} {'within 10%':>11} {'off >25%':>9}")
    for rd, e in agg.items():
        e.sort()
        n = len(e)
        print(f"{rd:8} {n:6d} {100 * e[n // 2]:10.1f}% {100 * sum(x <= 0.05 for x in e) / n:9.0f}% {100 * sum(x <= 0.10 for x in e) / n:10.0f}% {100 * sum(x > 0.25 for x in e) / n:8.0f}%")
    print()
    print("Only plans where the reader set the sizes itself (the rest ask the user for one length):")
    print(f"{'reader':8} {'plans':>9} {'median err':>11} {'within 5%':>10} {'within 10%':>11} {'off >25%':>9}")
    for rd, e in aggset.items():
        e.sort()
        n = len(e) or 1
        p = plans[rd]
        print(f"{rd:8} {p[1]:4d}/{p[0]:<4d} {100 * e[n // 2] if e else 0:10.1f}% {100 * sum(x <= 0.05 for x in e) / n:9.0f}% {100 * sum(x <= 0.10 for x in e) / n:10.0f}% {100 * sum(x > 0.25 for x in e) / n:8.0f}%")


if __name__ == "__main__":
    main()
