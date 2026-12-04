// Dog renderer. PLACEHOLDER: the dog-rendering piece replaces this with the real art.
// Contract (keep the signatures stable; other scenes rely on them):
//
// drawDog(ctx, dog, opts)
//   dog:  a dog object from state.js (uses breed, coat, birthAt, accessory, needs, etc.)
//   opts: { x, y,            // ground point under the dog's feet (logical px)
//           scale = 1,        // extra scale (1 = normal on-screen size in the home room)
//           facing = 1,       // 1 = facing right, -1 = facing left
//           view = 'side',    // 'side' | 'front' (front = facing the camera, used for petting close-ups)
//           pose = 'stand',   // stand | sit | lie | sleep | walk | run | beg | roll | belly | jump | eat | drink | shake | spin | playdead | bow | dig
//           t = 0,            // animation time in seconds (drive gaits, breathing, tail)
//           expression = 'happy', // happy | neutral | sad | excited | sleepy | curious | blissful
//           tailWag = 0.5,    // 0..1 wag intensity
//           lookAt = null,    // {x,y} point the head/eyes turn toward
//           dirty = 0,        // 0..1 dirt overlay
//           now = Date.now() }// clock used for growth (puppy/young/adult/senior proportions)
//
// dogHitTest(dog, opts, p) -> null | 'head' | 'chin' | 'ears' | 'back' | 'belly' | 'tail' | 'body'
//   Same opts as drawDog; p = {x,y}. Used for petting.
//
// dogBounds(dog, opts) -> { x, y, w, h } bounding box (logical px).
import { growthOf } from '../state.js';
import { BREEDS, defaultCoat } from '../data/breeds.js';

export function dogSize(dog, now) {
  const b = BREEDS[dog.breed] || BREEDS.mutt;
  const g = growthOf(dog, now);
  return 0.55 + 0.45 * g * b.size + 0.2 * (1 - g); // placeholder
}

export function dogBounds(dog, o) {
  const s = (o.scale || 1) * dogSize(dog, o.now || Date.now()) * 160;
  return { x: o.x - s * 0.6, y: o.y - s, w: s * 1.2, h: s };
}

export function drawDog(ctx, dog, o) {
  const coat = dog.coat || defaultCoat(dog.breed);
  const { x, y, w, h } = dogBounds(dog, o);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.beginPath(); ctx.ellipse(o.x, o.y, w * 0.45, 10, 0, 0, 7); ctx.fill();
  ctx.fillStyle = coat.base;
  const bob = Math.sin((o.t || 0) * 6) * 2;
  ctx.beginPath(); ctx.ellipse(o.x, y + h * 0.6 + bob, w * 0.4, h * 0.28, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(o.x + (o.facing || 1) * w * 0.3, y + h * 0.3 + bob, h * 0.25, 0, 7); ctx.fill();
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(o.x + (o.facing || 1) * w * 0.38, y + h * 0.27 + bob, 4, 0, 7); ctx.fill();
  ctx.restore();
}

export function dogHitTest(dog, o, p) {
  const b = dogBounds(dog, o);
  if (p.x < b.x || p.x > b.x + b.w || p.y < b.y || p.y > b.y + b.h) return null;
  return p.y < b.y + b.h * 0.45 ? 'head' : 'back';
}
