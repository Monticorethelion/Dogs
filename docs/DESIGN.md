# DogGame design: how it works now

No history here. For why things are this way, see [DECISIONS.md](DECISIONS.md). For what's planned, see
[BACKLOG.md](BACKLOG.md).

## The game

- **Portrait, touch only.** There's no microphone. Tricks are bound to drawn gestures, not voice.
- **Fostering is the long-term goal.** New dogs arrive as fosters from Hazelbrook Rescue. The intro has Mari, the
  foster coordinator, explain fostering and offer three candidates. When a dog is ready (bond, days in care, age,
  care score and trick mastery), families apply with a match score. You choose a farewell to a forever home,
  which later sends letters and photos, or adopt the dog yourself. Rules: `game/js/foster/logic.js`. Real-time
  hooks: `game/js/foster-sim.js`. The 3D lives in `game/js/foster3d/`: small pictures on the cards
  (`studio3d.js`) and the full-screen arrival, cuddle, going home and adoption (`stages3d.js`).
- **Growth.** One real day of care is one dog month. Stages are puppy (0), young dog (6 months), adult (12) and
  senior (96). Source: `game/js/config.js`.
- **The phone's clock can be wrong.** When it goes back by more than 10 minutes, `putClockRight` in `state.js` moves saved times
  back with it, at no cost in food or trust. If it jumps forward again within 12 hours of play, the dogs get their birthdays back
  (`clockCaughtUp`). Every time the clock was put back from is remembered (`clockTops`), so hours already lived through never count twice.
- **Needs** (hunger, thirst, coat, energy, fun) decay on the real clock, even while the game is closed (time away is
  worked through in quarter-hour steps, so it costs the same as time with the app open). Hunger,
  thirst and coat are paced for a check-in about every 4 days: a typical dog cared for to full gets hungry,
  thirsty or dirty after 4 to 5 days (energetic puppies a little under 4). A dog left hungry or thirsty loses
  trust (bond) slowly, and after 10 hours of that it hides until coaxed. Rates: `DECAY_PER_HOUR` and
  `BOND_LOSS_PER_HOUR` in `game/js/config.js`. Fun still drains in about a day (Monti: "Fun is fine").
- **Up to 3 dogs at home.** There are 10 breeds (mixed breed, retriever, corgi, shiba, dachshund, poodle, husky,
  beagle, pug and sheepdog), each with several coats.

## Screens

| Screen | Look | What you do |
|---|---|---|
| Title and intro | 3D | Title hillside with your own dogs on Continue (code in `game/js/title3d/`: hill, toy logo; `game/js/intro3d/`: Mari's reception and three kennels; checks in `tools/introcheck.mjs`). The intro at Hazelbrook Rescue picks your first foster. |
| Home | 3D | A cosy room, 4.6 by 4.3 m, with floor space for three big dogs. Dogs walk around furniture, walls and each other; toys bounce off furniture. Pet (by body region; upright first, then a dog that has had a good while of it may lie down and slowly roll over for a belly rub; a dog on its way to its bowl, bed or a toy stands still for its pets and then goes on), feed, water, treats, brush, bathe, play with toys (fetch, tug, squeaky), naps, poop clean-up. Neglected dogs hide and must be coaxed. Baths go scrub and rinse in the tub (the water lands where your finger touches the dog), then the dog hops out to shake and be towelled on the floor. Drag on the floor or walls to orbit the camera, pinch to zoom. |
| Walks | 3D | Draw a loop on the map of Bramblewick. You and the dog then walk it automatically on a physical leash, with a steady camera. A drag or tap starts free roam. Moments happen along the way (poop, puddles, finds, friends, the café, the park, forks), and a choice left alone moves on after about 9 seconds. Every junction has a zebra crossing, and the game walks you back if you end up off the route. The camera zooms out at junctions when you're off the path. |
| Trick School | 3D yard | 13 tricks. Teach in three steps (coax the pose with a treat, draw the sign, reward), then practise. Learnt signs also work outside the school. |
| Contests | 3D | Disc Dash, Manners Showcase (obedience) and Clover Dash (agility), each with 5 classes, then a results podium. The page says in words how many entries each dog has left, its class and its podiums. In Manners the mat shows a dog's own sign where it has one. |
| Shop | 3D | Market Lane (code in `game/js/shop3d/`; checks in `tools/shopcheck.mjs`; hats, bows and knits a dog wears are the shop's own models): Bramble's Pantry, Velvet Ribbon, Burrow & Bloom, Mags' Swap & Sell cart for walk finds, a daily deal, and a bag. Dogs have two outfit slots, headwear and accessory. |
| Foster centre | 3D | Your dogs and their readiness, offers, mailbox (newest first, one "Families want to meet" letter per dog), alumni wall, family applications, farewells and adoption. |

## Help, saves and access

- **Dead ends have a way out.** A message that says something isn't possible has a button to the place that fixes it.
  Tapping the coins shows how to earn more. Lessons say what to change when a gesture fails, and the first practice of
  each contest explains the controls.
- **Settings:** Help opens a two-page How to play guide, which also holds Replay intro (Mari's welcome only; it never
  changes the save). Restore can load the copy of the game that a restore or reset leaves on the phone.
  A game nobody has played since it was started or restored never replaces that copy, except on an undo, so an undo can be undone.
- **Back** closes the open message or sheet, then goes back one page. The app closes only from the home room or the title
  screen. Leaving a contest asks first, and the event waits.
- **Touches the system takes away** (a call, an edge swipe) press nothing: scenes handle them in `onCancel`. The same goes for a
  finger that lifts after a message opened over it. A finger belongs to the button or the scene that took its press until it lifts (`main.js`).
- **Small screens:** `ui.fit` keeps text at 11 CSS pixels or more (13 with Large text; `oneLine` labels can go a little
  under) and small buttons react to a 44 pixel area.
- **What the walk camera can see** is checked with rays against the town (`viewBlockers` in `game/js/walk3d/run.js`). `game/js/gfx/rays.js`
  makes them cheap: it tests only the triangles near the ray. Other dogs count by their simple hit shapes, never by their skin, because
  bending every triangle for each ray is what made walks stutter near them. Shared maths, easing and seeded random helpers are in `game/js/maths.js`.
- **Screen readers and keyboards** (`game/js/a11y.js`): every `ui.button` and `ui.zone` has an invisible HTML twin. Give
  an icon-only button a `name`, and register anything a scene hit-tests itself with `ui.zone`. Bath, Brush, Play and
  Cuddle still need a finger. `ui.reduceMotion` follows the phone's setting.
- **Home:** a dog brakes and turns slower when its nose would reach a wall or furniture (`noseOut` in
  `room3d/layout.js`), and runs at most 5.2 times its height per second.

## How it's built

- **Engine:** plain JavaScript ES modules on HTML5 canvas in `game/`, with no build step. The 3D parts use
  Three.js, vendored in `game/vendor/three/`, drawn on a WebGL canvas under the 2D canvas. The 2D canvas stays
  on top for the HUD, buttons and text.
- **Android:** a thin WebView shell in `android/` packages `game/` as app assets.
- **Art:** everything is procedural (code-built geometry and canvas-drawn textures). The only recordings are CC0
  dog barks; see `game/sounds/LICENSES.md`. All other sound and music is synthesized.
- **Dog models:** `tools/dogmodel/` sculpts one master dog in Python, reshapes it into each breed at four
  ages, and bakes one file per breed into `game/models/dogs/` (`python bake.py husky lab`, about 15 seconds; no names
  bakes all ten; needs numpy, scipy and Blender's `bpy`). `game/js/dog3d/sculpt.js` loads and blends the ages, `coat3d.js` draws skin, layered fur, wool, nose,
  each breed's face marks and eyes, and `contact.js` the soft shade under the dog. Change the shape files, then bake again: never
  edit the `.dog` files. `createDog3D` uses them everywhere; `{ sculpt: false }`, or a
  model file that fails to load, gives the old code-built dog. `main.js` loads all ten before the game opens (6 s at most). Shapes are our own: no
  outside models or textures. When a hind leg folds (sitting, lying, sleeping), two hip muscle bones (`hipL`, `hipR`, moved in
  `rig.js`) swell the haunch. Two more pairs keep it round: `kneeL/R` turn half way with the shin (without them the skin at a folded knee is
  squeezed into a sharp wedge), and `flankL/R` push the flank out in front of the thigh when the dog lies down, which fills the dip between hip and
  knee. Their skin weights are baked (`knees` and `flanks` in `skin.py`). `tuckIn` (`sculpt.js`) draws in the haunches of wide breeds
  (dachshund, corgi, pug) when they lie. In the poses (`anim.js`), a positive `pt` bends a paw the natural way (wrist limp, pads back); a negative one
  folds it up onto the leg. On its back a leg is set by the way each of its bones points (`setLimb`), not by where the paw goes, and the neck tucks until the back rests on the floor. A sharp wrist bend is shared between two joints (`carp` and `paw`), or the leg looks pinched. Asleep, the head turns a little aside and its chin
  is brought to rest on top of that front paw, nose included (`_ground` in `dog3d.js`; `overForeleg` says how high the leg is). That keeps the head up enough for
  the back to run into the neck without a hump. The dachshund's legs are too short, so its chin lies beside the paw. Long ears lie on the floor or over a front leg, and elbows that would go through it slide outward
  (`solveLeg`). A lying dog's back stays level: the hips rest high on the folded hind legs, thighs upright against the flank, and only the
  chest is on the floor (`lie`; lowering the hips makes the thighs spread like a water balloon). `str` keeps a paw in line with a foreleg
  that lies along the floor. Each breed's shape is one entry in `shape.py` (ears can stand, `fold` over or hang), its body marks are in
  `coat.py`; the front line is set by `breast`, `breastY`, `throatY`, `throatZ` and `neckZ`, and on long dogs by the rib length
  `ribL` (too long and the ribs bulge out in front). Its tail carriage, natural colour and face marks are tables at the top of `sculpt.js`. A model is about 590 KB
  (5.7 MB for all ten). Small or far dogs use lighter meshes from the same file.
- **Things dogs wear:** `neckfit.js` slices the body square to the neck and gives its outline, so collars, bandanas, bows and
  knit collars in `accessories.js` follow each breed's real neck and move with it. Hats are seated on the measured skull (the
  `HEADWEAR` table), and fur lies flat under anything worn. The leash clips to the `leash` anchor at the back of the collar.
- **Several dogs at once** share one allowance of 110,000 triangles per frame (`shareOut` in `dog3d.js`): the biggest on
  screen keeps the most detail. One-off pictures go through `gfx.photograph`, which draws them in full detail.
- **Phone budget per 3D scene:** under 120k triangles, under 150 draw calls, one shadow light (1024 map), and no
  post-processing.

## Updates, saves and APK delivery

- **Updates install over the old app.** The app id `com.monti.doggame` never changes, every build is signed with
  the same committed key, and versionCode rises with each CI run.
- **Saves** live in the WebView's local storage. Save migrations in `game/js/state.js` upgrade old saves, and
  old entries are never deleted.
- **Builds:** GitHub Actions (`.github/workflows/android.yml`) builds the APK as the `DogGame-debug-apk`
  artifact, which expires after 7 days.
- **Delivery:** after a change is merged and main's Android build passes, `schtasks /run /tn "Game APK sync"`
  is run on Monti's PC (ZDesktop). It copies the newest APK into `OneDrive\Documents\Game Files` and moves the
  previous one to `Game Files\old`. Script and game list: `Game Files\apk-sync` (`Sync-Apks.ps1`, `games.json`).
  Renaming the build artifact means updating `games.json` too.

## Dev and test tools (`tools/`)

- `shot.mjs`: Playwright screenshot harness. Example: `index.html?demo=basic&scene=home`. `?fresh` starts a new
  game.
- `roomcheck.mjs`: home room checks with one puppy and three big dogs: crowding, walking around furniture, passing each other, bowls, care, fetch (also into corners), naps and hiding
  places. `--root` measures another checkout for comparison.
- `smoothcheck.mjs`: looks for pops, skating feet and jerky starts, stops and turns in the dog animations. `--root`
  measures another checkout for comparison.
- `posecheck.mjs`: puts every breed at four ages into every pose and measures parts that get lost: sunk into the floor, hidden in
  the body, or pinched thin at a joint, front legs that go through the head asleep, and hindquarters too wide for the chest. It lists the worst ones; run it after changing a pose or a shape. `--of 1/4` splits the breeds.
- `petcheck.mjs`: petting at home: a touch never flips a dog, belly rubs are earned and the roll is slow, and a dog on its way
  somewhere stops upright and then goes on. `--root` measures another checkout for comparison.
- `fostercheck.mjs`: plays the arrival, every family's farewell and the adoption by their real buttons, and opens every
  Foster centre card and letter. `--part`, `--of` and `--demo` split it so parts can run side by side.
- `walkcheck.mjs`: street and route checks, which prove no walk can strand you.
- `savecheck.mjs` (undo after resets and restores), `timecheck.mjs` (time away costs the same with the app closed or open),
  `touchcheck.mjs` (interrupted fingers), `playcheck.mjs` (a dog called away with a toy in its mouth, or busy with you), `traincheck.mjs`
  (treats, the words after one, and the celebration in Tricks) and `contestcheck.mjs` (Manners signs and fingers, folding the phone
  mid-throw, prizes and scores that can be read).
- `walkcam.mjs`, `camprobe.mjs`, `steadycam.mjs` (and their `_sum.py` helpers): walk camera probes.
- Dev scenes: `scene=dog3d` (3D dog turntable), `scene=newdogs` (new dogs next to the old ones,
  also in Settings) and `scene=gallery` (2D dog gallery).
