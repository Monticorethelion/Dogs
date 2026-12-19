# Next 3D fixes (Monti's queue, 2026-12-05). One step at a time; harsh critic + APK + pause after each.
1. Body jitter: the whole dog vibrates when the tail wags, in every interaction (try slower animations).
2. Grimace mouth: teeth row and tongue on the chin since loop 3's hinged jaw.
3. Walk camera loses event targets (poop, puddle, squirrel, friend dog); giant leg and leash fill the frame.
4. Tail sometimes clips through the body.
5. Dog vs room item collisions.
6. Room too small for one dog and very small with more: scale up floor and walls, adjust details to fit.
7. General animation smoothing pass.
Also: wave 2 scenes (tricks, contests, shop, foster, title/intro) are still 2D.

Found while fixing Monti's tongue-through-ball and tail-gap report (12/6): see-through slivers at the mouth corners
(corgi, shiba, beagle), long-muzzle open mouth shows a flat red interior, faceted tail roots/stubs (corgi stub,
lab puppy), curled tails (husky, shiba) look flat. Fold into item 2 (mouth) and item 4 (tail).

### Tail leftovers (after step 4, critic 5.5/10)
- Straight tails stick out like stiff rods in sit/lie/sleep/beg; should drape along body/floor.
- Husky curl short, faceted, dark tip; lies sideways from rear. Shiba reads as sideways hook.
- Curled tails barely wag (2-12 mm) when excited.
- Mutt tail never curls.
- Collie tip sharp white cone; lab wag wiper-like.
- Occasional full dark-brown frame in screenshots (both builds; investigate).

### Tricks 3D leftovers (final critic 7/10)
- Sign chip jumps top->bottom on tall poses; camera re-zooms per trick.
- Play dead buries face in mat, body hovers.
- Roll over: legs vanish mid-roll, belly-up floats; lab tail stiff stick.
- Teach: treat + ring cover the dog's eye; beg guide runs through face.
- Crawl/back up: camera follows so travel barely reads; lab touches screen edge in spin/play dead.
- "Woof!" white on pale fence; giant blurry fence post behind head, no sky, cone/ball cut off.

### Contests 3D leftovers (final critics 6-6.5/10)
- Manners: score card covers the judge's face on a fail; hall flat-lit pink with blob crowd; Shake throws head back.
- Results: ~0.5 s empty hall before podium appears; YOU label on dog's face during winner jump; handler blocks 3rd place on loss; duplicate rival models.
- Intro: panel drops and camera cuts in first 2 frames; dog covers speech bubble.
- Disc: aim view lacks reach flag/landing ring, handler cropped torso; disc still hard to see against crowd; hard cut deliver->ready, whip on release; long throws dog tiny; "TAP to leap" on uncatchable throws; handler pets air.
- Agility: camera jumps 5-15 m when a fork opens/locks; fork view shrinks dog in haze; ghost decoy tunnel fills lower view after jump #3; leap rears up near-vertical; lab clips wing on bar-down; "Missed a pole" has no visible effect; only 2-3 weave poles visible.
