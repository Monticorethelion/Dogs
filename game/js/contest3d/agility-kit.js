// A kit() split into chunks along x, so a long merged course / ring is several meshes the renderer can frustum-cull
// (the camera and the sun's small shadow box only see a few chunks at a time). Same add() signature as kit().
//   const ck = chunkKit(x0, size)   ck.add(geo, color, o)   ck.meshes(mat, { cast, receive }) -> [Mesh]
import { kit } from '../room3d/kit.js';

export function chunkKit(x0, size) {
  const kits = new Map();
  const ck = {
    add(geo, color, o = {}) {
      let x;
      if (o.p) x = o.p[0];
      else if (o.m) x = o.m.elements[12];
      else { geo.computeBoundingBox(); x = (geo.boundingBox.min.x + geo.boundingBox.max.x) / 2; }
      const i = Math.floor((x - x0) / size);
      if (!kits.has(i)) kits.set(i, kit());
      kits.get(i).add(geo, color, o);
      return ck;
    },
    meshes(mat, opts) {
      const out = [];
      for (const k of kits.values()) if (k.parts.length) out.push(k.mesh(mat, opts));
      kits.clear();
      return out;
    },
  };
  return ck;
}
