# Plan reading bench

Checks how well the plan reader (`src/editor/detect.ts`) turns plan images into walls, doors and windows.

1. `python3 gen_plans.py syn 30 1000` makes 30 synthetic plans with known answers: solid, grey,
   hatched and outlined walls; doors with leaves and swings (solid or dashed, some with threshold
   lines); windows; balcony sliders; dimensions, text, furniture, stairs, grid axes, title blocks;
   some degraded like scans or phone photos. Seeds are fixed, so the set is the same every time.
   Use another seed (e.g. `held 20 2000`) as a held-out check.
2. `npm run dev` in `walkthrough/`, then `node run.mjs syn` (needs Playwright with Chromium).
3. `python3 score.py syn out` prints, per plan and overall: wall recall/precision, and for every
   door, window and passage whether it was read right, read as the other kind, left open (no wall,
   walkable) or BLOCKED by a wall. BLOCKED is the failure people notice first.

Real plans go in any folder too (`node run.mjs myplans`); they have no answers, so look at the
overlays. Don't commit plans that belong to someone else.
