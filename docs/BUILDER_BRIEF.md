# Builder brief (read fully before coding)

You are building one piece of **DogGame**, an original Android virtual-pet dog game. Several builders
work at the same time in the same folder, each on their own files. A separate, harsh critic will
screenshot your real output and score it against the genre benchmark (Nintendo's *Nintendogs*,
see `docs/reference-brief.md`). Aim to **beat** it: lifelike, endearing, tactile, juicy, polished.

## Hard rules
- Repo: `/home/user/Dogs`. The game is `game/` (HTML5 canvas, plain ES modules, no build step, no
  npm dependencies at runtime). Android packages `game/` as-is into a WebView.
- **Edit only the files your piece owns** (listed in your task). You may create new files under the
  folders your task names. If you need a change in a shared file, do not make it: describe it in your
  final report.
- Do **not** run git commands that change anything (no commit, stash, checkout, reset). The coordinator commits.
- **Originality**: no Nintendogs names, characters, commentators, art, music, UI layout or look. Our
  own warm, cute, hand-drawn-feeling style. Use our palette `PAL` and `font()` from `ui.js`.
- Touch-only game (no microphone). Portrait. Logical width `W = 540`; logical height `H` adapts to the
  phone (860..1240). **`H` is a live binding: read it at draw time, lay out bottom UI from `H`.**
  The bottom nav (`drawNav(ctx, sceneName)` from `nav.js`, height `NAV_H`) appears on main scenes.
- Everything is drawn procedurally on canvas (vector shapes, gradients). No external images
  unless you generate them yourself in code. Animate with `game.time` and `dt`; use easing,
  squash-and-stretch, particles (hearts, sparkles, bubbles, crumbs) to make it feel alive.
- Real time matters: needs decay with the real clock (`simulateTime` in `state.js`); use
  `game.now()` (not `Date.now()`) for anything clock-based so tests can fast-forward.
- Save state lives in `game.state` (schema in `state.js` `newGame` and `makeDog`). Mutate it and call
  `game.save()` after important changes. Keep save data JSON-serialisable. Add new fields defensively
  (`state.x ??= ...`) because old saves may lack them.

## Shared modules (read them first)
- `game/js/game.js` the `game` singleton: `game.go(scene, params)`, `game.state`, `game.time`, `game.now()`, `game.save()`.
- `game/js/state.js` save schema, `makeDog`, `stageOf`, `growthOf`, `ageLabel`, `moodOf`, `activeDog`, inventory helpers, `simHooks`.
- `game/js/config.js` `W`, `H`, stages, decay rates.
- `game/js/ui.js` `ui.button(ctx, {...})` (immediate mode: call every frame in `draw`), `ui.toast`, `ui.dialog`,
  `panel`, `text`, `wrapText`, `icon`, `needBar`, `PAL`, `font`.
- `game/js/dog/render.js` `drawDog(ctx, dog, opts)`, `dogHitTest`, `dogBounds`. Read the contract
  comment: poses, expressions, facing, lookAt, tailWag, dirty. The real renderer is being built in
  parallel; until then you will see a placeholder blob. Code against the contract, not the blob.
- `game/js/audio.js` `audio.play(name)` (sfx names listed there), `audio.music(track)`.
- `game/js/data/breeds.js`, `data/items.js`, `data/tricks.js` catalogs.
- Scene object shape: `{ enter(params), exit(), update(dt), draw(ctx), onDown(p), onMove(p), onUp(p), onBack() }`.
  Pointer `p` is in logical coords. Buttons drawn with `ui.button` swallow their taps automatically.

## Verify your work (required)
- `node --check` every file you touch.
- Screenshot real states with the harness and **look at the images**:
  `node tools/shot.mjs --url "index.html?demo=basic&scene=<scene>" --out /tmp/<piece>-1.png --script '<json steps>'`
  Steps: `{"tap":[x,y]}`, `{"drag":[[x,y],...]}`, `{"button":"id"}`, `{"wait":ms}`, `{"hours":N}`,
  `{"eval":"js with g = window.__game"}`, `{"shot":"/tmp/x.png"}`. It prints console errors: fix them all.
  Demo saves: `demo=basic` (3 dogs: corgi puppy, shiba young dog, lab adult), `demo=neglect`.
  `?fresh` starts a brand-new game.
- Put your screenshots in `/tmp/<piece>/` (not in the repo).

## Final report (your last message, under 300 words)
Files changed; features delivered; exact harness commands/URLs that show each feature (critics use
these); shared-file changes you need; known gaps.

## 3D (from v0.2): Three.js under the 2D UI
The game is moving to real 3D with Three.js (vendored at `game/vendor/three/three.module.min.js`, r187;
import `{ gfx, THREE }` from `game/js/gfx/gfx.js`, never import the vendor file directly). Read the contract
comments at the top of these files first:
- `game/js/gfx/gfx.js` WebGL canvas under the 2D canvas. `gfx.use({ scene, camera, update })` in `enter()`;
  `game.go()` clears it. `gfx.pick(p, meshes)`, `gfx.groundPoint(p)`, `gfx.toLogical(vec3)` map between logical
  touch points and the world. The 2D canvas stays on top for HUD/buttons/text: while 3D is active, do NOT paint an
  opaque full-screen background in `draw(ctx)`.
- `game/js/gfx/camera.js` `createCameraRig()` movable camera: 1-finger orbit, 2-finger pinch/pan, `focus()` tweens,
  `follow()`. Players must be able to move the camera in rooms (within sensible limits). Walks use a fixed, steady
  camera instead (Monti, Dec 16 and Dec 21); a drag on a walk starts free roam.
- `game/js/dog3d/dog3d.js` the 3D dog contract (`createDog3D`). Code against the contract, not the placeholder.
- Units: metres, Y up, dogs face local +Z. Keep the game logic (state.js, data/, economy, fostering rules,
  brains/timers) separate from rendering so a later engine change only swaps rendering.
- Look: original, warm, soft, toy-like and cosy (rounded forms, soft light, gentle colour), not a copy of anything.
  No external models or textures from the internet: build geometry procedurally in code (you may generate small
  textures on a canvas at runtime).
- Phone budget (mid-range Android WebView): per scene < 120k triangles, < 150 draw calls, one shadow-casting light
  with a <= 1024 shadow map, no post-processing passes. Reuse geometries/materials, dispose them in `exit()`.
  `?stats` style numbers are in `gfx.stats`. Headless screenshots are software-rendered and slow, so judge
  performance by the counts, not by headless fps.
- Harness: screenshots capture both canvases. Use `{"eval":"..."}` with `g.gfx` and your scene's debug helpers to
  orbit the camera, pet, etc. Wait >= 600 ms after loading a 3D scene before a shot.
