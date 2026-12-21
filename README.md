# DogGame

An original virtual-pet dog game for Android: foster dogs, care for them, watch them grow up,
teach tricks, go on walks, enter contests, and decide when each foster moves to a forever home
or stays with you.

**New here? Read [docs/START_HERE.md](docs/START_HERE.md)** for the current status, next steps and links.

- `game/` the game (HTML5 canvas, plain ES modules, no build step). Open `game/index.html` via any static server.
  The home, walks, tricks and contests are 3D, using Three.js (vendored in `game/vendor/three/`) on a WebGL
  canvas under the 2D canvas, which stays on top for the HUD, buttons and text. The shop, fostering, and the
  title and intro screens are still 2D.
- `android/` thin Android WebView shell that packages `game/` as app assets.
- `tools/` dev and test tools:
  - `shot.mjs` Playwright screenshot harness used for development and critic reviews.
  - `walkcheck.mjs` street and route checks, which prove no walk can strand you.
  - `walkcam.mjs`, `camprobe.mjs`, `steadycam.mjs` walk camera probes, with `walkcam_sum.py` and
    `camprobe_sum.py` to summarise their output.
- `docs/` START_HERE, DESIGN, DECISIONS, BACKLOG, the builder, critic and reference briefs, and `archive/`.

Build the APK: `cd android && ./gradlew assembleDebug` (needs the Android SDK), or download the
`DogGame-debug-apk` artifact from the GitHub Actions run. Updates install over the old app and keep saves.

APK delivery: after a change is merged and main's Android build passes, the "Game APK sync" task on Monti's PC
copies the newest APK into the Game Files folder. See [docs/DESIGN.md](docs/DESIGN.md).

Dev URLs: `index.html?demo=basic&scene=home` loads a demo save; `?fresh` starts a new game.
