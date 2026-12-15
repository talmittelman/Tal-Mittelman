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

## True sizes (written dimensions)

Checks how well the app gets REAL sizes from the numbers written on a plan (`src/editor/measure.ts`).

1. `python3 gen_sketches.py sk 24 3000` makes 24 hand sketches drawn out of proportion on purpose
   (each stretch between walls up to ±35% off), with sizes written as room sizes ("3.40 x 2.80"),
   numbers along walls, or dimension chains; m / cm / mm; white, grid or cream paper; some phone
   photos; a few with no numbers. Needs handwriting fonts (OFL, Google Fonts: Caveat, Patrick Hand,
   Kalam, Gochi Hand, Architects Daughter) as .ttf in `$HAND_FONTS` (default /tmp/hfonts).
   `gen_plans.py` plans work too (printed dimension chains).
2. `npm run dev`, then `OUTDIR=out-sk node run_measure.mjs sk` (Playwright). Readers compared:
   `guess` (scale guessed, the old behaviour), `ocr` (browser text reader), `exact` (the numbers as
   written at their exact spots: a perfect reader), `ai-sim` (same, spots up to 2% off, the way a
   vision model places them; a stand-in for the Claude reader, not a real Claude run).
3. `python3 score_measure.py sk out-sk` prints each room's width/depth error per reader, overall,
   and for only the plans where the reader set the sizes (the rest fall back to "set one length").
