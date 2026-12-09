// Tricks. mastery 0..100 per dog in dog.tricks[id]. Known = mastery >= 50; reliable = 100.
// pose: renderer pose the dog performs. gesture: how the player cues it in training (touch-only game).
// minStage: earliest growth stage that can learn it. The training piece extends gestures/teaching.
// Teaching extras (training piece): lure = how the player coaxes the pose with a treat/finger
// (see training/teach.js), start = pose the dog starts the lesson in, coax = coaching line,
// LURE_TIPS (below) = one-line coaching tip per lure (compact UI once the player knows the ropes).
// Optional flavour: sound = SFX the dog makes when doing it (speak barks); act = extra movement layered on
// the pose by scenes that can animate it: 'lift' (rears up a little: high five), 'crawl' (shuffles forward
// on its belly), 'backup' (walks backwards). Contests can ignore both and just show `pose`.
export const TRICKS = {
  sit:      { name: 'Sit',       pose: 'sit',      gesture: 'swipe-down',  difficulty: 1, minStage: 'puppy',
              lure: 'above', start: 'stand', coax: 'Hold the treat at {name}\'s nose, then slowly lift it up over the head.' },
  down:     { name: 'Lie Down',  pose: 'lie',      gesture: 'swipe-down-long', difficulty: 1, minStage: 'puppy', requires: 'sit',
              lure: 'floor', start: 'sit', coax: '{name} is sitting. Bring the treat from the nose straight down to the floor.' },
  shake:    { name: 'Shake',     pose: 'shake',    gesture: 'tap-paw',     difficulty: 2, minStage: 'puppy', requires: 'sit',
              lure: 'paw', start: 'sit', coax: 'Gently press and hold the glowing front paw until {name} lifts it.' },
  spin:     { name: 'Spin',      pose: 'spin',     gesture: 'circle',      difficulty: 2, minStage: 'puppy',
              lure: 'orbit', start: 'stand', coax: 'Lead the treat in a big circle all the way around {name}.' },
  beg:      { name: 'Beg',       pose: 'beg',      gesture: 'swipe-up',    difficulty: 3, minStage: 'young', requires: 'sit',
              lure: 'high', start: 'sit', coax: 'From the sit, raise the treat high above {name}\'s head and hold it there.' },
  rollover: { name: 'Roll Over', pose: 'roll',     gesture: 'loop',        difficulty: 3, minStage: 'young', requires: 'down',
              lure: 'over', start: 'lie', coax: 'Start at the nose and sweep the treat over {name}\'s back to the other side.' },
  playdead: { name: 'Play Dead', pose: 'playdead', gesture: 'zigzag',      difficulty: 4, minStage: 'young', requires: 'down',
              lure: 'still', start: 'lie', coax: 'Rest the treat low by {name}\'s shoulder and keep perfectly still.' },
  bow:      { name: 'Take a Bow',pose: 'bow',      gesture: 'swipe-down-up', difficulty: 3, minStage: 'young',
              lure: 'floor', start: 'stand', coax: 'While {name} stands, dip the treat down to the floor between the front paws.' },
  jump:     { name: 'Jump',      pose: 'jump',     gesture: 'swipe-up-long', difficulty: 2, minStage: 'young',
              lure: 'flick', start: 'stand', coax: 'Hold the treat at {name}\'s nose, then flick it up high, fast!' },
  speak:    { name: 'Speak',     pose: 'stand',    gesture: 'swipe-right', difficulty: 1, minStage: 'puppy', sound: 'bark',
              lure: 'wiggle', start: 'stand', coax: 'Wiggle the treat side to side right in front of {name}\'s nose until {she} barks for it!' },
  highfive: { name: 'High Five', pose: 'shake',    gesture: 'check',       difficulty: 2, minStage: 'young', requires: 'shake', act: 'lift',
              lure: 'pawhigh', start: 'sit', coax: 'Hold the treat up at nose height and press the glowing spot until {name} paws at it.' },
  crawl:    { name: 'Crawl',     pose: 'lie',      gesture: 'wave',        difficulty: 3, minStage: 'young', requires: 'down', act: 'crawl',
              lure: 'drag', start: 'lie', coax: 'Keep the treat low at {name}\'s nose and slowly drag it forward along the grass.' },
  backup:   { name: 'Back Up',   pose: 'walk',     gesture: 'swipe-left',  difficulty: 3, minStage: 'young', act: 'backup',
              lure: 'push', start: 'stand', coax: 'Hold the treat at {name}\'s nose and gently push it back toward {his} chest.' },
};
// One-line tips per lure for the compact coach chip.
export const LURE_TIPS = {
  above: 'Lift the treat from the nose up over the head',
  high: 'Raise the treat high and hold it',
  floor: 'Bring the treat from the nose down to the floor',
  paw: 'Press and hold the glowing paw',
  pawhigh: 'Press and hold the glowing spot',
  orbit: 'Lead the treat in a big circle around',
  over: 'Sweep the treat from the nose over the back',
  still: 'Rest the treat by the shoulder, keep still',
  flick: 'Treat at the nose, then flick it up fast',
  wiggle: 'Wiggle the treat side to side at the nose',
  drag: 'Drag the treat slowly forward, low',
  push: 'Push the treat back toward the chest',
};
export const TRICK_IDS = Object.keys(TRICKS);

// Touch "signs" that name each trick (replaces voice commands). Shown on cards and hints.
export const GESTURES = {
  'swipe-down':      { name: 'Short swipe down',   tip: 'a short swipe down' },
  'swipe-down-long': { name: 'Long swipe down',    tip: 'a long swipe down, top to bottom' },
  'tap-paw':         { name: 'Tap the paw',        tip: 'a tap on the raised paw' },
  'circle':          { name: 'Circle',             tip: 'a circle' },
  'swipe-up':        { name: 'Short swipe up',     tip: 'a short swipe up' },
  'loop':            { name: 'Loop-the-loop',      tip: 'a line with a loop in the middle' },
  'zigzag':          { name: 'Zigzag',             tip: 'a zigzag, side to side' },
  'swipe-down-up':   { name: 'Down and up (V)',    tip: 'a V: swipe down, then back up' },
  'swipe-up-long':   { name: 'Long swipe up',      tip: 'a long swipe up, bottom to top' },
  'swipe-right':     { name: 'Swipe right',        tip: 'a short swipe to the right' },
  'swipe-left':      { name: 'Swipe left',         tip: 'a short swipe to the left' },
  'check':           { name: 'Tick',               tip: 'a tick mark' },
  'wave':            { name: 'Wavy line',          tip: 'a wavy line, left to right' },
};
// Which trick a drawn gesture asks for.
export const TRICK_BY_GESTURE = Object.fromEntries(Object.entries(TRICKS).map(([id, t]) => [t.gesture, id]));
