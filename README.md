<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Vijnana Lab

Vijnana Lab puts PU practicals in the browser. Students set up the apparatus, read the scales themselves and record their own results. The app checks each reading and explains the exact mistake; it never hands over the answer.

View the app in AI Studio: https://ai.studio/apps/drive/1k0PkgBlntYWE3V-XpDdBsE8VDR_Psxuo

## Run locally

**Prerequisites:** Node.js 22.6 or newer (the tests use Node's built-in TypeScript support).

1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

Then open http://localhost:5173/.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves the production build (add `-- --host` to open it from a phone on the same network) |
| `npm test` | Runs the physics, marking and landing-page tests (`*.test.ts` under `labs/` and `pages/`) |
| `npx tsc --noEmit` | Type-check |

### Environment variables

| Variable | Used for |
|---|---|
| `GEMINI_API_KEY` | The AI tutor (read at build time by `vite.config.ts`) |
| `VITE_API_URL` | Backend API base URL; defaults to `http://localhost:8000/api/v1` |

## What is in the app

### Ohm's law lab (Physics, p4)

- Drag parts onto the bench and wire them post to post. The circuit is solved from its connections (nodal analysis), not compared with one correct layout.
- Wrong set-ups give the real result: an ammeter across the battery blows the 1 A fuse, a voltmeter in series gives almost no current, a reversed meter deflects backwards, an open key gives zero.
- Analogue meters with least count, zero error, parallax mirror and a zero screw. The student types each reading; the checker names the mistake (zero error, parallax, mA instead of A, wrong least count, one division off).
- Six readings, a V–I graph and R from the slope, with % error and likely error sources. A filament bulb gives a curved graph (non-ohmic).
- Guided mode and a practical exam marked for setup, readings, calculation and result. Readings are saved on refresh; undo, reset, CSV export; mouse, touch and keyboard.

The other physics labs (p1 vernier, p2 pendulum, p3 screw gauge, p5 concave mirror) still use the older simulation and are next to be rebuilt the same way.

### Landing page

- A live titration in the hero.
- A pink drop that follows the scroll from the burette down the page. It closes the key in the circuit section and lands on the vernier, where the jaw slides shut. Scrolling back reverses it.
- A circuit section solved with the Ohm's law lab's own solver (10 Ω at 2.0 V reads 0.20 A), and a vernier section where the visitor reads a 1.92 cm ball through a magnifier.
- With `prefers-reduced-motion` there is no drop or load animation and every section shows its final state.

## Project layout

```
labs/
  engine/      shared drag-and-place bench, undo history
  shared/      reading checker, observation table, chart, sounds
  ohm/         Ohm's law: circuit solver, marking, apparatus drawings, lab page (+ tests)
  titration/   titration model and apparatus
  ph/          pH lab
pages/
  home/        landing page sections, drop path maths (+ tests)
components/    UI components
backend/       FastAPI backend (docker-compose.yml, render.yaml)
```

All physics lives in pure functions (`labs/ohm/circuit.ts`, `labs/ohm/marking.ts`, `labs/shared/reading.ts`, `pages/home/dropTrack.ts`), separate from the drawing, and is covered by `npm test`.

## Backend

The FastAPI backend in `backend/` runs with PostgreSQL:

```
docker compose up
```

The API is then on http://localhost:8000.
