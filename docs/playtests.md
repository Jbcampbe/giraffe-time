# Playtest notes

One entry per milestone: what the designer liked, disliked or changed. Change requests go into
`giraffe-time-design.md` first, then into code.

## M0: Skeleton

_To be filled by the designer._

- Date:
- Device:
- Liked:
- Changed / asked for:

## M1: The giraffes and the world

_To be filled by the designer._

Try: name both giraffes (pick a picture, or type), drag the background to look around, pick up
mommy and drop her in the sky (she walks back down), put both giraffes in the cart, pull the
cart's yellow handle to the pond (hold it near the screen edge to keep going), then tap the
name-tag button in the top-left corner to rename.

- Date:
- Device:
- Liked:
- Changed / asked for:
- Are mommy and baby cute enough as placeholders? Is the cart easy to pull?

## M2: Needs loop + feeding

_To be filled by the designer._

Try: wait a minute or two (or, in a dev build, run `__giraffe.forceNeed('baby', 'hungry')` in the
console) until a thought bubble with a leaf appears and the giraffe looks sad. Drag an apple, a
carrot or the leaves from the basket at the savanna to the giraffe's mouth (a glowing ring shows
where): she munches, giggles, a heart pops up and the bubble goes away. Also pull a leaf cluster off
a tree (savanna or next to the playground) and feed that. Drop food somewhere else and it hops back.
Reload: the bubbles and names are still there.

- Date:
- Device:
- Liked:
- Changed / asked for:
- How often should bubbles come (now every 1–2 minutes)? Is the mouth target easy to hit?

## M3: Bath (pond)

_To be filled by the designer._

Try: both giraffes now start in a sun hat and a bow. Wait for a mud bubble (or, in a dev build, run
`__giraffe.forceNeed('mommy', 'dirty')`): she gets mud spots. Bring her to the pond and lift her out
of the cart (giraffes in the cart don't get a bath). Drag the sparkly hat and bow off: they fold and
land on the pink towel in the corner. The brush starts bouncing: scrub her until she's bubbly. Then
the watering can bounces: pour until the bubbles are gone (splash, giggle, heart, mud gone). The
clothes on the towel bounce: drag them back on (mommy's things don't fit baby: they wiggle and hop
back). Try it with the baby too, or both at once. Reload in the middle: the clothes stay on the towel.

- Date:
- Device:
- Liked:
- Changed / asked for:
- Is the scrub/rinse amount right (now 60% soapy, then nearly all rinsed)? Are the bouncing hints clear?
- Should the clothes go back on by themselves if the giraffe leaves the pond without re-dressing?

## M4: Bedtime (barn)

_To be filled by the designer._

Try: wait for a bed bubble (or, in a dev build, run `__giraffe.forceNeed('mommy', 'sleepy')`). Bring
mommy to the red barn (walking her in, or in the cart: riding in the cart counts too). At the barn a
light switch appears in the bottom-left corner and wiggles while a sleepy giraffe is inside. Flip it:
the lights dim, stars and a sleepy moon come out, she slowly closes her eyes (a giraffe left outside
stays awake). Taps on the world do nothing at night; the switch turns the lights back on early. After
90 seconds dawn comes by itself: a warm glow, she opens her eyes, giggles, a heart, and the bubble is
gone. Reload in the middle of the night: it is still night.

- Date:
- Device:
- Liked:
- Changed / asked for:
- Is 90 s of night right ("a few minutes" in the design doc)? Is it OK that only giraffes inside the
  barn fall asleep? Should the switch stay hidden away from the barn?

## M5: Playground

_To be filled by the designer._

Try: wait for a ball bubble (or, in a dev build, run `__giraffe.forceNeed('mommy', 'bored')`) and
take the giraffes to the playground. While you hold a giraffe, the places she can play glow. Drop
her at the top of the slide: "wheee", down she goes, with a bounce at the bottom. Drop her on the
trampoline: boing, boing (tap her for more bounces). Mommy only fits the big pink swing and the baby
the little green one: tap the seat (or the giraffe) to push, or pull the seat back and let go
(squeak, squeak). Both can ride the merry-go-round together (music). Flick the ball (or tap it): it
rolls away and the nearest giraffe walks over and nudges it back. Any one go (a slide, a trampoline
go, a ride, a ball nudge, or about 6 seconds of swinging) meets "bored": giggle and heart.
Sometimes a hat slides sideways while playing and the giraffe shakes her head to put it straight.

- Date:
- Device:
- Liked:
- Changed / asked for:
- Is one go enough to cure "bored", or should it take two? Are the swings easy to push?
- Should a giraffe stay on the swing until picked up (now), or hop off by herself?

## M6: Doctor

_To be filled by the designer._

Try: boo-boos are rare (5% per meal of leaves picked straight off a tree, 10% per slide trip, at most
one every 10 minutes), so in a dev build run `__giraffe.forceBooBoo('baby', 'frontLeg')`. A soft pink
mark appears on her knee, she says "ouchie" and shows the bandage bubble. Bring her and mommy to the
little house with the plus (lift the baby out of the cart): mommy walks over and kisses the baby first
(a pink heart floats onto the boo-boo). Then the tools bounce one after the other: pick the little
brush out of the warm bucket and rub the mark until it sparkles clean; drag the bottle onto the mark
(squeeze, squirt, a mint dab); drag the bandage onto the mark (pat): giggle, heart, bubble gone. The
bandage stays on for 2 minutes, then fades away. Reload at any step: the mark, the step and the
bandage are still there.

- Date:
- Device:
- Liked:
- Changed / asked for:
- Only leaves eaten off a tree count as a "tree-bark meal" (basket food never scratches). Should any
  meal be able to cause a boo-boo, as the design doc's "(any meal)" might mean?
- If mommy isn't at the doctor house, the baby is treated without the kiss. Should the doctor wait
  for mommy (or should she hurry over by herself)?
- Is 2 minutes the right time for the bandage to stay on? Is the brushing too long or too short?
- A boo-boo replaces whatever bubble the giraffe had (e.g. hungry). OK, or should it wait its turn?

## M7: Dress-up (shed)

_To be filled by the designer._

Try: take both giraffes to the pink shed with the bow on its roof (the far right of the world). Two
clothes racks stand next to it: the one with the big giraffe face is mommy's, the one with the small
face is the baby's. While a giraffe is at the shed, the clothes on the racks sway on their hooks.
At first everything is being worn (the sun hats and bows), so drag mommy's bow off her and onto her
rack (or just anywhere away from her): it hops onto its hook. Drag it back onto her and it goes on
again (she glows while you hold something that fits her). Try mommy's bow on the baby: it wiggles,
the baby shakes her head, and it hops back. The baby's rack doesn't take mommy's things either.
In a dev build, run `__giraffe.unlockClothes()` to get every item (rewards will bring them one pair
at a time in M8): polka-dot dresses, striped shirts (a shirt swaps a dress off: they share a spot),
flower hats, sparkly shoes, bead necklaces and bead hats. Putting on a new hat sends the old one back
to the rack. Clothes stay on everywhere (the bath still takes them off); reload: the outfits are still on.

- Date:
- Device:
- Liked:
- Changed / asked for:
- The racks start nearly empty (only the hat and bow each, and they're being worn). Should a few more
  clothes be there from the start, or is earning them the fun part?
- Should a dress and a shirt be wearable at the same time? Should putting on something give a
  heart/giggle, or should dress-up stay a quiet free-play activity (it meets no need)?
- Are the rack signs (big face / small face) clear enough to tell whose rack is whose?

## M8: Rewards

_To be filled by the designer._

Try: take good care of them. Every need you meet (a meal for a hungry giraffe, a bath, a night in the
barn, a go at the playground, a bandage) counts. After 5 met needs, each one after that has a 30%
chance of a surprise present, and the 10th always brings one; then the count starts again. A moment
later (not at night, and not while someone is in the bath or at the doctor), mommy and baby walk
over to the front of the screen, mommy says "Thank you!" (a speech bubble with a big heart, and a
voice sting once there is audio), and they set a pink present box down in front of you. It wobbles:
tap it. The lid pops off with confetti and sparkles, and the new thing flies to where it lives: a
food to the basket at the savanna, a pair of clothes (one for mommy, one for the baby) to the racks
at the shed. If that place is off-screen it flies off toward that side of the screen.
The order never changes: banana, polka-dot dresses, watermelon, striped shirts, acacia flowers, flower
hats, sparkly shoes, bead necklaces, bead hats. After that, presents are just a big burst of confetti.
In a dev build, `__giraffe.forcePresent()` brings one right away, and `__giraffe.meetNeeds(10)` earns
one the real way. A present that hasn't been opened yet comes again after a reload.

- Date:
- Device:
- Liked:
- Changed / asked for:
- We read "after 5 met needs, 30% on each later one, guaranteed by the 10th" as: no chance for met
  needs 1–5, 30% on the 6th–9th, certain on the 10th, counting from the last present. Is that the
  right pace (roughly one present every 7–8 met needs)?
- Met needs don't count while a present is waiting to be opened. Fine, or should they keep counting?
- Is the order right (food and clothes taking turns, then the rest of the clothes)? Should there be
  more foods after acacia flowers (the build plan says "…")?
- When everything is earned, presents are confetti only. Would stickers (with a place to put them)
  be more fun?
- The giraffes hop out of the cart to bring the present, and stay where they stopped. OK?
- The present box stays where it was set down: if you scroll away, it waits there. Should it follow
  the screen?

## M9: Sound

_To be filled by the designer._

Try: play with the sound on (tap once anywhere first: tablets only allow sound after a tap). Every
sound is now made by the game itself, so nothing is silent any more. Listen for: gentle marimba
music in the day and a music-box lullaby at night (both loop without a gap: listen for a hiccup
about every 24 seconds); a happy "mm-hm!" hum when you pick a giraffe up and a soft thump when you
put it down; a different crunch for each food (leaf rustle, crisp apple, carrot snap, squishy
banana, slurpy watermelon, nibbly acacia); a little giggle whenever a need is met; bubbly scrubbing
and a splash at the pond; "wheee!" down the slide, a boing on the trampoline, a creaky swing that
stops when the swing does, a music box on the merry-go-round, bonk and roll for the ball; at the
doctor a soft "ouchie", a plop in the bucket, gentle brushing, a squirt, two pats and mommy's
"mwah"; the light-switch click; a hanger clink at the racks and a soft "mm-mm" when something
doesn't fit; and for presents, mommy's sung "Thank you!" (two notes, high then lower) with a chime,
the lid pop and a sparkle. The mute button and the music / sound volumes affect all of it.

- Date:
- Device:
- Liked:
- Changed / asked for:
- Volume balance: is the music quiet enough under the sounds? Is any sound too loud or too soft
  (the crunches, the click and the tap are meant to be small)?
- The voices ("Thank you!", "wheee", the giggle, "mwah", "ouchie") are sung "oo / ee" sounds, not
  real words. Are they cute enough, or should a grown-up record "Thank you!" and "wheee"? (A
  recording can be dropped in without code changes: see `assets/audio/CREDITS.md`.)
- Is the day music too busy or too sleepy for a 2–3 year old? Is 24 seconds long enough before it
  repeats?
- Does the swing squeak get annoying? It could be softer, or squeak only on the first few swings.

## M9: Art

What changed: everything is still drawn in code (build plan §5.1, option (a)), but now with soft
gradients, curves and one warm brown outline everywhere, baked once into images. Before/after
screenshots are in `docs/art/` (`giraffes-before.png` / `giraffes-after.png`, barn and savanna
before/after, expressions, outfits, needs, playground).

- The giraffes: organic spots (no more circles), a lighter belly and muzzle, darker far legs, a
  fuzzy mane and fuzzy ossicone tips, a little tuft of hair, leaf-shaped ears with pink insides,
  big shiny eyes with two catchlights, soft rosy cheeks and a small open smile. Mommy has long
  lashes. The baby got a much bigger head (wider than her body is tall), huger eyes, a tiny mouth,
  a short neck and short chunky legs. "Sad" now also shows worried eyebrows, so it reads at a glance;
  eyes closed are sleepy curves. The neck now flows into the chest with one outline.
- The clothes follow the new body: the dress has a lace neckline, a waist ribbon and a scalloped,
  flared skirt; the shirt has a collar where the neck comes out and short sleeves; the hats are
  straw / flowered / knitted with beads and a pompom; shoes are little sparkly Mary Janes; the
  necklace has a heart pendant.
- The world: a sky gradient, a sleepy smiling sun, fluffy clouds, two layers of hills that slide at
  different speeds, a sandy path with tufts and flowers, a nicer barn (moon sign, flower box), round
  acacia canopies, a pond with ripples and lily pads, a doctor house with a big red plus, a pink
  shed with a big bow and a hanger picture, a shinier cart and merry-go-round, new need icons (the
  sleepy one has two little z's). New home-screen icon: a baby-giraffe face.
- Speed: the world, the cart and the merry-go-round are pictures now (nothing is redrawn every
  frame), which should help on an older tablet.

- Date:
- Device:
- Liked:
- Changed / asked for:
- Is the baby cute enough? Bigger eyes, smaller body, rounder head, anything else?
- Is mommy clearly "the mommy" (lashes, longer neck)? Should she wear something by default to tell
  them apart even more?
- Does "sad" (worried eyebrows + frown) read for a 4-year-old? Too sad?
- Colors: is anything too pale or too busy (the spots, the sky, the grass)?
- Any place that doesn't say what it is without words (barn = moon sign, doctor = red plus, shed =
  bow + hanger)?

## M10: Grown-up corner & reduce motion

_To be filled by the designer._

Try: the small grey gear under the sound button (top right) is the grown-up corner. A tap does
nothing. Press and hold it: a green ring fills around it, and after 2 seconds the corner opens. The
game pauses and dims behind it. This is the only screen with words:

- Music volume and sound effects volume (drag or tap the slider; the sound-effects slider plays a
  tap sound when you let go).
- Reduce motion (on a new save it starts from the tablet's "reduce motion" accessibility setting).
  When on: nothing wobbles, bobs or bounces on a loop (breathing, head sway, waddle, glowing drop
  targets keep only their glow, the present box sits still), trampoline hops and the happy hop are
  smaller, and present confetti fades in around the box instead of flying. Eyes still close at night,
  bubbles still pop in, everything still works.
- Needs come: normal / slower (slower waits twice as long between needs).
- Boo-boos: on / off (off: the slide and tree-bark meals never hurt).
- Surprise presents: normal / more often (more often: a chance from the 3rd met need, 50% each, always
  by the 5th).
- Saved game: if the game ever set aside a save it couldn't read (a damaged one, or one from a newer
  version of the app), it says so here. If this version can open it, "Bring back the save" swaps it
  in (the current game is set aside in its place, so it can be swapped back). A newer version's save
  is shown as kept safe until the app updates.
- Reset everything: a "Start over?" check, then hold the red button for a moment. The game reloads
  with the name picker, nothing earned, and settings back to the start.
- The version number is at the bottom. The big X closes the corner.

- Date:
- Device:
- Liked:
- Changed / asked for:
- Is a 2-second hold on a small corner gear right? (Long enough that a toddler won't open it, short
  enough that a grown-up doesn't give up.) Should it sit somewhere else?
- Reset also resets the grown-up settings (volumes, reduce motion, toggles). Keep them instead?
- "Slower" needs = twice as long; "More often" presents = from the 3rd met need, 50%, always by the
  5th. Right amounts? Would a "faster" needs option help short play sessions?
- With reduce motion on, is anything still too busy (the slide, swings and merry-go-round move as
  before, since that movement is the play itself)?
- The version shows as "v0.0.0" until we pick a release number (package.json).

## Playtest fix: the bath brush seemed to do nothing

At the pond, the brush only worked once the hat and bow had been dragged off, and the only hint was a
small sparkle. Now the brush bounces right away, and brushing a giraffe that is still dressed pops her
clothes onto the towel and starts the bubbles. (The bucket and soft brush at the doctor house are for
boo-boos only: they do nothing until a giraffe has a scratch.)
