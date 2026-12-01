# Giraffe Time: Build Plan

Companion to `giraffe-time-design.md`, which holds the product spec. Where the two disagree, the design doc wins on *what* the game does, and this plan wins on *how* it is built.

---

## 1. Decisions

| Area | Decision |
|---|---|
| Platform | Web game, installable as a PWA. Built tablet-first in landscape. Also works on desktop with a mouse. |
| Engine | **Phaser 3** (latest stable), TypeScript, Vite |
| Input | Pointer events only, so touch and mouse behave the same. Drag-and-drop is the main verb, with large hit areas (at least 64px). |
| Saving | Everything is stored on the device (IndexedDB via `idb-keyval`, falling back to localStorage). Save after each state change, debounced. No accounts, no network calls, and no ads, analytics or purchases. |
| Offline | The service worker precaches all assets, so the game works fully offline after the first load. |
| Sound | A mute toggle in the corner, plus separate music and sound-effect volume buses. Audio unlocks on the first tap, as iOS requires. |
| Names | A picker of preset names, each with a small picture, plus an optional typing field. A rename button sits in the corner. |
| Reading | The game must be playable with **zero reading**. Every prompt is an icon or a sound, except the "Thank you!" bubble, which also shows a heart. |
| Failure | None. A giraffe that needs something only looks sad. No meter ever hits zero with a consequence. |

### Tuning defaults (all in one `tuning.ts`)
| Knob | Default |
|---|---|
| A need appears | Every 60–120 s per giraffe, at most 1 bubble each at a time |
| Boo-boo chance | 5% per tree-bark meal, 10% per slide trip, at most 1 per 10 min |
| Night length | 90 s. A tap during the night does nothing, and the switch can end the night early. |
| Surprise present | After 5 met needs, 30% chance on each later met need. Guaranteed by the 10th. |
| Hat-tilt gag | 15% per playground activity |

### Starting vs. earned items
- **Start:** leaves, apples, carrots, plus 2 items per rack (1 hat and 1 bow each for mommy and baby).
- **Earned, in a fixed order** so it never feels random-unfair: banana → watermelon → acacia flowers → … and dresses → shirts → flower hat → shoes → necklaces → bead hat → …
- When everything has been earned, presents give stickers or confetti.

---

## 2. Architecture

```
src/
  main.ts                 Phaser game config, scale mode FIT, 1920×1080 base
  tuning.ts               every number in §1
  state/
    store.ts              single GameState object + subscribe/dispatch
    schema.ts             GameState type + versioned migrations
    persistence.ts        load/save (idb-keyval), debounced
    needs.ts              pure functions: tick needs, resolve need, mood
    rewards.ts            pure: unlock order, present roll
  scenes/
    Boot.ts  Preload.ts   asset loading, audio unlock
    NamePicker.ts         first-launch + rename overlay
    World.ts              the single big scrolling world
    activities/           Feeding, Bath, Playground, Bedtime, Doctor, DressUp
                          (sub-scenes or zoomed "stations" launched from World)
    ui/Hud.ts             corner buttons: mute, rename, (night switch in barn)
  entities/
    Giraffe.ts            container: body parts, outfit slots, expressions, bubble
    Cart.ts
    Draggable.ts          shared drag/drop + drop-zone helper
  audio/
    sfx.ts                named sound map; one call site per effect
assets/
  art/   svg sources → exported atlases
  audio/ music + sfx (CC0 / licensed, see §5)
tests/
  unit/  (Vitest) needs, rewards, migrations
  e2e/   (Playwright) smoke: boot → name → feed → reload → state persists
```

**Rules of thumb**
- Game logic (needs, rewards, unlocks, save migrations) is **pure TypeScript with no Phaser imports**, so it can be unit-tested.
- Scenes only render state and dispatch actions. They never decide outcomes.
- Every giraffe is built from layered parts (body, head, eyes, mouth, outfit slots), so expressions, eye-closing and clothing are layer swaps, not new art.
- Every drag interaction goes through `Draggable.ts`, which handles snap-back on a miss and highlights valid drop targets while dragging.

---

## 3. Milestones

Each milestone ends **playable**, with a playtest by the designer. Don't start the next one until the current one is fun.

### M0: Skeleton
- Vite + TS + Phaser project, lint, Vitest, Playwright, and PWA plugin.
- Boot → Preload → empty World scene with a placeholder background.
- Store and persistence, with a save-version field and an empty migration chain.
- Mute button working.
- **Done when:** it builds, deploys as a static site, installs on a tablet, and a reload keeps the mute setting.

### M1: The giraffes and the world
- Mommy and baby built from layered placeholder art. Idle animation: blink, ear flick, small bob.
- The world is wider than the screen. The player can drag the background to pan, and all 6 places have placeholder buildings.
- Pick up and drag giraffes. A giraffe dropped in an invalid spot walks back to the ground.
- Cart: drop giraffes in (both fit), then drag the cart handle to pull it. The giraffes ride along.
- Name picker on first launch, and the rename button.
- **Done when:** a kid can name both, put them in the cart, and pull it to any building.

### M2: Needs loop + Feeding
- Need ticking (`needs.ts`). Thought bubbles with icons, and a sad face while a need is unmet.
- Food basket. Drag food to a mouth to trigger a crunch, a happy sound and a cleared bubble.
- The playground trees count as a food source too.
- **Done when:** needs appear, feeding resolves them, and state survives a reload.

### M3: Bath (pond)
- Undress: drag each item off, it does a small fold animation, then lands in the corner pile.
- The scrub brush makes bubbles as it moves over the body, using a coverage threshold.
- The water splash rinses the bubbles away, with a splash sound.
- Re-dress: drag items from the pile back onto the giraffe.
- **Done when:** the full 4-step flow works for both giraffes and clears the "dirty" need.

### M4: Bedtime (barn)
- A switch in the corner, shown only at the barn. Lights dim, the giraffes' eyes close slowly, and stars and a moon fade in. Lullaby music plays.
- After the night length (§1), dawn comes and the giraffes wake up.
- **Done when:** this clears the "sleepy" need, and the world lighting returns to day.

### M5: Playground
- Slide: drop a giraffe at the top, it slides down with a "wheee", and it lands with a bounce.
- Swings: big and small, both squeaky. The player pushes them by dragging or tapping.
- Merry-go-round with music, a trampoline (boing) and a ball (flick it, it rolls, the giraffe nudges it back).
- The hat-tilt gag and the head shake.
- **Done when:** every station works and clears the "bored" need.

### M6: Doctor
- Boo-boos trigger per §1. A small mark appears and an "ouch" bubble shows.
- At the doctor house: if the baby is hurt, a mommy-kiss animation plays first.
- Treatment: brush + bucket (scrub the mark), then ointment (squeeze, with a squirt sound), then the bandage (drag it on). The bandage stays on for a while, then fades.
- **Done when:** the full flow works and nothing about it is scary (soft colors, no blood).

### M7: Dress-up (shed)
- Two racks, mommy-sized and baby-sized. A rack refuses items of the wrong size with a gentle wiggle.
- Outfit slots: dress or shirt, hat, shoes, necklace, bow. Clothes stay on everywhere except the bath.
- **Done when:** outfits persist across scenes and reloads.

### M8: Rewards
- Present roll (`rewards.ts`). Mommy and baby walk to the player, then the "Thank you!" bubble and heart appear.
- Tap the box to open it: a lid pop, confetti, and the new item flies to the basket or rack.
- **Done when:** the unlock order is respected and a full playthrough unlocks everything.

### M9: Art & sound pass
- Replace the placeholders with final cute art. This is the biggest open risk (see §5).
- Full sound map (§4), music loops, and volume balancing.
- **Done when:** the designer approves "cute enough", especially the baby.

### M10: Polish & release
- Accessibility: large targets, no reading required, a motion-reduce option.
- Performance on a low-end tablet: steady 60fps and a fast first load.
- Hosting and installing: static host, app icon, splash screen.
- A grown-up corner (long-press to open) holding the reset save and tuning toggles.

---

## 4. Sound map

| Event | Sound |
|---|---|
| Background (day) | gentle looping music |
| Background (night) | lullaby loop |
| Pick up / drop giraffe | happy hum / soft thump |
| Eating | crunch (leaf, apple, carrot variants) |
| Need met | giggle / happy noise |
| Scrub | bubbly squish |
| Splash | water splash |
| Slide | "wheee" + landing boing |
| Swings | squeak loop |
| Merry-go-round | music-box loop |
| Trampoline | boing |
| Ball | bonk / roll |
| Ointment | squirt |
| Bandage | soft pat |
| Mommy kiss | "mwah" |
| Present | "Thank you!" voice sting, lid pop, sparkle |
| Light switch | click |

---

## 5. Open risks & decisions still to make

1. **Art source.** This decides how good the game looks. Options:
   - (a) Claude generates SVG art. It's fast and consistent and easy to iterate, but only moderately cute.
   - (b) Commission an illustrator for the two giraffes plus an icon set, and let Claude do the backgrounds and props.
   - (c) A licensed asset pack plus custom giraffes.

   **Recommendation:** start with (a) for M1–M8 and decide on (b) before M9. Keep giraffe parts on a fixed rig so swapping in final art doesn't touch code.
2. **Audio source.** Use CC0 libraries (Kenney, Freesound CC0, OpenGameArt), checking each license and recording it in `assets/audio/CREDITS.md`. Optionally record the designer saying "wheee" and "Thank you!", which kids love.
3. **Hosting.** Any static host works (GitHub Pages, Cloudflare Pages, Netlify). Keep the deploy private or unlisted if you prefer.
4. **Second device or sibling.** There's one save per device. Multiple save slots are out of scope unless asked.

---

## 6. Working with Claude Code agents

- **Repo setup:** put both docs in `docs/` and add a `CLAUDE.md` that points to them and repeats the rules of thumb in §2.
- **One milestone per session or branch.** Start each in plan mode, using that milestone's "Done when" line as the acceptance test.
- **Parallelizing:** after M2, M3–M7 mostly depend only on `Giraffe.ts`, `Draggable.ts` and the store, so they can run as parallel agents in separate worktrees. Lock those shared files first, at the end of M2. Do M8 and M9 serially.
- **Every milestone ships with:**
  - unit tests for any new pure logic
  - one Playwright smoke step
  - a short playtest note in `docs/playtests.md` (what the designer liked or changed)
- **Change requests from the designer** go into `docs/giraffe-time-design.md` first, then into code.
