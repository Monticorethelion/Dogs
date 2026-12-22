// 3D models of every item in data/items.js, for the shop shelves, the bag, the swap cart and the product stage.
//   itemMesh(id)     -> THREE.Group standing on y = 0, centred on x / z, front to +z, largest side 1 unit.
//                       1 to 3 draw calls. Every call builds its own geometry, materials and textures.
//   disposeItem(g)   -> frees all of it (nothing is shared between items, so this is always safe).
//   itemView(id)     -> { pitch, yaw } in radians: how to look at it. pitch = how far above the camera sits;
//                       yaw = how far the ITEM turns (group.rotation.y = yaw). Taken from ITEM_VIEW.
// Builders: items3d-goods.js (pantry, toys), -wear.js (boutique), -decor.js (home), -finds.js (walk finds, charms).
import { THREE } from '../gfx/gfx.js';
import { ITEMS } from '../data/items.js';
import { disposeTree } from '../room3d/kit.js';
import { Parts } from './items3d-kit.js';
import { GOODS } from './items3d-goods.js';
import { WEAR } from './items3d-wear.js';
import { DECOR3D } from './items3d-decor.js';
import { FINDS } from './items3d-finds.js';

// Looked up by id, then art, hat, style, slot, kind; then 'default'.
export const ITEM_VIEW = {
  default: { pitch: 0.2, yaw: -0.3 },
  bag: { pitch: 0.16, yaw: -0.3 }, can: { pitch: 0.36, yaw: -0.15 }, jar: { pitch: 0.2, yaw: 0 }, pouch: { pitch: 0.14, yaw: -0.25 },
  biscuit: { pitch: 0.4, yaw: -0.15 }, chew: { pitch: 0.12, yaw: -0.15 }, pupcake: { pitch: 0.28, yaw: 0 }, bowl: { pitch: 0.42, yaw: 0 },
  brush: { pitch: 0.08, yaw: -0.2 }, comb: { pitch: 0.08, yaw: -0.2 }, towel: { pitch: 0.28, yaw: -0.3 }, tin: { pitch: 0.42, yaw: -0.15 }, spray: { pitch: 0.16, yaw: -0.1 },
  ball: { pitch: 0.1, yaw: 0 }, galaxyball: { pitch: 0.1, yaw: 0 }, marble: { pitch: 0.1, yaw: 0 }, disc: { pitch: 0.12, yaw: 0 }, rope: { pitch: 0.12, yaw: -0.1 },
  duck: { pitch: 0.16, yaw: 0 }, ring: { pitch: 0.08, yaw: -0.3 }, plush: { pitch: 0.12, yaw: -0.12 }, puzzle: { pitch: 0.26, yaw: 0 }, driftwood: { pitch: 0.12, yaw: 0 }, pineplush: { pitch: 0.14, yaw: -0.12 },
  collar: { pitch: 0.12, yaw: 0 }, bandana: { pitch: 0.08, yaw: -0.15 }, bow: { pitch: 0.1, yaw: -0.18 }, sweater: { pitch: 0.2, yaw: -0.22 },
  party: { pitch: 0.16, yaw: 0 }, beanie: { pitch: 0.16, yaw: 0 }, straw: { pitch: 0.42, yaw: 0 }, crown: { pitch: 0.3, yaw: 0 },
  wallpaper: { pitch: 0.24, yaw: 0.12 }, floor: { pitch: 0.7, yaw: -0.35 }, rug: { pitch: 0.9, yaw: 0 }, bed: { pitch: 0.58, yaw: -0.15 }, tent: { pitch: 0.2, yaw: 0 },
  found: { pitch: 0.12, yaw: -0.25 },
};
export function itemView(id) {
  const it = ITEMS[id] || {};
  return [id, it.art, it.decor, it.hat, it.style, it.slot, it.kind].map(k => k && ITEM_VIEW[k]).find(Boolean) || ITEM_VIEW.default;
}

// Finds are modelled upright; these tips make them sit or lean naturally. [x, z] rotation.
const LEAN = { oldcoin: [-0.25, 0], cap: [-0.3, 0.1], button: [-0.25, 0.12], acorn: [-0.1, -0.42], feather: [-0.15, -0.5], key: [-0.15, -0.75], seaglass: [-0.25, 0], fossil: [-0.2, 0], shell: [-0.2, 0], pinecone: [0, 0.1] };

function build(p, it, id) {
  if (it.kind === 'accessory') return WEAR[it.style === 'hat' ? it.hat : it.style](p, it, id);
  if (it.kind === 'decor') return DECOR3D[it.slot](p, it, id);
  if (it.kind === 'found') { const [x, z] = LEAN[it.art] || [0, 0]; return FINDS[it.art](p.at({ r: [x, 0, z] })); }
  return GOODS[it.art](p, it, id);
}

export function itemMesh(id) {
  const it = ITEMS[id], out = new THREE.Group(), inner = new THREE.Group(), p = new Parts();
  out.name = 'item_' + id;
  if (!it) return out;
  build(p, it, id);
  for (const m of p.meshes(id === 'glow_disc' ? { glow: '#6a5ad0' } : {})) inner.add(m);
  if (p.extra) inner.add(p.extra);
  if (p.rug) Object.assign(inner.children[0].material, { transparent: true, alphaTest: 0.4 });
  // stand it on the ground, centre it, and make its largest side 1
  const b = new THREE.Box3().setFromObject(inner, true), s = 1 / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
  inner.scale.setScalar(s);
  inner.position.set(-(b.min.x + b.max.x) / 2 * s, -b.min.y * s, -(b.min.z + b.max.z) / 2 * s);
  out.add(inner);
  return out;
}
export function disposeItem(group) { if (!group) return; group.removeFromParent(); disposeTree(group); }
