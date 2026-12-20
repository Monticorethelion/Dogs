# Backlog

These are ideas, open questions and unbuilt plans. Nothing here is decided until Monti says so (see
[DECISIONS.md](DECISIONS.md)). Monti's rule is that nothing starts without a go.

## Open questions for Monti

1. **Order of the remaining fixes.** On Dec 5, Monti listed collisions before a bigger room. Claude proposed the
   order jitter, grimace, tail, room size, collisions, walk camera, smoothing, then the 2D screens. Monti replied
   "Let's do only step one for now", which is not a clear yes to the whole order. Claude recommends room size
   first, so collisions are fixed only once, in the final room.
2. **Room camera.** Walks now use a fixed camera, per Monti's Dec 16 message. Should the home room keep the free,
   draggable camera? Claude recommends yes, since that ask was about walks. The builder brief still says players
   can move the camera in rooms and walks.
3. **Phone check of the Dec 17 auto-walk APK.** Monti's verdict is pending.
4. **Fun drain.** Hunger, thirst and dirt now last about 4 days (Dec 20), but fun still empties in about a day.
   Fun doesn't cost trust, so it was left alone. Slow it too?
5. **GitHub default branch.** It's still the old 2D branch `claude/project-thread-jrjd50`, not `main`, so the
   repo's front page shows the Dec 4 code. Switch it to main?

## Fix list still open (from Monti's Dec 5 list)

- Bigger room: "scaling up the floor and walls and some minor tweaks to details to make them fit is all that is
  needed there."
- Dog vs room item collisions.
- General animation smoothing pass ("try to smooth out animations in general").
- Boxy open mouths (yawn, bark): parked by Monti on Dec 6 "as a smaller fix for later".

Done: jitter (Dec 5), grimace (Dec 6), tail clipping (Dec 6), walk camera and crossings (Dec 16), and auto-walk
with a steady camera (Dec 17).

## Remaining 2D screens to move to 3D (proposed, not approved)

Fostering, shop, and title and intro. Claude suggested fostering next on Dec 8. Monti hasn't picked one.

## Later, maybe

- Move to Unity "if it calls for it later" (Dec 4). It would run on Monti's PC through Remote Control, or through
  GameCI on GitHub.
- More fix loops on any piece still well below the critic benchmark (Monti's founding brief says more loops get
  offered after review).

## Critic leftovers by area (findings, not plans)

**Dog motion (jitter fix):** the rump barely sways with a happy wag, the shake-off is too muted, there are small
pops at the end of a spin and on the belly roll, and the landing squash is soft.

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
