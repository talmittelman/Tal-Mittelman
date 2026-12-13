# Walkthrough — סיור בגוף ראשון בדירה

First version of the walkthrough service: walk through an apartment at eye height, before it is built.
Same stack as `cosmos-atlas/`: Vite + React 19 + three + @react-three/fiber + drei + zustand + Tailwind.

```bash
cd walkthrough
npm install
npm run dev      # http://localhost:5173  (add ?debug to get window.tour in the console)
npm run build
```

## Controls
- **Desktop:** click the view to capture the mouse, mouse to look, `WASD` / arrows to walk, `Shift` faster, `Esc` to release.
  If pointer lock is blocked (e.g. inside an iframe) drag with the mouse to look.
- **Phone / tablet:** joystick bottom-left to walk, drag anywhere else to look.
- **Mini-map:** shows where you are and which way you face; click/tap a room to jump there.

## How it is built
Everything comes from one data object, a `Plan` (`src/data/plan.ts`): walls as segments with openings
(door, window, slider, passage), rooms as rectangles with a floor finish, and furniture as footprints.
`src/lib/build.ts` turns the plan into 3D pieces, collision rectangles and the mini-map.
That is deliberate: the next step, tracing walls over an uploaded drawing, only has to output a `Plan`.

| File | What it does |
|---|---|
| `src/data/demoApartment.ts` | The demo apartment (made up, ~108 m² + balcony) |
| `src/lib/build.ts` | Plan → wall pieces (sills, lintels, frames, glass) + blockers |
| `src/lib/collide.ts` | Circle-vs-rectangle collision with wall sliding |
| `src/controls/Walker.tsx` | First-person movement and look (keyboard, mouse, touch) |
| `src/scene/*` | Walls, floors with procedural textures, ceilings and lights, furniture, surroundings |
| `src/ui/*` | Start screen, HUD, joystick, mini-map |

## Known gaps (v1)
- No shadows or baked lighting yet (kept fast for phones). Furniture is block placeholders, not GLB models.
- Rooms are rectangles; walls can be at any angle but floors/ceilings can't follow them yet.
- No plan upload, no editing, no sharing link, no build-stage views yet.
