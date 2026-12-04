// Tricks. mastery 0..100 per dog in dog.tricks[id]. Known = mastery >= 50; reliable = 100.
// pose: renderer pose the dog performs. gesture: how the player cues it in training (touch-only game).
// minStage: earliest growth stage that can learn it. The training piece extends gestures/teaching.
// Teaching extras (training piece): lure = how the player coaxes the pose with a treat/finger
// (see training/teach.js), start = pose the dog starts the lesson in, coax = coaching line.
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
};
// Which trick a drawn gesture asks for.
export const TRICK_BY_GESTURE = Object.fromEntries(Object.entries(TRICKS).map(([id, t]) => [t.gesture, id]));
