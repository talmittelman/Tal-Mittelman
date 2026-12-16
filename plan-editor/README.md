# Plan Editor — תוכנית קומה → תלת-ממד

First version of the floor-plan editor for the 3D walkthrough service.
Upload a plan image, calibrate the scale, trace walls / doors / windows, and see the apartment extruded live in 3D.
SketchUp / Revit users can skip tracing and import a GLB.

Stack matches `cosmos-atlas/`: Vite + React 19 + three + @react-three/fiber/drei + zustand + Tailwind 4.

```bash
cd plan-editor
npm install
npm run dev      # http://localhost:5173  (add ?debug to expose the store as window.editor)
npm run build
```

## Workflow

1. **העלאת תוכנית** — PNG/JPG/WebP. The calibrate tool opens automatically.
2. **כיול (C)** — click two points with a known distance (a dimension line), type the real length in meters.
3. **קיר (W)** — click-click chains walls. Snaps to existing endpoints and to 0/45/90°; hold Shift for free angles. Esc / right-click / double-click ends the chain.
4. **דלת (D) / חלון (N)** — click on a wall.
5. **בחירה (V)** — select to edit thickness/height/width/sill; drag wall endpoints (connected walls follow) or slide openings along their wall. Delete removes.
6. 3D view updates live: orbit, or **סיור בגוף ראשון** (WASD + mouse, pointer lock).
7. **שמירה / פתיחה** = `.plan.json`. **ייצוא GLB** exports the traced model (for the walkthrough app, or back into SketchUp/Blender).
8. **ייבוא GLB** — loads a SketchUp/Revit export, sits it on the floor, centers it on the plan; pick the file's units (m/cm/mm/in/ft).

Ctrl+Z / Ctrl+Shift+Z undo/redo. Autosaves to localStorage.

## Module layout (for plugging into the walkthrough app)

All editor code lives in `src/editor/`; `App.tsx` is only a shell.

| File | What |
|---|---|
| `types.ts` | `Plan` data model + defaults. Wall endpoints are in **image pixels**, everything else in meters, so re-calibrating keeps the drawing on the plan. |
| `geometry.ts` | Pure functions: `wallPieces()` splits a wall into boxes around openings; `toWorld()` maps plan px → meters (plan y → world z). No React. |
| `store.ts` | zustand store with undo/redo + autosave. |
| `PlanCanvas.tsx` | 2D SVG editor. |
| `Scene3D.tsx` | R3F scene: extruded walls, glass, floor with the plan texture, imported GLB, walk controls. |
| `io.ts` | JSON save/load, image read, GLB export. |

The walkthrough app can consume either the `.plan.json` (rebuild with `geometry.ts`) or the exported `.glb`.

## Guesses & known v1 limits

- **Defaults are guesses** (Israeli residential): wall 2.70 m high / 0.20 m thick, door 0.90×2.10, window 1.20×1.20 at 0.90 m sill. All editable per element.
- Uncalibrated plans assume 1 px = 1 cm and the UI warns until you calibrate.
- No PDF/DWG upload yet — export the PDF page to PNG first. (Next: pdf.js for PDF, DXF parsing for CAD.)
- Wall corners are closed by extending each wall half its thickness; T-junctions and acute angles overlap slightly.
- Overlapping openings on the same wall are not merged cleanly.
- No floor polygons / rooms / ceilings, no materials per room, no collisions in walk mode.
- Large plan images can exceed the localStorage quota; the UI says so — use שמירה.
- GLB import assumes Y-up (glTF standard). Draco-compressed files load via drei's default decoder (CDN).
