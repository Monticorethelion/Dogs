# DogGame

An original virtual-pet dog game for Android: foster dogs, care for them, watch them grow up,
teach tricks, go on walks, enter contests, and decide when each foster moves to a forever home
or stays with you.

- `game/` the game (HTML5 canvas, plain ES modules, no build step). Open `game/index.html` via any static server.
- `android/` thin Android WebView shell that packages `game/` as app assets.
- `tools/shot.mjs` Playwright screenshot harness used for development and critic reviews.
- `docs/` design notes and critic reports.

Build the APK: `cd android && ./gradlew assembleDebug` (needs the Android SDK), or download the
`DogGame-debug-apk` artifact from the GitHub Actions run.

Dev URLs: `index.html?demo=basic&scene=home` loads a demo save; `?fresh` starts a new game.
