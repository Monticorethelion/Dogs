# Backlog

These are ideas, open questions and unbuilt plans. Nothing here is decided until Monti says so (see
[DECISIONS.md](DECISIONS.md)). Monti's rule is that nothing starts without a go.

## Open questions for Monti

The four questions from the Dec 19 cleanup (fix order, room camera, the auto-walk phone check and
the default branch) were settled on Dec 21; see [DECISIONS.md](DECISIONS.md).

## Waiting to be done

- **GitHub default branch.** Monti decided on Dec 21 to switch it to `main` and confirmed on Dec 22. Claude can't
  change repo settings, so Monti switches it in GitHub's settings. Until then it's the old 2D branch
  `claude/project-thread-jrjd50`.

- **New dog models (phone check).** They are in the whole game since Dec 23. Waiting on Monti: a look on a phone, at the
  shapes, the things dogs wear and the frame rate with several dogs.
- **Open question for Monti: remove the comparison screen and the old dog models?** They stay until Monti is happy with
  the new ones. The old models are also the fallback when a model file fails to load.

## Fix list still open (from Monti's Dec 5 list)

- Boxy open mouths (yawn, bark): parked by Monti on Dec 6 "as a smaller fix for later". The new dogs (Dec 23) have
  new mouths, so Monti may want to close this.

Done on Dec 22: bigger room (PR 11), dog vs furniture collisions (PR 12) and smoother animation (PR 14). Monti's
phone checks of all three are pending.

Done: jitter (Dec 5), grimace (Dec 6), tail clipping (Dec 6), walk camera and crossings (Dec 16), and auto-walk
with a steady camera (Dec 17, Monti checked it on a phone on Dec 21 and it feels good).

## 2D screens moved to 3D (done Dec 22)

Fostering (PR 16), shop (PR 17), and title and intro (PR 18) are all 3D now. Monti's phone checks of the Dec 22
builds are pending. The "Grew up!" popup is still 2D.

## Later, maybe

- Move to Unity "if it calls for it later" (Dec 4). It would run on Monti's PC through Remote Control, or through
  GameCI on GitHub.
- More fix loops on any piece still well below the critic benchmark (Monti's founding brief says more loops get
  offered after review).

## Critic leftovers by area (findings, not plans)

**Dog motion (jitter fix):** the rump barely sways with a happy wag, the shake-off is too muted, there are small
pops at the end of a spin and on the belly roll, and the landing squash is soft.

**Bigger room (Dec 22):** the middle of the floor can look bare with no rug set; a starter rug was offered.

**Collisions (Dec 22):** three big dogs still crowd each other at play, a forced chase can jam beside the table,
and corner fetches are about 2 s slower.

**Smoother animation (Dec 22):** hind legs crumple for about 0.2 s going belly-up, running paws slide a little
more, and the shake-off and jump landing are still abrupt.

**Fostering, shop, and title and intro in 3D (Dec 22):** special-needs gear doesn't show at home or on walks.
The last cuddle and the foster cards scored below their 2D versions. Knit patterns stretch on the chest, hats
perch, and the dog in the rug preview is small. The mouth on dark muzzles looks like a thin red line. The title
is crowded on short phones. Choosing a dog in the intro scored 5.5 against 6.5 for 2D; its main faults were
fixed afterwards but not rescored.

**New dogs' poses (Dec 23):** lying and sleeping were rebuilt after Monti's photos of real dogs, then again after Monti's pinned comments
(knees, haunches, shoulder bump, chin on a paw). Two blind critics gave the last version 5.5 and 6, and the one before 3.5 and 4 (pass mark 8, not
reached); these critics were stricter than the two before, who had given that earlier version 7. Hovering heads were lowered after that, not rescored.
Still marked down: the front leg under the chin bends like a tube, with no clear elbow or wrist; the back of the rump is cut off
straight on corgi and pug; the pug puppy's big head still presses into its leg; the dachshund's ears lie stiff; the pug's tail stands up asleep.
`posecheck.mjs` lists 73 of 1,920 looks: chins pressing a little into the front leg asleep, parts of a leg dipping into the floor for a moment while
rolling over, wide hips at seven months when sitting (up to 1.75 times the chest; dachshund most), and the poodle's topknot belly up. The other poses were last scored one round
earlier: begging 7 against 3, trotting 7 against 5. Still marked down there: a stiff back when begging.

**Belly-up legs (Dec 23):** the last critic gave 6.5 against 3.5 (pass mark 8, not reached). Still marked down: the front legs bend like a tube, with no
clear elbow or wrist corner (the same fault as asleep, it sits in the skin of the leg, not in the pose); both hind legs are held up rather than flopped, one hip
could roll further out; the corgi's and dachshund's short front legs read as stubs; the front legs reach up as a pair while rolling over; the back is straight, a real
dog curves sideways.

**Walk check, now and then (Dec 23):** in one full `walkcheck.mjs` run, two hands-off walks (AEHLHEA, ACFIHLHEA) got home with one planned
moment not played ("unresolved 1"). The same walks then passed 15 of 15 repeats, and the cause was not found.

**New dogs in the whole game (Dec 23, critic 7.5 for the dogs, 7 for worn items, 6 for consistency; the old game got 4, 3
and 4):** hats, the leash clip, muddy feet and knit hems were fixed after that score. Still open: small drawn portraits (the
dog chips at the top, the gallery) keep the old look; the far ear can look like a thin spike; the chin covers neckwear in some
foster cards; the husky shows thin dark slivers beside the muzzle and at the ears from some angles; the moon charm hangs at
the bandana's edge; tangles float for a moment when the dog moves its head; the dachshund's ears are large.

**New dog models, chest, front and side shapes (Dec 23, six critic rounds):** the bump in front is gone. The last critic gave
6.4 for the side and 6.1 for the front, against 4.9 and 4.2 for the shapes before (pass mark 8, not reached): husky, mixed
breed and beagle 7 from the side, pug 5.5. It gave the dachshund 5; its chest, and the corgi's, were rebuilt after that round
and not rescored. Still marked down: heads carried a little too far forward, a thick back of the neck, boxy rumps with pointed
hocks, front legs like columns, a narrow poodle, and old dogs that differ from adults mostly in face and tail.

**New dog models, the other eight breeds (Dec 22, three critic rounds, new against today's):** the averages were 6.2 against
3.6, 6.3 against 3.4 and 6.4 against 3.4 (pass mark 8, not reached). Last round: beagle 7.5, poodle 7, shiba 7, mixed breed
6.5, sheepdog 6.5, corgi 6, pug 5.5, dachshund 5. After that round the sleeping pose, shut eyes, the dachshund's ears and
gallop, and the pug's tail were changed; none of that was rescored. Still marked down: a visible line where the thigh meets
the ribs when lying down, a narrow lower jaw when happy, thin far ears on corgi and shiba puppies, the beagle's zigzag
saddle edge, a bright white patch behind the sheepdog's elbow when running, the back of its sleeping ear, and frayed fur
edges in close-ups of the poodle and sheepdog.

**New dog models, side profiles (Dec 22, PR 21, last critic 7 against 5.5 for the second pass; pass mark 8):** the hump and
the square puppies are fixed. By group: retriever puppy 7.5, husky puppy, adults of both breeds and moving poses 7, resting
poses 6.5. Still marked down: hind legs that lean back too far, front legs and hind paws of sleeping dogs that look stuck on,
a thick nape on older dogs, a thick retriever tail root, and a corner behind the skull of the retriever puppy. When
scratching, the belly behind the raised hind leg looks torn; it did before too. That fix to the scratching leg came after the
last round and was not rescored.

**New dog models (Dec 22, second pass: critics 6.4, 6.3, then 6.5, against 5.5, 4.8 and 5 for the first version):** what
the last critic still marked down: hind legs when sitting or lying (the thigh should be a bigger, rounder haunch), the open
mouth (the jaw reads as a drawer, dark patches at the corners, a flat tongue), closed eyelids that look stuck on, a tall
shoulder hump on sleeping adults, the husky puppy's cap like a helmet, and thin adult retriever silhouettes. After that
round the resting mouths, jaw width, senior eyes and the cap's edge were changed; none of that was rescored. The back leg
looks like a pipe when scratching. Hats, bows and knits haven't been fitted to the new shapes.

**Mouths:** open mouths look boxy (thin lip frame, flat interior, roof seam), the lower jaw is a slab side-on, the
panting tongue is too long on the pug and poodle puppy, and long muzzles show a flat red interior.

**Tails:** straight tails stick out like rods when sitting, lying or sleeping. The husky curl is short and faceted,
the shiba curl reads as a sideways hook, and curled tails barely wag. The mutt tail never curls, the collie tip is
a sharp white cone, and the lab wag looks like a windscreen wiper. Tail roots are faceted. There's an occasional
full dark-brown frame in screenshots, which needs investigating.

**Walks (after Dec 17):** interactive moments score 5.5 and are still rough. Hedges between the camera and the dog
turn see-through, which can look odd.

**Tricks:** the sign chip jumps from top to bottom on tall poses, and the camera re-zooms per trick. Play dead
buries the face in the mat while the body hovers. During roll over the legs vanish and the belly floats. The treat
and ring cover the dog's eye, and the beg guide runs through the face. Crawl and back up barely read because the
camera follows. "Woof!" is white on a pale fence, and a giant blurry fence post sits behind the head.

**Contests:**
- Manners: the score card covers the judge on a fail, the hall is flat-lit pink with a blob crowd, and Shake
  throws the head back.
- Results: about 0.5 s of empty hall before the podium, the YOU label lands on the dog's face, the handler blocks
  3rd place, and rival models are duplicated.
- Intro: the panel drops and the camera cuts in the first 2 frames, and the dog covers the speech bubble.
- Disc: no reach flag or landing ring when aiming, the disc is hard to see against the crowd, a hard cut from
  deliver to ready, the dog is tiny on long throws, "TAP to leap" shows on uncatchable throws, and the handler
  pets the air.
- Agility: the camera jumps 5 to 15 m at forks, a ghost decoy tunnel appears, the leap rears up near-vertical,
  "Missed a pole" has no visible effect, and only 2 or 3 weave poles are visible.

The full critic history is in [archive/](archive/).
