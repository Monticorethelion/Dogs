// Quick rays: the same hits three.js finds, without testing every triangle. Parts are merged one after another, so a
// short run of a mesh's triangles sits close together: each run gets a box, and three.js's own triangle test is used only
// on the runs whose box the ray passes through.
//   quickRays(mesh)               use it for this mesh from now on, if it has enough triangles to be worth it
//   mesh.raycast = raycastPosed   the same for a skinned mesh (a dog): bent into its pose once, reused until a bone moves
import { THREE } from './gfx.js';

const RUN = 16 * 3, PAD = 1e-3;
const _probe = new THREE.Mesh(new THREE.BufferGeometry()), _inv = new THREE.Matrix4(), _local = new THREE.Ray(), _near = new THREE.Ray();
const _sphere = new THREE.Sphere(), _hit = new THREE.Vector3(), _v = new THREE.Vector3();

function fitBoxes(index, pos, boxes) {
  for (let s = 0, k = 0; s < index.length; s += RUN, k++) {
    const box = (boxes[k] ||= new THREE.Box3()).makeEmpty();
    for (let i = s; i < Math.min(s + RUN, index.length); i++) box.expandByPoint(_v.fromArray(pos, index[i] * 3));
    box.expandByScalar(PAD);
  }
  return boxes;
}
// `position`: the vertices to test (the mesh's own, or a posed copy). Expects _local, the ray in the mesh's own space.
function castRuns(mesh, position, boxes, raycaster, hits) {
  const g = _probe.geometry, first = hits.length, { index, attributes, drawRange } = mesh.geometry;
  g.index = index; g.attributes = { ...attributes, position }; _probe.material = mesh.material; _probe.matrixWorld = mesh.matrixWorld;
  for (let k = 0; k < boxes.length; k++) {
    if (!_local.intersectsBox(boxes[k])) continue;
    const from = Math.max(k * RUN, drawRange.start), to = Math.min((k + 1) * RUN, drawRange.start + drawRange.count);
    if (to > from) { g.setDrawRange(from, to - from); _probe._computeIntersections(raycaster, hits, _local); }
  }
  for (let i = first; i < hits.length; i++) hits[i].object = mesh;
}

const fitted = new WeakMap(); // geometry -> { index, position, version, boxes }
function boxesOf(geo) {
  const { index, attributes: { position } } = geo; let F = fitted.get(geo);
  if (!F || F.index !== index || F.position !== position) fitted.set(geo, F = { index, position, version: -1, boxes: [] });
  if (F.version !== position.version) { F.version = position.version; fitBoxes(index.array, position.array, F.boxes); }
  return F.boxes;
}
function raycastRigid(raycaster, hits) {
  if (!this.geometry.index || Array.isArray(this.material)) { THREE.Mesh.prototype.raycast.call(this, raycaster, hits); return; } // (put away or changed since)
  const geo = this.geometry; if (geo.boundingSphere === null) geo.computeBoundingSphere();
  _sphere.copy(geo.boundingSphere).applyMatrix4(this.matrixWorld);
  _near.copy(raycaster.ray).recast(raycaster.near);
  if (!_sphere.containsPoint(_near.origin) && (_near.intersectSphere(_sphere, _hit) === null || _near.origin.distanceToSquared(_hit) > (raycaster.far - raycaster.near) ** 2)) return;
  _local.copy(raycaster.ray).applyMatrix4(_inv.copy(this.matrixWorld).invert());
  if (geo.boundingBox === null || _local.intersectsBox(geo.boundingBox)) castRuns(this, geo.attributes.position, boxesOf(geo), raycaster, hits);
}
export function quickRays(mesh) {
  if (mesh.raycast === THREE.Mesh.prototype.raycast && mesh.geometry.index && mesh.geometry.index.count > RUN * 2) mesh.raycast = raycastRigid;
  return mesh;
}

// ---- skinned meshes
const poses = new WeakMap(); // mesh -> { key, bones, index, source, used, position, boxes }
const _base = new THREE.Vector4(), _bent = new THREE.Vector4(), _bone = new THREE.Vector4(), _weight = new THREE.Vector4();
// Everything a pose depends on, as a list of numbers. Returns whether any of them changed since last time.
function poseChanged(mesh, key) {
  let n = 0, changed = false;
  const add = (e) => { for (let i = 0; i < 16; i++, n++) if (key[n] !== e[i]) { key[n] = e[i]; changed = true; } };
  for (const b of mesh.skeleton.bones) add(b.matrixWorld.elements);
  add(mesh.bindMatrix.elements); add(mesh.bindMatrixInverse.elements);
  return changed;
}
// Same steps, in the same order, as SkinnedMesh.applyBoneTransform; the bone matrices are multiplied once, not per vertex.
function bend(mesh, P) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes, { bones, boneInverses } = mesh.skeleton, out = P.position.array;
  bones.forEach((b, i) => (P.bones[i] ||= new THREE.Matrix4()).multiplyMatrices(b.matrixWorld, boneInverses[i]));
  for (const i of P.used) {
    _v.fromBufferAttribute(position, i); _bone.fromBufferAttribute(skinIndex, i); _weight.fromBufferAttribute(skinWeight, i);
    _base.set(_v.x, _v.y, _v.z, 1).applyMatrix4(mesh.bindMatrix); _v.set(0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = _weight.getComponent(k); if (w !== 0) _v.addScaledVector(_bent.copy(_base).applyMatrix4(P.bones[_bone.getComponent(k)]), w); }
    _v.applyMatrix4(mesh.bindMatrixInverse).toArray(out, i * 3);
  }
  fitBoxes(P.index.array, out, P.boxes);
}
export function raycastPosed(raycaster, hits) {
  if (this.boundingSphere === null) this.computeBoundingSphere();
  _sphere.copy(this.boundingSphere).applyMatrix4(this.matrixWorld);
  if (!raycaster.ray.intersectsSphere(_sphere)) return;
  const { index, attributes } = this.geometry; if (!index || !attributes.position) return; // (a dog that has been put away)
  let P = poses.get(this);
  if (!P || P.index !== index || P.source !== attributes.position) {
    const position = new THREE.BufferAttribute(new Float64Array(attributes.position.count * 3), 3);
    P = { key: [], bones: [], index, source: attributes.position, used: Uint32Array.from(new Set(index.array)), position, boxes: [] };
    poses.set(this, P);
  }
  if (poseChanged(this, P.key)) bend(this, P);
  _local.copy(raycaster.ray).applyMatrix4(_inv.copy(this.matrixWorld).invert());
  if (this.boundingBox === null || _local.intersectsBox(this.boundingBox)) castRuns(this, P.position, P.boxes, raycaster, hits);
}
