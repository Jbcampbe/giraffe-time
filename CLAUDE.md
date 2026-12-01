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
- Zero reading: prompts are icons or sounds (the grown-up corner is the only screen with words).
  Touch targets are at least 64px (`MIN_HIT_AREA_PX`).
- Reduce motion (M10): looping tweens are tamed centrally (`src/motion.ts`); a new big one-off move
  (a flight across the screen, a big bounce) asks `reducedMotion()` / `motion(full, calm)`.

## Code map

- `src/main.ts`: loads the save, starts autosave, sets the app context, creates the Phaser game
  (Scale.FIT, 1920×1080), and fades out the HTML splash in `index.html` once World is up (M10).
  Phaser builds into its own chunk (`vite.config.ts`). Hosting, install and CI: `docs/release.md`.
- `src/context.ts`: `app()` returns `{ store, sfx, autosave, backend, saveEnv }` for scenes (`backend` /
  `saveEnv` are the grown-up corner's reset/restore storage and load env, M10).
- `src/state/schema.ts`: `GameState`, `SAVE_VERSION` (8), `createDefaultState()`, `migrate()`.
  To change the save shape: bump `SAVE_VERSION`, add a migration keyed by the old version,
  update defaults + `normalize()`, add a test.
- `src/state/store.ts`: `Action` union + pure `reduce()`; `createStore()` gives
  `getState / dispatch / subscribe`.
- `src/state/needs.ts`: pure need logic (tick, resolve, mood). **`ALLOWED_NEEDS`** is the one list of
  needs that may appear: each activity milestone appends its need (M3 `'dirty'`, M4 `'sleepy'`,
  M5 `'bored'`); `'hurt'` never ticks (boo-boos, M6). `ACTIVITY_RESOLVES` maps activity → need.
- `src/state/foods.ts`: `FoodId`, `FOOD_IDS`, `STARTING_FOODS`; the basket shows `inventory.foods`
  (earned foods, M8: banana, watermelon, acacia).
- `src/state/clothes.ts`: clothes catalog (`CLOTHES`: slot, size `'mommy'|'baby'`, art key), `STARTING_CLOTHES`,
  `STARTING_OUTFITS` (both start wearing a hat + bow). State: `giraffes[id].outfit` (slot → item) and
  `inventory.clothes`. Art in `src/entities/clothesArt.ts`; `World` applies outfits to the rig.
  Five slots: `dress` (a dress *or* a shirt: they share it), `hat`, `shoes`, `necklace`, `bow`; every
  slot has mommy + baby items (M7). `CLOTHES_UNLOCK_ORDER` lists the not-yet-owned items as matching
  pairs in the order M8 rewards unlock them (build plan §1).
- `src/state/bath.ts`: pure bath rules: `isAtBath` (standing in the pond, not in the cart), `bathStep`
  (undress → scrub → rinse → redress), pile reducers (`giraffes[id].bath = { pile, rinsed }`, saved so a
  reload mid-bath keeps the clothes) and the scrub/rinse coverage grid (`BATH_*` in tuning.ts).
- `src/systems/NeedsDriver.ts`: dispatches `needs/tick` about once a second (`NEED_TICK_MS`).
- `src/state/settings.ts` (M10): `Settings` (re-exported by schema.ts): `muted`, `musicVolume`,
  `sfxVolume`, `reduceMotion`, `needPace` (`'normal'|'slower'`), `booBoos`, `presents` (`'normal'|'more'`);
  `createDefaultSettings(prefersReducedMotion)`, `normalizeSettings`. The pure rules read the toggles
  from state: `reduce` stretches newly scheduled need timers (`stretchNeedTimer`, `NEED_SLOWER_SCALE`;
  `normalizeNeedsState` caps saved timers at `maxNeedWaitMs`), ignores `doctor/mishap` with boo-boos
  off (a forced boo-boo still works), and rolls presents with `presentRule(settings.presents)`
  (`PRESENT_MORE_*`). Actions `settings/setReduceMotion|setNeedPace|setBooBoos|setPresents`.
  `SaveEnv.prefersReducedMotion` seeds `reduceMotion` only for a fresh save or a v7 save migrating.
- `src/state/persistence.ts`: idb-keyval with localStorage fallback, debounced autosave. Saves are
  stamped `savedAt` and a load reads both stores and takes the newer copy. `loadSave` (used by
  `main.ts`, with one shared backend) never lets autosave destroy a save it couldn't load: a failed
  IndexedDB read keeps that session's writes on localStorage; storage that stays unreadable after
  retries gives `canSave: false` (`disabledAutosave`); an unrecognized save (corrupt / newer version) is
  copied to `BACKUP_KEY` first. M10 (grown-up corner): `readBackup` (`none | loadable | newer |
  damaged | unreadable`), `resetSave` / `replaceSave` (stop autosave first, then write; the scene then
  reloads the page), `restoreBackup` (the current game trades places with the backup, or a cleared
  marker replaces it when the current game has no names yet).
- `src/audio/sfx.ts`: music/sfx buses, mute, `play` / `playMusic` (music that isn't rendered yet
  starts once it is). Missing sounds are no-ops. The sound map (`SOUNDS`, `SoundName`, `soundKey`)
  lives in `src/audio/sounds.ts` (re-exported by sfx.ts); add files to a sound's `files` array to
  load a recording, which wins over the synth (`assets/audio/CREDITS.md`).
- `src/audio/synth/` (M9): pure DSP, no Phaser / WebAudio (ESLint-enforced): `dsp.ts` (`Mix`: tones,
  filtered noise, formant `voice`; seamless `wrapped` loops), `recipes.ts` (`RECIPES:
  Record<SoundName, Recipe>`, per-sound `peak` = volume balance), `music.ts` (original day / night /
  merry-go-round tunes), `index.ts` (`renderSound`, stepped `startRender`, 22050 Hz, seeded per name).
  `src/audio/synthBank.ts` registers AudioBuffers in Phaser's audio cache from Preload (effects within
  a 40 ms budget, first-heard first; the rest and the loops in `synthWorker.ts`, a Web Worker, or
  main-thread slices without one); WebAudio only. Test hook `soundStatus`.
- `src/state/world.ts`: pure world geometry (ground band / drop validity, cart seats, edge auto-pan).
- `src/world/places.ts`: the 6 places (x, width, station, food trees) and start positions; pure data.
  `src/world/namePresets.ts`: preset names + picture ids for the name picker.
- `src/entities/needIcons.ts`: `NEED_ICON` (need → bubble icon texture key `icon.need.<kind>`) + their art.
- `src/scenes/activities/Bath.ts`: the pond bath (towel pile, brush, watering can, bubbles); art in
  `src/entities/bathArt.ts` (also the mud layer `Giraffe.setMuddy` shows while 'dirty').
- `src/scenes/activities/Feeding.ts`: the food basket (savanna, `PLACES[].basket`) and leaf clusters on
  every food tree; mouth drop zones `mouth:<id>`. `foodArt.ts` holds food/basket art and crunch sounds.
- `src/state/playground.ts`: pure playground rules (M5): station layout and drop zones (`PLAYGROUND`,
  `stationAt`, `stationSpot`), who fits which swing (`swingFor`, `canJoin`), when play meets "bored"
  (`addPlay`, `PLAY_RESOLVE_*` in tuning.ts; resolved with `needs/activityDone 'play'`), swing motion,
  ball roll/fetch, and `rollHatTilt` (seeded). Nothing is saved: plays are transient, positions use
  `giraffe/place`.
- `src/scenes/activities/Playground.ts`: slide, swings, trampoline, merry-go-round, ball and the
  hat-tilt gag; giraffe drops on `play:<station>` zones are handed over by World's giraffe Draggable
  (and taps: push the swing / more bounces). Drag kinds `'swing-push'`, `'ball'`. Art in
  `src/entities/playgroundArt.ts`. Test hooks (M5): `playgroundStatus`, `playStationPoint`,
  `swingStatus`, `swingSeatPoint`, `ballStatus`, `ballPoint`, `forceHatTilt`.
- `src/entities/Draggable.ts`: the shared drag/drop helper (`new Draggable(scene, target, opts)`,
  `registerDropZone(scene, zone)`). `Giraffe.ts` (layered rig, see `giraffeRig.ts` for how to swap in
  final art), `Cart.ts` (two seats, handle pull; its parts are baked textures, `CART_TEXTURE`).
- Art (M9): all art is procedural and baked once into textures; the game only draws Images (no live
  Graphics except drag glows, which show only while dragging). `src/entities/canvasArt.ts`:
  `bakeCanvas(scene, box, draw)` (canvas 2D → texture; a loaded texture with the same key wins) and
  path helpers (`outlined` = one outline around overlapping shapes, `clipped`, `softDot`, ...);
  `bake()` in `giraffeArt.ts` still bakes Phaser Graphics for older props. `artGeometry.ts` (pure,
  unit-tested): organic spot outlines (`blobPoints`), smooth curves, `layoutSpots`. `giraffeArt.ts`
  draws the giraffes (`GIRAFFE_PALETTES`, `torsoPath`, `neckExitPoint`): the body texture includes
  the neck's root and the neck texture is cut where it enters the torso, so dress/shirt layers show
  below it. The mouth layer's box also covers the eyebrows ('sad' draws worried brows).
  `worldArt.ts`: sky = a 4 px gradient strip stretched, hills and ground = repeated tiles, one texture
  per place (each ≤ 2048 px). The merry-go-round is `MerryView` (playgroundArt.ts): a round baked
  disk rotating inside a squashed container.
- `src/motion.ts` (M10): reduce motion. `reducedMotion()`, `motion(full, calm)` for one-off moves;
  `installReducedMotion(game)` (main.ts) wraps `TweenManager.add` so `repeat: -1` loops that move
  start paused (a loop that also fades keeps only its fade), and pauses / resumes running ones when
  the setting flips. Scenes only special-case big one-offs (confetti, trampoline height, hop, lid).
- `src/scenes/ui/GrownUps.ts` (M10): the grown-up corner overlay (the only screen with text): volume
  sliders, reduce motion, the three tuning toggles, the set-aside save (bring back, confirm + hold),
  reset everything (confirm + hold), version line (`import.meta.env.VITE_APP_VERSION`, from
  package.json via vite.config.ts). Opened by holding the HUD's small gear for `GROWNUPS_HOLD_MS`
  (Hud.ts, a filling ring); pauses World while open. Test hooks: `grownUpsButtonPoint`,
  `isGrownUpsOpen`, `grownUpsControlPoint`, `grownUpsStatus`, `reducedMotion`, `movingLoopsPlaying`,
  and the accessibility audit `smallHitAreas` / `interactiveCount` (every enabled interactive object's
  touch target in game px, checked in `tests/e2e/grownUps.spec.ts`).
- `src/scenes/`: `Boot → Preload → World` (scrolling world, camera pan in `CameraPan.ts`, art in
  `worldArt.ts`), `NamePicker` overlay above it, `ui/Hud` above both, and `ui/GrownUps` on top of everything.
- `src/testHooks.ts`: `window.__giraffe` (dev and e2e builds only) for Playwright. Includes
  `forceNeed(id, kind)` and `tickNeeds()` to drive needs from the console or a test, and (M3)
  `placeGiraffe`, `centerCameraOn`, `bathStatus`, `bathStrokePath`, pile/tool/worn-item points.
- `src/state/bedtime.ts` (M4): pure bedtime rules: `isInBarn` (standing in the barn, or riding in the
  cart parked there), `startNight`/`endNight`/`tickNight`/`switchLightsOn`, `isViewAtBarn` (switch
  visibility). Saved as `state.night = { startedAt, sleepers } | null` (SAVE_VERSION 5). Actions
  `bedtime/lightsOff` / `bedtime/lightsOn` (creators in `bedtimeActions.ts`); dawn comes from
  `needs/tick` after `NIGHT_LENGTH_MS` (also for a night that ended while the app was closed), and no
  needs appear while it is dark. Only sleepers (in the barn when the lights went off) get 'sleepy' met.
- `src/state/rewards.ts` (M8): pure rewards rules: `recordMetNeeds` (present roll: none for met needs
  1–5, `PRESENT_CHANCE` on 6–9, certain on the 10th, count resets after a present, frozen while one is
  pending), `UNLOCK_ORDER` (banana, dresses, watermelon, shirts, acacia, flower hats, shoes, necklaces,
  bead hats; then confetti), `presentContents`/`openPresent` (contents = first unowned unlock, decided
  at opening: progress *is* the inventory), `deliveryBlock`. `reduce` counts the needs each
  `needs/activityDone`, `needs/tick`, `bedtime/lightsOn`, `doctor/bandage` met (`metNeedsBetween`) and
  rolls from the action's seed. Saved as `state.rewards = { metNeeds, pending }` (SAVE_VERSION 7).
  Actions `rewards/open`, `rewards/force`, `rewards/holdOff`.
- `src/scenes/activities/Rewards.ts` (M8): delivery (walk to the front of the view, "Thank you!" bubble,
  box), tap to open, confetti, item flies to the basket / racks (or off-screen toward them). Art in
  `src/entities/rewardsArt.ts`. Test hooks: `rewardsStatus`, `forcePresent`, `presentPoint`,
  `metNeedsUntilPresent`, `meetNeeds`, `holdOffPresents` (other e2e specs that meet many needs call it).
- `src/scenes/activities/Bedtime.ts` (M4): the barn's light switch (bottom-left, only at the barn),
  the night overlay (camera space, swallows taps; HUD stays usable), stars + moon, eyes, lullaby
  (`music.night`). Art in `src/entities/bedtimeArt.ts`. Test hooks: `bedtimeStatus`,
  `bedtimeSwitchPoint`, `fastForwardNight`.
- `src/state/doctor.ts` (M6): pure boo-boo + treatment rules. `rollBooBoo` (chance per tree-bark meal, i.e.
  a leaf cluster eaten off a food tree, and per slide trip; global cooldown `lastBooBooAt`; never at night,
  never while hurt or bandaged), `isAtDoctor` (standing at the doctor house, not in the cart), steps
  wash → ointment → bandage, `kissWanted` (hurt baby + mommy at the house), `rubStroke`/`isWashed`,
  `expireBandages` (from `needs/tick`). Saved as `giraffes[id].doctor = { booboo, bandage }` and
  `state.lastBooBooAt` (SAVE_VERSION 6); `reconcileHurt` keeps the mark and the 'hurt' need together.
  Actions `doctor/mishap|force|holdOff|washed|ointment|bandage` (creators in `doctorActions.ts`; Feeding and the
  playground slide dispatch `booBooChance`). `needs/force 'hurt'` also gives a mark.
- `src/scenes/activities/Doctor.ts` (M6): bucket + soft brush (rub the mark), ointment bottle and bandage
  (drag onto drop zones `booboo:<id>`, drag kind `'doctor-tool'`), mommy's kiss, steam/suds/sparkles. Art in
  `src/entities/doctorArt.ts` (mark/dab/bandage spots on the rig: `booBooSpotPoint`); `Giraffe.setBooBoo`,
  `setBandage`, `getBooBooWorldPoint`, `lean`. Test hooks: `forceBooBoo`, `doctorStatus`,
  `doctorToolPoint`, `booBooPoint`, `fastForwardBandage`, `holdOffBooBoos` (starts the cooldown so a
  test's slide trips / tree meals never roll a surprise boo-boo).
- `src/state/dressUp.ts` (M7): pure dress-up rules: `isAtShed` (within `DRESSUP_REACH_PX` of the
  shed, or riding in the cart parked there), `rackItems` (owned, of that size, not worn and not on a
  bath pile: racks are derived, not saved), `wearRefusal` / `wearFromRack` (replaces the slot; the old
  item goes back to its rack), `takeOffToRack`, `unlockClothes`, rack geometry (`rackCellPoint`,
  `rackGridBounds`). Actions `dressUp/wear`, `dressUp/takeOff`, `clothes/unlock` (M8 can reuse it).
  No save change. Dress-up meets no need.
- `src/scenes/activities/DressUp.ts` (M7): the two racks left of the shed (`PLACES[].dressUp.racks`;
  big-face sign = mommy, small face = baby; each item has a fixed hook), drag kind `'dressUp'`
  (zones `dressUp:<id>` on giraffes, `rack:<size>`), wrong size = wiggle + head shake + soft
  `dressUp.nope`. Art in `src/entities/dressUpArt.ts` (racks) and `clothesArt.ts` (`rackArtKey`:
  shoes hang as a pair). Test hooks: `dressUpStatus`, `rackItemPoint`, `rackPoint`,
  `dressUpWornPoint`, `unlockClothes`.

## Time and randomness (game state)

Game time is **wall-clock ms** (`Date.now()`), so needs keep progressing across reloads and while the
app is closed (`normalizeNeedsState` caps saved timers; `tickNeeds` makes at most one need per gap).
Reducers never call `Date.now()` or `Math.random()`: actions that need them carry `now` and a `seed`,
and `reduce` turns the seed into an rng with `rngFromSeed` (`src/state/rng.ts`). Build such actions
with the creators in `src/state/needsActions.ts`, which read a `Clock` (`src/state/clock.ts`,
`systemClock` in the game, a fake in tests). Loading/migrating a save takes a `SaveEnv { now, rng }`
(`loadState` uses the real clock; `createDefaultState()` / `migrate()` default to the deterministic
`EPOCH_ENV` for tests). Migrations get the env as their second argument.

## Shared APIs locked after M2

M3–M7 build on `src/entities/Giraffe.ts`, `src/entities/Draggable.ts` and the store
(`src/state/store.ts`, `schema.ts`) in parallel. Extend them (new methods, actions, optional fields);
don't change or remove existing signatures. Scenes push state into a `Giraffe` (`setNeed`, `setMood`,
`setDisplayName`, outfit slots) and play moments on it (`eat`, `celebrate`, `walkTo`, `setEyesClosed`).

## Commands

- `npm run dev` / `npm run build` / `npm run preview`
- `npm run lint`, `npm run typecheck`, `npm test` (Vitest, `tests/unit`)
- `npm run e2e` (Playwright, `tests/e2e`): builds with `--mode e2e` into `dist-e2e/` (test hooks on via
  `.env.e2e`) and serves it on port 4173 (`E2E_PORT=4180 npm run e2e` to use another). Uses the preinstalled Chromium; do not run `playwright install`.
- `node scripts/generate-icons.mjs` regenerates the PWA icons in `public/icons/` (a baby-giraffe face as
  SVG; PNGs rendered with the preinstalled Playwright Chromium).

## Every milestone ships with

- unit tests for any new pure logic
- one Playwright smoke step
- a short playtest note in `docs/playtests.md`
