# DogGame: start here

DogGame is an original dog-raising game for Android phones. You foster dogs, care for them, watch them grow
from puppy to senior, teach tricks, go on walks and enter contests, and you choose when each foster goes to a
forever home or stays with you. Nintendo's *Nintendogs* is the gameplay benchmark only. We don't copy its name,
art, music or look.

## Where it stands (Dec 22, 2026)

- **3D on main:** the dog, home, walks, tricks and contests.
- **Still 2D:** the shop, fostering, and the title and intro screens.
- **Latest changes (Dec 22):** a bigger home room (PR 11), dogs walk around furniture and each other (PR 12),
  the dog hops out of the tub after the rinse (PR 13), and smoother animations (PR 14). Monti's phone checks
  are pending.
- **Before that (Dec 20, PR 9):** easier bath rinsing (the water lands under your finger), and hunger,
  thirst, dirt and trust loss slowed so a check-in about every 4 days is enough.
- **Earlier:** auto-walk (Dec 17). Once you draw a route, you walk it on your own with a steady camera. A
  drag starts free roam, and choices nobody answers time out. Monti checked it on a phone on Dec 21, and it
  feels good.
- **Last critic scores** (1 to 10, where 7 is on par with the reference): auto-walk 6, walk camera 7 (interactive
  moments 5.5), tricks 7, contests 6 to 6.5, dog motion 7, mouths 6, tails 5.5. Dec 22: bigger room 7,
  collisions 7.5, smoother animation 7. See [archive/scores-3d.md](archive/scores-3d.md)
  for the history. The Dec 16 and 17 walk scores live only in this file and in [DECISIONS](DECISIONS.md).

## Next 3 steps (Monti said go on Dec 22)

1. Move fostering to 3D (in progress).
2. Move the shop and the title and intro screens to 3D (no order given).
3. Monti switches GitHub's default branch to main in GitHub's settings (confirmed Dec 22; Claude can't change it).

Phone checks of the Dec 22 fixes get folded in as they arrive. See [BACKLOG](BACKLOG.md).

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
