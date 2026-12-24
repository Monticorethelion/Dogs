# Decisions

These are only things Monti clearly decided. Proposals Monti didn't clearly approve are in [BACKLOG.md](BACKLOG.md).
Dates are in UTC. Quotes are Monti's own words.

| Date | Decision | Why |
|---|---|---|
| 2026-12-04 | Build DogGame as an original Android dog game with Nintendogs as the gameplay benchmark, plus growing up and fostering: "You are fostering the dogs you get. You get to choose when they move on to their forever homes or keep them for yourself." | Monti's founding brief. |
| 2026-12-04 | Process: "Break the work into small pieces and fan out sub-agents", with "a separate critic sub-agent" per piece that compares blind against Nintendogs. "The critic must be harsh and never grade its own build." "Max loops at first is 3. Critic scores will be reviewed and additional loops offered if well below score benchmarks." | Monti's founding brief. |
| 2026-12-04 | "Make sure we can update the game without having to uninstall/reinstall every time as well as keep running saves." | Monti's request. It's implemented as a fixed app id, one signing key, rising versionCode and save migrations. |
| 2026-12-04 | Engine: plain JavaScript and canvas in an Android WebView shell, no third-party engine. | The cloud build machine can't install Unity or the Android SDK. GitHub Actions builds the APK. Monti asked to be told the engine, and was. |
| 2026-12-04 | Stop the 2D fix loops and play the APK first (picked "Stop here" on the loop card). | The 2D scores were 6 to 8, and a 3D move was already planned. |
| 2026-12-04 | Go 3D in steps: "Start with Three.js and work into unity if it calls for it later." Then on 12-04: "Let's move into 3D". | Monti wanted to try a 3D engine. Three.js keeps the existing game logic and saves. |
| 2026-12-05 | For 3D: "fix loop 3 then rescore and pause again." This became the pattern: one loop, fresh critics, then pause for Monti. | Monti wants to check each step. |
| 2026-12-05 | Logged the 3D fix list (jitter, tail clipping, room-item collisions, bigger room, smoothing pass, alongside grimace and walk camera). "No actions right now except to log these as future fixes." | Phone testing. "Slowing down the animations might have a good effect on the spazzy-ness." |
| 2026-12-05 | "Let's do only step one for now. I'll check it before we move on to others." (jitter fix) | One fix at a time, each checked by Monti. |
| 2026-12-06 | Grimace fix next ("Please do"). | Next on the list. |
| 2026-12-06 | "Start on tail. We'll leave the mouth as a smaller fix for later while we get through the bigger ones" | Bigger fixes first. |
| 2026-12-07 | Move the 2D screens to 3D next, with a plan first: "Let's do tricks first. Then stop so I can verify" | Monti chose the screens ahead of the rest of the fix list. |
| 2026-12-08 | "Move on to contests" | Tricks checked. |
| 2026-12-09 | "Merge it with the 3d on top like recommended" (PR 1, then PR 2 into main). | Make main the official copy. |
| 2026-12-10 | Reduce Actions storage: delete old APK artifacts (keep the latest) and make artifacts expire sooner ("Yes please"). PR 3 (7-day expiry) was merged 2026-12-19 ("merge PR3"). | The account's artifact storage quota was full, so builds failed at upload. |
| 2026-12-11 | APK delivery: "After a change is merged and its Android build passes on GitHub, run this on my PC (ZDesktop) through Remote Control: schtasks /run /tn \"Game APK sync\" ... Don't copy APKs by hand." Add a game by adding a line to `games.json`. Monti wanted "no timers, just triggered after changes are made." | APKs land in OneDrive Game Files automatically. |
| 2026-12-16 | Walks: "Please fix both and ensure crosswalks are available in intersection points." (the street you could get stuck on, and the walk camera) | It was frustrating to be stranded across a road with no crossing. |
| 2026-12-16 | Shop slowness fix: "Please go ahead" (cache greyed item art instead of filtering every frame, PR 5). | Phones ran hot in the shop. |
| 2026-12-16 | Walks: "the path you select is followed be default ... camera generally in a fixed location except for when interactive things appear. Zooming out slightly during intersections ... Still want free roam ability ... Interactions should time out after some time if nothing is chosen and then move on along the path." | The camera was still rough and pulled you off line. |
| 2026-12-17 | Merge the auto-walk and steady camera and sync the APK (picked "Merge and sync APK"). | Done in PR 7. |
| 2026-12-19 | "Don't start making game changes at this moment, just document cleanup." | This docs cleanup. |
| 2026-12-20 | Bath: "The controls for rinsing is hard to understand and control. The others work fine. Let's fix that first." | Rinsing was hard to aim. |
| 2026-12-20 | "Slow down how quickly the dogs get dirty and lose trust. I feel like checking once a day is super punishing. You lose all trust so fast. I think like 4 days makes more sense. Slow down how quickly the get dirty too." | A daily check-in still left dogs hiding and losing trust. |
| 2026-12-20 | Keep fun draining in about a day: "Fun is fine". Merge PR 9: "Merge". | Fun doesn't cost trust. |
| 2026-12-21 | Fix order: room size comes before collisions. | So collisions are fixed only once, in the final room. No fix starts until Monti says go. |
| 2026-12-21 | Home room camera: keep the drag camera in rooms, with the fixed camera on walks only. | The Dec 16 fixed-camera ask was about walks. |
| 2026-12-21 | Dec 17 auto-walk phone check: it feels good. Taken off the open list. | Monti checked it on their phone. |
| 2026-12-21 | Switch GitHub's default branch to main. Confirmed on 2026-12-22: "Go for both". Monti makes the switch in GitHub's settings, since Claude can't change repo settings. | The front page still shows the old 2D branch. |
| 2026-12-21 | Make all four suggested doc edits: README update for the 3D game, builder brief camera line (rooms only), critic brief free-roam note, reference brief senior stage. | Bring the README and briefs in line with the game as it is now. |
| 2026-12-22 | Finish the 3D fixes in order (bigger room, dog vs furniture collisions, smoother animation): "Start with that then move to 2d screen upgrades". Boxy mouths stay parked. | The go-ahead for the fix list settled on Dec 21. |
| 2026-12-22 | "Keep the upgrades moving please": don't pause for a phone check between upgrades; phone feedback gets folded in as it arrives. Each merge is still Monti's call. | Keep momentum. |
| 2026-12-22 | Merge the bigger room (PR 11), the furniture fix (PR 12) and smoother animations (PR 14), each picked "Merge and send APK". | Critic scores old to new: room 5 to 7, collisions 3.5 to 7.5, animation 4.5 to 7. |
| 2026-12-22 | Merge fostering in 3D (PR 16), the shop in 3D (PR 17) and the title and intro in 3D (PR 18), each with Monti's OK. | The Dec 22 go-ahead for the 2D screens. Critic scores, 3D against 2D: fostering 6.5 to 7 vs 6.5, shop 7.5 vs 6.5, title and intro 6.5 vs 6. |
| 2026-12-22 | Dog models: "I want them to be fully re-thought from the ground up. Let's make them perfect. Research and plan first, then once I give the go ahead, we will build". Monti then picked "Natural, storybook charm" and approved a master dog, the husky and the retriever (puppy and adult), and a phone test screen with old next to new. The other eight breeds wait for Monti's yes after the phone check. | A fresh start for the dogs' look. The build began once the title and intro were in 3D. |
| 2026-12-22 | Merge the new husky and retriever test screen (PR 19) and send the APK. Then: "Let's do another pass on the two dogs to push them higher in score. Run on high effort". | The first version scored 6.5 against a pass mark of 8. |
| 2026-12-22 | Merge the second pass (PR 20) and send the APK. After a phone check: "Puppy bodies look very square from the side and ask the rest dogs had a pretty serious neck hump on their back. Not sure that's the best look. Let's take a fresh look at those and try to get profiles to look more like dogs". | The side outlines come first; the other eight breeds still wait for Monti's phone check. |
| 2026-12-22 | Dog profiles (PR 21): "Another pass first". "Let's push into a success. Don't limit the loops". "If two loops in a row do not get any increases, then first try to figure out what the problem is before moving on again". Later: "Do one final round then show the results if no improvements. If this round brings an improvement then keep trying an additional time. With the same rules. Plus score go again. Same or worse stop so I can see". | The usual limit of three critic rounds was lifted for this work only. |
| 2026-12-22 | After the phone check of PR 21: "Side views look decent. I got 120 frames during run animation. Let's get the rest of the dogs animation upgrades". | The other eight breeds get the same new models and movement as the husky and retriever, on the test screen. |
| 2026-12-22 | Bath: "The dogs stay in the tub when you dry them off which seems weird. Can we update that to take them out after rinse is completed?" | Drying in the tub looked odd. |
| 2026-12-22 | Merge the other eight new dogs (PR 24) and send the APK: picked "Merge and send APK". | All ten breeds are on the test screen. |
| 2026-12-22 | New dogs, before anything else: "let's do a pass over all of the dogs first. pay special attention to the bump on their chest as i think this is where some of the weirdness of the models comes in. It looks fine on younger dogs, but older dogs start becoming very blimp-like in the front. See the attached picture where there is actually no bump in front. Corgi's have a slight roundness, but it doesnt come in at the neck." Then: "let's make it a few passes for each. Really hone in on the profiles/shapes for front view and side views. What we have is a good base, but needs some tweaking in areas (some more serious than others". | The shapes come before moving the new dogs into the whole game. |
| 2026-12-23 | Merge the reshaped dogs (PR 31) and send the APK: picked "Merge and send APK". | The chest, front and side pass Monti asked for. |
| 2026-12-23 | Merge seven of Remorce's eight pull requests (PR 32) and send the APK: "Merge it!" | The simpler Contests page stayed out at that point. |
| 2026-12-23 | New dogs in the whole game: "Let's get them in". | They replace the old dogs everywhere, starting with fitting hats, bows and knits. |
| 2026-12-23 | Merge the new dogs into the whole game (PR 33) and send the APK: picked "Merge and send APK". | All scenes use them from then on. |
| 2026-12-23 | Remorce's second round, PRs 34 and 29, together as PR 36, with the APK: picked "Merge both". | "They look good to me but check them over". |
| 2026-12-23 | New dogs' poses: "Poses look a bit weird. Laying down makes their back ends wide. Upside down their paws and legs look bent in a bad way. Pretty standard across all breeds". Then: "We're losing some dog parts to certain poses too". | Seen on the phone, on the "Compare new and old dogs" screen. |
| 2026-12-23 | Lying and sleeping, with three photos of real dogs: "Laying down still looks like everything is squished out like a water balloon. The paw fixes look okay and the sleeping on paw looks better but still clipping. See reference images for what it should look like. Hind legs tucked in tight to the body." | The photos show a level back, hips up on the folded legs, and a sleeping dog's head between its front paws. |
| 2026-12-23 | Comments pinned on the new pictures. Knees lying down: "very sharp knees. not indicative of dog anatomy", "sharp". From above: retriever and beagle "this looks good", dachshund "square, but the right direction, still need to slim this". Asleep: "I liked the previous laydown pose for the front legs more, just needs to not swallow the paw they lay on", and about the shoulders "bump?", "yeah, big bump on top now". | So a sleeping dog rests its chin on a front paw (this replaces "between its front paws" above). |
| 2026-12-23 | Merge the new poses (PR 35) and send the APK: picked "Merge and send APK". | Lying, sleeping, belly up, begging and lifted paws for all ten breeds. |
| 2026-12-23 | Belly up, with four phone screenshots: "Let's are broken in this pose." (the legs), then two photos of real dogs on their backs. | The photos show knees fallen open, hind feet trailing toward the tail, and front paws folded over the chest. |
| 2026-12-24 | Petting: "The dogs flip to readily and I didn't even get the progression of pet first, then they decide they want to flip over for belly rubs. Almost painfully fast flip." | A tap on a dog that was walking to its water flipped it over. |
| 2026-12-24 | Petting a dog that is on its way somewhere: "Maybe they stay standing And let you pet them upright, but then they continue to their goal." Monti confirmed with "That's right." that this goes for any goal, such as food or a toy. | "He flipped over really fast and kept drifting to the water bowl upside-down." |

## Engineering rules learnt along the way

These are not Monti's decisions. They're kept because breaking them caused real bugs.

- Never use `ctx.filter` in per-frame draws. It made the shop run 50 times slower. Cache the filtered art once.
- In the headless harness, step `update(dt)` at 1/15 s, never with `timeScale = 0`.
