// Tricks. mastery 0..100 per dog in dog.tricks[id]. Known = mastery >= 50; reliable = 100.
// pose: renderer pose the dog performs. gesture: how the player cues it in training (touch-only game).
// minStage: earliest growth stage that can learn it. The training piece extends gestures/teaching.
export const TRICKS = {
  sit:      { name: 'Sit',       pose: 'sit',      gesture: 'swipe-down',  difficulty: 1, minStage: 'puppy' },
  down:     { name: 'Lie Down',  pose: 'lie',      gesture: 'swipe-down-long', difficulty: 1, minStage: 'puppy', requires: 'sit' },
  shake:    { name: 'Shake',     pose: 'shake',    gesture: 'tap-paw',     difficulty: 2, minStage: 'puppy', requires: 'sit' },
  spin:     { name: 'Spin',      pose: 'spin',     gesture: 'circle',      difficulty: 2, minStage: 'puppy' },
  beg:      { name: 'Beg',       pose: 'beg',      gesture: 'swipe-up',    difficulty: 3, minStage: 'young', requires: 'sit' },
  rollover: { name: 'Roll Over', pose: 'roll',     gesture: 'loop',        difficulty: 3, minStage: 'young', requires: 'down' },
  playdead: { name: 'Play Dead', pose: 'playdead', gesture: 'zigzag',      difficulty: 4, minStage: 'young', requires: 'down' },
  bow:      { name: 'Take a Bow',pose: 'bow',      gesture: 'swipe-down-up', difficulty: 3, minStage: 'young' },
  jump:     { name: 'Jump',      pose: 'jump',     gesture: 'swipe-up-long', difficulty: 2, minStage: 'young' },
};
export const TRICK_IDS = Object.keys(TRICKS);
