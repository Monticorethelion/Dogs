// 3D dog: model, rig, animation, petting reactions, growth. CONTRACT (other scenes code against this;
// keep signatures stable). PLACEHOLDER implementation until the dog piece replaces the body of this file.
//
//   import { createDog3D, ACTIONS } from '../dog3d/dog3d.js';
//   const d3 = createDog3D(dog, { now: game.now() });   // dog = save object from state.js
//   scene.add(d3.root);                                  // root sits on the ground; the dog faces local +Z
//
// Each frame:  d3.update(dt, game.now())   (re-checks growth stage, coat, accessory, dirt and rebuilds if needed)
// Movement is owned by the scene: move/rotate d3.root yourself and tell the dog how fast it is going:
//   d3.setSpeed(metresPerSecond)   blends idle -> walk -> trot -> gallop (legs never skate if you pass the real speed)
//   d3.setTurn(radPerSecond)       optional: body/spine leans into turns
// Behaviour:
//   d3.setAction(name, { loop = true, speed = 1, hold = false })  name in ACTIONS:
//      stand sit lie sleep beg roll belly jump eat drink shake spin playdead bow dig sniff scratch shakeoff paw
//      'roll','spin','jump','shakeoff','scratch' are one-shots (d3.actionDone becomes true; then returns to the base pose)
//   d3.action, d3.actionDone
//   d3.lookAt(worldVec3 | null)    head + eyes track a point (finger, toy, person, camera)
//   d3.setExpression(name)         happy neutral sad excited sleepy curious blissful
//   d3.setWag(0..1) d3.setPanting(0..1) d3.setDirty(0..1)
//   d3.pet(hit | null)             hit = { point: worldVec3, region } while a finger strokes the dog; null when it lifts.
//                                  The dog leans into the hand, closes its eyes, ears soften, tail goes, leg kicks on belly rubs.
//   d3.bark() d3.yawn() d3.sneeze() small overlay reactions (no sound: the scene plays audio)
// Picking:
//   d3.hitMeshes                   array to pass to gfx.pick(p, d3.hitMeshes)
//   d3.regionAt(intersection)      -> 'head' | 'chin' | 'ears' | 'back' | 'belly' | 'chest' | 'tail' | 'body'
// Anchors (world space, live): d3.anchor('head'|'mouth'|'nose'|'tail'|'back'|'collar'|'pawL'|'pawR', outVec3) -> outVec3
//   d3.holdItem(object3D | null)   attach a toy/ball/disc to the mouth
// Size: d3.height (shoulder height in metres, grows puppy -> adult, seniors stoop a little), d3.length
// d3.dispose()
//
// Scale: 1 unit = 1 m. Adult retriever ~0.58 m at the shoulder; a corgi puppy ~0.15 m.
import { THREE } from '../gfx/gfx.js';
import { growthOf, stageOf } from '../state.js';
import { BREEDS } from '../data/breeds.js';
import { coatOf } from '../dog/proportions.js';

export const ACTIONS = ['stand', 'sit', 'lie', 'sleep', 'beg', 'roll', 'belly', 'jump', 'eat', 'drink', 'shake', 'spin',
  'playdead', 'bow', 'dig', 'sniff', 'scratch', 'shakeoff', 'paw'];
export const EXPRESSIONS = ['happy', 'neutral', 'sad', 'excited', 'sleepy', 'curious', 'blissful'];

export function createDog3D(dog, { now = Date.now() } = {}) {
  const breed = BREEDS[dog.breed] || BREEDS.mutt;
  const g = growthOf(dog, now);
  const size = breed.size * (0.38 + 0.62 * g);
  const coat = coatOf(dog);
  const mat = new THREE.MeshStandardMaterial({ color: coat.base, roughness: 0.9 });
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.14 * size, 0.3 * size, 4, 12), mat);
  body.rotation.x = Math.PI / 2; body.position.y = 0.4 * size; body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14 * size, 16, 12), mat);
  head.position.set(0, 0.58 * size, 0.28 * size); head.castShadow = true;
  root.add(body, head);
  body.userData.region = 'back'; head.userData.region = 'head';
  const d3 = {
    root, dog, height: 0.55 * size, length: 0.6 * size, action: 'stand', actionDone: true, hitMeshes: [body, head],
    _speed: 0, _t: 0,
    update(dt) { this._t += dt; body.position.y = 0.4 * size + Math.abs(Math.sin(this._t * 10)) * 0.02 * Math.min(1, this._speed); },
    setSpeed(v) { this._speed = v; }, setTurn() {},
    setAction(n) { this.action = n; this.actionDone = true; },
    lookAt() {}, setExpression() {}, setWag() {}, setPanting() {}, setDirty() {}, pet() {}, bark() {}, yawn() {}, sneeze() {},
    regionAt(hit) { return hit && hit.object && hit.object.userData.region || 'body'; },
    anchor(name, out = new THREE.Vector3()) { return (name === 'tail' ? body : head).getWorldPosition(out); },
    holdItem() {},
    dispose() { body.geometry.dispose(); head.geometry.dispose(); mat.dispose(); },
  };
  return d3;
}
