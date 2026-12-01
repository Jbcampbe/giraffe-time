# Giraffe Time

The requirements docs for this app are in the `docs` directory:

- `docs/giraffe-time-design.md`: product spec (wins on *what* the game does)
- `docs/giraffe-time-build-plan.md`: decisions, architecture, milestones (wins on *how* it is built)
- `docs/playtests.md`: designer playtest notes, one entry per milestone

Change requests from the designer go into the design doc first, then into code.

## Rules of thumb (build plan §2)

- Game logic (needs, rewards, unlocks, save migrations) is **pure TypeScript with no Phaser imports**,
  so it can be unit-tested. ESLint enforces this for `src/state/**` and `src/tuning.ts`.
- Scenes only render state and dispatch actions. They never decide outcomes.
- Every giraffe is built from layered parts (body, head, eyes, mouth, outfit slots), so expressions,
  eye-closing and clothing are layer swaps, not new art.
- Every drag interaction goes through `src/entities/Draggable.ts`, which handles snap-back on a miss
  and highlights valid drop targets while dragging.
- Every tunable number lives in `src/tuning.ts`.
- Zero reading: prompts are icons or sounds. Touch targets are at least 64px (`MIN_HIT_AREA_PX`).

## Code map

- `src/main.ts`: loads the save, starts autosave, sets the app context, creates the Phaser game
  (Scale.FIT, 1920×1080).
- `src/context.ts`: `app()` returns `{ store, sfx, autosave }` for scenes.
- `src/state/schema.ts`: `GameState`, `SAVE_VERSION`, `createDefaultState()`, `migrate()`.
  To change the save shape: bump `SAVE_VERSION`, add a migration keyed by the old version,
  update defaults + `normalize()`, add a test.
- `src/state/store.ts`: `Action` union + pure `reduce()`; `createStore()` gives
  `getState / dispatch / subscribe`.
- `src/state/persistence.ts`: idb-keyval with localStorage fallback, debounced autosave.
- `src/audio/sfx.ts`: named sound map (`SOUNDS`), music/sfx buses, mute. Missing assets are no-ops;
  add files to a sound's `files` array to load it.
- `src/state/world.ts`: pure world geometry (ground band / drop validity, cart seats, edge auto-pan).
- `src/world/places.ts`: the 6 places (x, width, station, food trees) and start positions; pure data.
  `src/world/namePresets.ts`: preset names + picture ids for the name picker.
- `src/entities/Draggable.ts`: the shared drag/drop helper (`new Draggable(scene, target, opts)`,
  `registerDropZone(scene, zone)`). `Giraffe.ts` (layered rig, see `giraffeRig.ts` for how to swap in
  final art), `Cart.ts` (two seats, handle pull).
- `src/scenes/`: `Boot → Preload → World` (scrolling world, camera pan in `CameraPan.ts`, art in
  `worldArt.ts`), `NamePicker` overlay above it, and `ui/Hud` on top of everything.
- `src/testHooks.ts`: `window.__giraffe` (dev and e2e builds only) for Playwright.

## Commands

- `npm run dev` / `npm run build` / `npm run preview`
- `npm run lint`, `npm run typecheck`, `npm test` (Vitest, `tests/unit`)
- `npm run e2e` (Playwright, `tests/e2e`): builds with `--mode e2e` into `dist-e2e/` (test hooks on via
  `.env.e2e`) and serves it on port 4173. Uses the preinstalled Chromium; do not run `playwright install`.
- `node scripts/generate-icons.mjs` regenerates the placeholder PWA icons in `public/icons/`.

## Every milestone ships with

- unit tests for any new pure logic
- one Playwright smoke step
- a short playtest note in `docs/playtests.md`
