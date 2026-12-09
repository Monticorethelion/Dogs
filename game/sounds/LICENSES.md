# Sound licences

Only the dog barks and yips below are recordings. Every other sound and all music in DogGame is
synthesized live by the game's own code (js/audio/*.js) and is original.

## Where the recordings come from

Each clip was cut from the ESC-50 environmental sound dataset (K. J. Piczak, "ESC: Dataset for
Environmental Sound Classification", 2015; https://github.com/karolpiczak/ESC-50, file `LICENSE`,
section "101 - Dog"). ESC-50 lists the original Freesound upload, its author and its licence for every
clip. **We only used clips whose original recording is marked CC0** (Creative Commons Zero, public
domain dedication: https://creativecommons.org/publicdomain/zero/1.0/). Clips marked CC-BY were skipped.

The "dog" class belongs to ESC-50's ESC-10 subset, which ESC-50 releases as a compilation under CC BY 3.0
(https://creativecommons.org/licenses/by/3.0/). To honour that in full we credit the dataset and every
recordist here and in the game (Settings > Credits), even though the recordings themselves are CC0.

Processing: one bark cut from each 5-second ESC-50 clip, trimmed with a short fade in/out, DC removed,
peak-normalised, 70 Hz high-pass, resampled to 32 kHz mono and encoded as Ogg Vorbis (q4). In game the
clips are pitch/rate-shifted and EQ'd per dog. The same files are inlined in js/audio/dogsamples.js.
Total: 16 files, about 100 KB.

| File | Original recording | Source URL | Cut from | Licence |
|---|---|---|---|---|
| `dog/bark_s1.ogg` | rose_bark.wav by nfrae | https://www.freesound.org/people/nfrae/sounds/100032/ | ESC-50 clip `1-100032-A-0.wav` (2.20-2.60 s window) | CC0 |
| `dog/bark_s2.ogg` | LBS_FX DOG Small Alert Bark001.wav by LittleBigSounds | https://www.freesound.org/people/LittleBigSounds/sounds/163459/ | ESC-50 clip `3-163459-A-0.wav` (0.25-0.68 s window) | CC0 |
| `dog/bark_s3.ogg` | LBS_FX DOG Small Alert Bark001.wav by LittleBigSounds | https://www.freesound.org/people/LittleBigSounds/sounds/163459/ | ESC-50 clip `3-163459-A-0.wav` (0.68-1.10 s window) | CC0 |
| `dog/bark_s4.ogg` | one bark of a poodle dog by fabiopx | https://www.freesound.org/people/fabiopx/sounds/170015/ | ESC-50 clip `3-170015-A-0.wav` (1.20-1.60 s window) | CC0 |
| `dog/bark_m1.ogg` | Dog barking outside by magnus589 | https://www.freesound.org/people/magnus589/sounds/184575/ | ESC-50 clip `4-184575-A-0.wav` (0.22-0.60 s window) | CC0 |
| `dog/bark_m2.ogg` | Dog Barks.wav by UnderlinedDesigns | https://www.freesound.org/people/UnderlinedDesigns/sounds/191687/ | ESC-50 clip `4-191687-A-0.wav` (1.74-2.20 s window) | CC0 |
| `dog/bark_m3.ogg` | A dog barking (close recording) by felix.blume | https://www.freesound.org/people/felix.blume/sounds/199261/ | ESC-50 clip `4-199261-A-0.wav` (2.52-2.90 s window) | CC0 |
| `dog/bark_m4.ogg` | Dog Bark 4.wav by esperri | https://www.freesound.org/people/esperri/sounds/118964/ | ESC-50 clip `2-118964-A-0.wav` (0.10-0.42 s window) | CC0 |
| `dog/bark_l1.ogg` | DogBARKING.wav by ahill86 | https://www.freesound.org/people/ahill86/sounds/207124/ | ESC-50 clip `4-207124-A-0.wav` (2.82-3.20 s window) | CC0 |
| `dog/bark_l2.ogg` | FX_Dog Barking.wav by davidmenke | https://www.freesound.org/people/davidmenke/sounds/231762/ | ESC-50 clip `5-231762-A-0.wav` (0.00-0.33 s window) | CC0 |
| `dog/bark_l3.ogg` | Blaffende hond2.wav by zeshoog | https://www.freesound.org/people/zeshoog/sounds/59513/ | ESC-50 clip `1-59513-A-0.wav` (0.00-0.40 s window) | CC0 |
| `dog/bark_l4.ogg` | DogBARKING.wav by ahill86 | https://www.freesound.org/people/ahill86/sounds/207124/ | ESC-50 clip `4-207124-A-0.wav` (3.52-3.86 s window) | CC0 |
| `dog/yip1.ogg` | Dog bark2.wav by MisterTood | https://www.freesound.org/people/MisterTood/sounds/9032/ | ESC-50 clip `5-9032-A-0.wav` (0.00-0.30 s window) | CC0 |
| `dog/yip2.ogg` | Dog bark2.wav by MisterTood | https://www.freesound.org/people/MisterTood/sounds/9032/ | ESC-50 clip `5-9032-A-0.wav` (1.10-1.40 s window) | CC0 |
| `dog/yip3.ogg` | A dog barking (close recording) by felix.blume | https://www.freesound.org/people/felix.blume/sounds/199261/ | ESC-50 clip `4-199261-A-0.wav` (0.05-0.24 s window) | CC0 |
| `dog/yip4.ogg` | Chihuahua Barks by Mewsel | https://www.freesound.org/people/Mewsel/sounds/208030/ | ESC-50 clip `5-208030-A-0.wav` (2.00-2.45 s window) | CC0 |

Fetched from https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/ (Dec 2026). Licence
per clip verified against https://raw.githubusercontent.com/karolpiczak/ESC-50/master/LICENSE.

## Fonts

See ../fonts/OFL-Nunito.txt and ../fonts/OFL-Baloo2.txt (SIL Open Font License 1.1).
