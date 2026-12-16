# Redwalk — פיקוח בנייה וסיור תלת-ממד לבעלי מקצוע ולקוחות

A web app for building inspectors first (then contractors, architects and designers).
On site, the inspector taps the plan on a phone to log a defect with photos, category and severity, and gets a branded visit report.
The same plan becomes a 3D walkthrough the inspector's client can actually understand.
They upload a plan (PDF, scan, or a phone photo of a hand sketch), the app reads walls, doors and rooms from it (`src/editor/detect.ts`), and they send the client a time-limited link.
The client walks through the property in 3D at eye height, across the build stages, picks finishes, and pins comments to the exact spot, all before anything is built.

Same stack as `cosmos-atlas/`: Vite + React 19 + three + @react-three/fiber + drei + zustand + Tailwind. English, left to right. Design tokens in `design/` (see design/README.md).

```bash
cd walkthrough
npm install
npm run dev      # http://localhost:5173  (add ?debug to get window.tour in the console)
npm run build
```

## Inspector flow (v2)
1. **Visits tab** (`#/p/:id/visits`, the default): start a visit with a date and a build stage.
2. **Visit screen** (`#/p/:id/v/:visitId`, phone first): the plan fills the screen; pinch or wheel to zoom, drag to pan.
   Tap where the defect is. The sheet opens with the camera button, then category (12 trades), severity (3 taps), and one-tap phrases. Typing is optional.
   Open defects from earlier visits show on the same plan; tap one to change its status: open → handed to contractor → contractor says fixed → verified and closed.
3. **Standard reference**: each category fills in a standard / spec line (`src/project/inspection.ts`). Inspectors edit the library in Settings. The starting texts name the standard only and must be checked against the current standards.
4. **Visit report** (`#/p/:id/v/:visitId/report`): logo, name, licence, contact and signature from Settings; summary counts, plan with numbered markers, each new defect with photos and the standard, a follow-up table for earlier defects. Print → Save as PDF.
5. **3D**: open defects stand on the floor as numbered posts in the tour ("בתלת-ממד" from a defect jumps there). A client link can include them, without photos.
6. **Offline**: after the first load, a service worker (`public/sw.js`) serves the app with no signal. Data is already local (IndexedDB). Photos are downscaled to ~150 KB on the phone.

## Original flow
1. **Projects** (`#/`): the professional's project list. A demo project is created on first visit.
2. **New project** (`#/new`): name, client, address, and a plan file: PDF (first page) or JPG/PNG. You can also skip the file and draw from scratch.
3. **Plan tab**: trace over the plan.
   - `C` calibrate: click two points of a known length and type the real distance.
   - `W` walls, `D` doors, `N` windows, `R` rooms (drag a rectangle), `V` select/edit, `Ctrl+Z`/`Ctrl+Y` undo/redo.
4. **3D tour tab**: walk the model. Stages: structure → plaster → finish → furniture. "+ Add comment" pins a note to any surface.
5. **Finishes tab**: base floor per room and wall colour, from the catalog.
6. **Share tab**: create a client link with an expiry (3–30 days), the stages the client may see, and whether they may pick finish upgrades.
7. **Client page** (`#/c/…`): no login. The client walks, comments, picks upgrades with live prices, and taps "Send". This produces a return link, sent by WhatsApp or copied.
8. **Import** (`#/r/…`): the professional opens the return link, and its comments and selections are merged into the project.
9. **Comments tab**: inbox with status (open / in progress / done), "Show in model", and the client's upgrade costs.
10. **Report** (`#/p/:id/report`): printable comments table plus upgrade costs. Use the browser's Print → Save as PDF.
11. **Settings** (`#/settings`): your name, company and phone (shown to the client), and the finishes catalog with prices.

## Plan drawing and the AI assistant

Three ways to a plan, offered on the new-project page, on the empty plan tab, and (AI) on the dashboard:
trace over a PDF/image, describe it to the assistant, or draw from scratch. A template (3/4/5 rooms)
is one click. Projects without walls open on the plan tab.

The assistant changes the plan through a small set of operations (`src/assistant/ops.ts`):
create_plan, add_room, resize_room, remove_room, rename_room, set_height. Generated plans keep their
room program (`drawing.program`), so "make the living room bigger" re-lays-out the apartment
(`src/plan/generate.ts`). Traced plans only allow rename, remove and ceiling height.

- **Without a server** the built-in reader (`src/assistant/local.ts`, English; Hebrew via `local.he.ts`) handles short commands.
- **With Claude**: deploy `supabase/functions/plan-assistant` and paste its URL and anon key in
  Settings. The Claude API key lives only in the function's secrets.

```sh
supabase login
supabase link --project-ref <project-ref>
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
supabase secrets set ALLOWED_ORIGIN=https://talmittelman.github.io
supabase functions deploy plan-assistant
```

The function uses `claude-opus-5-5` with effort `low`, strict tools, and server-side refusal
fallbacks (`fallbacks: "default"`). The anon key is public by design, so anyone who finds it can
call the function: set a monthly spend limit in the Claude Console until the app has logins.

## Controls in the tour
- **Desktop:** click the floor to walk there, drag to look around. `WASD` / arrows also work. No mouse capture.
- **Phone / tablet:** tap the floor to walk, drag to look, or use the joystick.
- **Mini-map:** shows where you are. Click or tap a room to jump there.

## Storage and sharing (v1 limits)
- Projects live in the browser (IndexedDB, `src/project/repo.ts`). They do not sync between devices.
  `Repo` is an interface, so a Supabase adapter can replace `LocalRepo` without touching the screens.
- There is no server yet. The client link carries the model itself, compressed, in the URL fragment. The return link carries the comments back the same way.
  So:
  - Expiry is checked in the client's browser, not enforced by a server.
  - "Revoke" only blocks importing that link's comments. It can't stop someone who has the link from opening it.
  - Links grow with the size of the model, which is fine for an apartment.
  The Share tab says this to the user. A backend fixes all three: the link becomes just an id.

## Code map
| Path | What it does |
|---|---|
| `src/App.tsx`, `src/router.ts` | Hash routing |
| `src/pages/*` | Screens: dashboard, new project, project tabs, client tour, import, report, settings, public demo |
| `src/editor/*` | Plan editor: PDF/image reading, calibration, walls, openings, rooms, undo |
| `src/project/*` | Project types, finishes catalog, drawing → 3D plan conversion, pricing, share links, storage |
| `src/inspect/*` | Visit screen, 2D plan with markers (`PlanView`), defect sheet, branded visit report |
| `src/project/inspection.ts` | Defect categories, standard references, severities, statuses, photo downscaling |
| `src/tour/TourView.tsx` | The 3D tour used by both the professional and the client (stages, comments) |
| `src/data/plan.ts` | The 3D `Plan` format (walls with openings, rooms, furniture), in meters |
| `src/lib/build.ts`, `collide.ts` | Plan → 3D pieces and collision |
| `src/controls/Walker.tsx` | Click-to-walk, drag-to-look, keyboard and joystick movement |
| `src/scene/*` | Walls, floors, ceilings, lights, furniture, surroundings, comment pins, walk marker |

## Not yet
- Accounts, a backend (Supabase), and real revocable links.
- Generating a plan from requirements (rooms and sizes), the "from scratch" path in the spec.
- A language switch (UI text is English in the components; the Hebrew version is in git history before the English switch).
- Non-rectangular rooms, multiple floors, real furniture models.
