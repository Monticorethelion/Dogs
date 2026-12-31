# DogGame: start here

DogGame is an original dog-raising game for Android phones. You foster dogs, care for them, watch them grow
from puppy to senior, teach tricks, go on walks and enter contests, and you choose when each foster goes to a
forever home or stays with you. Nintendo's *Nintendogs* is the gameplay benchmark only. We don't copy its name,
art, music or look.

## Where it stands (Dec 30, 2026)

- **3D on main:** every screen: the dog, home, walks, tricks, contests, fostering, the shop, and the title and
  intro. Only the "Grew up!" popup is still 2D.
- **Latest changes (Dec 22):** fostering (PR 16), the shop (PR 17) and the title and intro (PR 18) moved to 3D.
- **Also Dec 22:** a bigger home room (PR 11), dogs walk around furniture and each other (PR 12),
  the dog hops out of the tub after the rinse (PR 13), and smoother animations (PR 14). Monti's phone checks
  are pending.
- **Remorce's pull requests (Dec 23):** seven of eight from an outside contributor, combined in one pull request: dogs
  stay out of walls, progress is kept safe, bigger text, screen reader support, a button on every dead end, gesture tips,
  a How to play guide, undo for a restore or reset, and a Last walk button. Checked in a browser, not on a phone yet.
  Merged Dec 23 (PR 32).
- **Remorce's second round (Dec 23):** PR 34 fixes undo losing the real game after two resets or restores, trust dropping
  all at once after about four days away, touches and toys that got stuck, and Manners misjudging a dog's own signs. PR 29,
  the simpler Contests page, was updated to today's game. Checked together in a browser, not on a phone yet.
  Merged Dec 23 (PR 36).
- **Remorce's third round (Dec 23):** PR 37 fixes the game's time after a phone clock that ran ahead is put right, repeated
  "Families want to meet" letters, one family taking two dogs, the order of the mail, wrong photo labels in growth letters, and
  "Sold out!" over a deal nobody bought. One addition of ours: a clock that is wrong only for a moment no longer ages a young dog.
- **Remorce's fourth round (Dec 30, waiting for Monti's OK to merge):** PR 42 makes walks lighter for the phone and takes out about 3,100
  lines nothing used any more. PR 40 fixes dogs starving after the phone's clock was put back twice, the stutter near other dogs, a treat or
  meal lost when it was called off, letters that never came on busy days, a second finger spoiling a Manners sign, and pages that
  didn't fit small screens. Both together, meeting another dog on a walk went from about 43 ms of work per step to about 2 (desktop browser,
  drawing not counted). PR 42 on its own gave exactly the same picture as before in 113 compared screenshots. Not on a phone yet.
- **New dog models, in the whole game (Dec 23):** Monti said "Let's get them in". Every scene now uses the ten sculpted
  breeds, with collars, bandanas, bows, knits, hats and foster gear refitted to them. Settings, "Compare new and old dogs",
  shows them side by side. A critic who was not told which was which scored the old game 4, 3 and 4 (dogs, worn items,
  consistency) and the new one 7.5, 7 and 6. How they got here: the husky and retriever came first (PR 19). Their second
  pass (PR 20) scored 6.4, 6.3 and 6.5 from three fresh critics, who gave the first version 5.5, 4.8 and 5 beside it (pass mark 8, not reached).
  Monti then checked them on a phone: puppies square from the side, a neck hump on the rest. The outlines were reshaped;
  then went through many more critic rounds at Monti's request (PR 21). The last fresh critic gave the side profiles 7,
  against 5.5 for the second pass (pass mark 8, not reached). Two rounds in a row stayed at 7, so Monti's stop rule applied.
  Monti's phone check: "Side views look decent. I got 120 frames during run animation." The other eight breeds followed, in
  three critic rounds: 6.4 on average in the last one, against 3.4 for today's dogs (PR 24, merged Dec 22).
  On Dec 23 Monti asked for a pass over all ten first, about the bump on the chest and the front and side shapes. Six
  critic rounds later the best round gave 6.8 for the side and 6.7 for the front (5 and 4.8 for the shapes before), the last,
  stricter one 6.4 and 6.1 (4.9 and 4.2 before). Pass mark 8, not reached. Merged Dec 23 (PR 31).
  The whole-game switch was merged Dec 23 (PR 33).
- **Petting and belly rubs (Dec 24, not on a phone yet):** Monti's dog was walking to its water when a tap flipped it over, and it drifted to
  the bowl upside down. Now a touch never flips a dog: it is petted upright first, asks for a belly rub after roughly 4 to 12 seconds of petting,
  lies down and rolls over in about 2 seconds. A dog on its way to water, food, bed or a toy stands still for its pets, then goes on.
- **Belly-up legs (Dec 23, merged as PR 39):** after PR 35 Monti's phone still showed broken legs belly up, and Monti sent two
  photos of real dogs on their backs. The legs were rebuilt after them for all ten breeds: knees fallen open, hind feet trailing toward the tail,
  elbows folded and paws flopped over the chest. Rolling over and playing dead got the same legs, a puppy's back now rests on the floor, and claws
  stay on a folded paw. Three blind critics in a row gave it 6, 6.5 and 6.5, and the version before 4.5, 3.5 and 3.5 (pass mark 8, not reached).
- **New dogs' poses (Dec 23, merged as PR 35):** Monti's phone check found wide back ends when lying down, badly bent
  legs belly up, and parts that went missing. Lying, sleeping, belly up, begging and every lifted paw were redone for all ten breeds.
  Before merging, Monti sent photos of real dogs ("Hind legs tucked in tight to the body"), so lying and sleeping were rebuilt after them:
  level back, thighs upright against the flank, head between the paws asleep. Monti then marked up the pictures (sharp knees, a square
  dachshund, a bump on sleeping backs, and the earlier front legs asleep were nicer), so a third pass rounded the knees, slimmed the
  haunches, took the bump out and laid the sleeping chin on top of a paw. Two new critics gave that 5.5 and 6 (3.5 and 4 for the version
  before; pass mark 8, not reached).
- **Before that (Dec 20, PR 9):** easier bath rinsing (the water lands under your finger), and hunger,
  thirst, dirt and trust loss slowed so a check-in about every 4 days is enough.
- **Earlier:** auto-walk (Dec 17). Once you draw a route, you walk it on your own with a steady camera. A
  drag starts free roam, and choices nobody answers time out. Monti checked it on a phone on Dec 21, and it
  feels good.
- **Last critic scores** (1 to 10, where 7 is on par with the reference): auto-walk 6, walk camera 7 (interactive
  moments 5.5), tricks 7, contests 6 to 6.5, dog motion 7, mouths 6, tails 5.5. Dec 22: bigger room 7,
  collisions 7.5, smoother animation 7, fostering 6.5 to 7 (2D was 6.5), shop 7.5 (2D 6.5), title and intro 6.5
  (2D 6). See [archive/scores-3d.md](archive/scores-3d.md)
  for the history. The Dec 16 and 17 walk scores live only in this file and in [DECISIONS](DECISIONS.md).

## Next 3 steps (suggested, waiting on Monti's pick)

1. Monti checks the Dec 22 builds on a phone (room, furniture, animation, bath, fostering, shop, title and intro).
2. Monti switches GitHub's default branch to main in GitHub's settings (confirmed Dec 22; Claude can't change it).
3. Monti plays with the new dogs on a phone: a walk, a hat or knit from the shop, and the frame rate at home with several
   dogs. If all is well, the comparison screen and the old models can go. See [BACKLOG](BACKLOG.md).

## Links

- [DESIGN.md](DESIGN.md): how the game and its build work now.
- [DECISIONS.md](DECISIONS.md): what Monti decided, when and why.
- [BACKLOG.md](BACKLOG.md): open fixes, critic leftovers, open questions and unbuilt plans.
- [reference-brief.md](reference-brief.md): the Nintendogs benchmark and our required differences.
- [BUILDER_BRIEF.md](BUILDER_BRIEF.md) and [CRITIC_BRIEF.md](CRITIC_BRIEF.md): instructions handed to builder and
  critic agents.
- [archive/](archive/): old critic score tables and the Dec 5 to Dec 8 fix list.
- [../README.md](../README.md): repo layout and how to build.
- Critic screenshots: the `3d-preview/` folder in the Claude project's files (not in this repo).
