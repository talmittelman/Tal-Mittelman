# Redwalk design tokens ("Report grade")

`tokens.json` is the single source of truth for colour, type, radius and spacing. It uses the
W3C Design Tokens format in three layers, the same structure Figma variables use:

- **primitive**: raw values (`stone-100`, `green-700`, `radius.md`). Never used directly in the app.
- **semantic**: roles (`canvas`, `surface`, `ink`, `muted`, `action`, `critical` …). The app's
  Tailwind classes are these names: `bg-canvas`, `text-muted`, `bg-action`, `rounded-control`.
- **component**: per-component choices (`button.primary-bg`, `chip.selected-bg`, `defect-pin.*`, `plan.*`).

After editing `tokens.json`, run `npm run tokens`. It writes `src/design/theme.css` (Tailwind `@theme`)
and `src/design/tokens.gen.ts` (for SVG plans and pins). Don't edit those two by hand.

## Into Figma

1. Install Tokens Studio for Figma (or use Figma's variables JSON import).
2. Load `design/tokens.json`. Create one collection per layer: Primitive, Semantic, Component.
   References like `{primitive.color.green-700}` become variable aliases.
3. Fonts: Source Serif 4 (titles, 600) and Atkinson Hyperlegible Next (UI, 400 / 700), both on Google Fonts.

## Rules of the look

- One main action per screen, in `action` (stamp green). Everything else is `surface` with a `line-strong` border, or `ink` for firm secondary actions like Print.
- Selected chips and toggles use `action-soft` / `on-action-soft`, never a solid fill.
- Colour otherwise belongs to defects: `critical`, `medium`, `minor`, and `verified` when closed.
- Serif only for page, section and sheet titles (`h1`, `h2`, `font-display`). All UI text is Atkinson.
- Touch targets are at least 44 px; inputs use 16 px text so phones don't zoom.
