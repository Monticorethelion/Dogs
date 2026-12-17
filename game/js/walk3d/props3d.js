// Event props for the 3D walk: "?" spots, finds, puddles, the dropped sandwich, poop, water bowl, critters,
// junction signposts, benches, scent wisps, and a tiny instanced particle system (dirt, splashes, dust).
// Everything made here is tracked by the Props instance and freed by props.dispose().
import { THREE } from '../gfx/gfx.js';
import { Geo, prims, canvasTex } from './geo.js';
import { drawItemArt } from '../walk/people.js';
import { drawSpotIcon } from '../walk/town.js';
import { font, PAL } from '../ui.js';

export class Props {
  constructor(scene) {
    this.scene = scene; this.list = []; this.tex = {}; this.geos = []; this.mats = [];
    this.mat = this.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    this.fx = new Particles(scene, this);
  }
  keep(m) { this.mats.push(m); return m; }
  geo(g) { this.geos.push(g); return g; }
  add(o) { this.scene.add(o); this.list.push(o); return o; }
  remove(o) { if (!o) return; o.removeFromParent(); const i = this.list.indexOf(o); if (i >= 0) this.list.splice(i, 1); }
  mesh(build, shadow = true) { const g = new Geo(); build(g, prims()); const m = new THREE.Mesh(this.geo(g.build()), this.mat); m.castShadow = shadow; m.receiveShadow = true; return m; }
  texOf(key, w, h, draw) { return this.tex[key] || (this.tex[key] = canvasTex(w, h, draw)); }
  sprite(tex, size = 0.5) {
    const m = this.keep(new THREE.SpriteMaterial({ map: tex, depthWrite: false, toneMapped: false }));
    const s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
  }
  // ---- things ----
  item(id, size = 0.42) {
    const tex = this.texOf('item:' + id, 128, 128, (ctx) => { ctx.translate(64, 70); drawItemArt(ctx, id, 0, 0, 2.6); });
    const g = new THREE.Group(), s = this.sprite(tex, size); s.position.y = size * 0.5; g.add(s);
    const glow = this.sprite(this.texOf('glow', 64, 64, (ctx) => { const gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(255,230,150,0.95)'); gr.addColorStop(1, 'rgba(255,217,122,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64); }), size * 2.2);
    glow.position.y = size * 0.5; glow.renderOrder = -1; g.add(glow); g.userData.glow = glow; g.userData.spr = s; g.userData.size = size;
    return this.add(g);
  }
  spot(lit = true, H = 0.4) {
    const tex = this.texOf('spot', 128, 160, (ctx) => drawSpotIcon(ctx, 64, 140, 44, 0.4, { pin: true, lit: true }));
    // the "?" pin floats a little above the dog's head height, sized to the dog, so it is in shot with it
    const k = Math.min(1, Math.max(0.42, 0.25 + H * 1.3)), g = new THREE.Group(), s = this.sprite(tex, 0.95); s.scale.set(0.76 * k, 0.95 * k, 1); s.position.y = 0.25 + H * 1.6; g.add(s);
    g.scale.set(k, 1, k); s.scale.x /= k;
    const ring = new THREE.Mesh(this.geo(new THREE.RingGeometry(0.42, 0.55, 28).rotateX(-Math.PI / 2)), this.keep(new THREE.MeshBasicMaterial({ color: PAL.butter, transparent: true, opacity: 0.85, depthWrite: false })));
    ring.position.y = 0.07; g.add(ring);
    const disc = new THREE.Mesh(this.geo(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2)), this.keep(new THREE.MeshBasicMaterial({ color: '#8a6040', transparent: true, opacity: 0.35, depthWrite: false })));
    disc.position.y = 0.06; g.add(disc);
    g.userData = { spr: s, ring, y0: s.position.y };
    g.visible = lit;
    return this.add(g);
  }
  updateSpot(g, t) { const u = g.userData; u.spr.position.y = u.y0 + Math.sin(t * 3) * 0.05; const k = (t * 0.9) % 1; u.ring.scale.setScalar(0.6 + k * 1.4); u.ring.material.opacity = 0.9 * (1 - k); }
  puddle(rx = 1.2, rz = 0.8) {
    const g = new THREE.Group();
    const w = new THREE.Mesh(this.geo(new THREE.CircleGeometry(1, 26).rotateX(-Math.PI / 2)), this.keep(new THREE.MeshStandardMaterial({ color: '#7fb8dc', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 })));
    w.scale.set(rx, 1, rz); w.position.y = 0.075; w.receiveShadow = true; g.add(w);
    const rim = new THREE.Mesh(this.geo(new THREE.CircleGeometry(1, 26).rotateX(-Math.PI / 2)), this.keep(new THREE.MeshBasicMaterial({ color: '#8a7a6a', transparent: true, opacity: 0.35, depthWrite: false })));
    rim.scale.set(rx * 1.12, 1, rz * 1.15); rim.position.y = 0.07; g.add(rim);
    const rip = new THREE.Mesh(this.geo(new THREE.RingGeometry(0.85, 1, 24).rotateX(-Math.PI / 2)), this.keep(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false })));
    rip.position.y = 0.08; g.add(rip); g.userData = { rip, rx, rz };
    return this.add(g);
  }
  updatePuddle(g, t) { const k = (t * 0.7) % 1, u = g.userData; u.rip.scale.set(u.rx * (0.2 + k * 0.7), 1, u.rz * (0.2 + k * 0.7)); u.rip.material.opacity = 0.6 * (1 - k); }
  sandwich() {
    return this.add(this.mesh((g, P) => {
      for (const [y, c] of [[0, '#f0d9a6'], [0.035, '#8cbf78'], [0.05, '#e0573c'], [0.065, '#f0d9a6']]) g.add(P.roof, { p: [0, y, 0], s: [0.05, 0.22, 0.26], r: [Math.PI / 2, 0, 0.3] }, c);
    }));
  }
  poop() { return this.add(this.mesh((g, P) => { g.add(P.sph, { p: [0, 0.04, 0], s: [0.13, 0.07, 0.11] }, '#7a5236'); g.add(P.sph, { p: [0, 0.085, 0], s: [0.09, 0.06, 0.08] }, '#7a5236'); g.add(P.sph, { p: [0, 0.12, 0], s: [0.05, 0.05, 0.05] }, '#7a5236'); })); }
  bag() { return this.add(this.mesh((g, P) => { g.add(P.sph, { p: [0, 0.08, 0], s: [0.16, 0.18, 0.14] }, '#9cc5a1'); g.add(P.cone, { p: [0, 0.15, 0], s: [0.06, 0.1, 0.06] }, '#9cc5a1'); })); }
  bowl() {
    const g = new THREE.Group();
    g.add(this.mesh((g2, P) => { g2.add(P.cyl12, { p: [0, 0, 0], s: [0.48, 0.12, 0.48] }, '#5f9e8f'); g2.add(P.cyl12, { p: [0, 0.0, 0], s: [0.56, 0.03, 0.56] }, '#4f8a7c'); }));
    const water = new THREE.Mesh(this.geo(new THREE.CircleGeometry(0.2, 18).rotateX(-Math.PI / 2)), this.keep(new THREE.MeshStandardMaterial({ color: '#8fd0f2', roughness: 0.05 })));
    water.position.y = 0.1; g.add(water); g.userData.water = water;
    return this.add(g);
  }
  lampPost() {
    const g = new THREE.Group();
    g.add(this.mesh((g2, P) => {
      g2.add(P.cyl, { p: [0, 0, 0], s: [0.14, 3.3, 0.14] }, '#3e5a4c'); g2.add(P.cyl, { p: [0, 0, 0], s: [0.28, 0.4, 0.28] }, '#3e5a4c');
      g2.add(P.cone, { p: [0, 3.62, 0], s: [0.55, 0.32, 0.55] }, '#3e5a4c'); g2.add(P.box, { p: [0, 3.45, 0], s: [0.32, 0.36, 0.32] }, '#fff2c8');
      g2.add(P.cyl, { p: [0, 0, 0], s: [0.5, 0.02, 0.5] }, '#cdb88f');
    }));
    return this.add(g);
  }
  wall(len = 3) { return this.add(this.mesh((g, P) => { g.add(P.boxB, { p: [0, 0, 0], s: [len, 0.9, 0.4] }, '#cbbfae', 0.05); g.add(P.boxB, { p: [0, 0.9, 0], s: [len + 0.08, 0.08, 0.48] }, '#e2d6c4'); })); }
  bench() {
    return this.add(this.mesh((g, P) => {
      g.add(P.boxB, { p: [0, 0.42, 0], s: [1.6, 0.07, 0.45] }, '#c98e5a'); g.add(P.boxB, { p: [0, 0.55, -0.22], s: [1.6, 0.38, 0.06], r: [-0.18, 0, 0] }, '#c98e5a');
      for (const sx of [-0.65, 0.65]) g.add(P.boxB, { p: [sx, 0, 0], s: [0.08, 0.44, 0.42] }, '#5a4a40');
    }));
  }
  ball(H = 0.4) { // a tennis-ball-green toy with a cream seam, sized for this dog's mouth
    const r = Math.min(0.065, Math.max(0.032, 0.02 + H * 0.1));
    const m = new THREE.Mesh(this.geo(new THREE.SphereGeometry(r, 14, 10)), this.keep(new THREE.MeshStandardMaterial({ color: '#d7e85a', roughness: 0.75, emissive: '#3a4010' })));
    const seam = new THREE.Mesh(this.geo(new THREE.TorusGeometry(r * 1.005, r * 0.08, 4, 18)), this.keep(new THREE.MeshStandardMaterial({ color: '#fff6e0', roughness: 0.6 })));
    seam.rotation.x = 0.5; m.add(seam); m.castShadow = true; m.userData.r = r;
    return this.add(m);
  }
  tree(s = 0.8) {
    return this.add(this.mesh((g, P) => {
      g.add(P.trunk, { p: [0, 0, 0], s: [0.32 * s, 2.1 * s, 0.32 * s] }, '#8a5a3c', 0.1);
      g.add(P.ico, { p: [0, 2.9 * s, 0], s: [2.9 * s, 2.5 * s, 2.9 * s] }, '#6fae55', 0.12);
      g.add(P.ico0, { p: [0.7 * s, 2.3 * s, 0.3 * s], s: 1.8 * s }, '#5f9f4c', 0.18);
    }));
  }
  critter(kind) {
    const m = this.mesh((g, P) => {
      if (kind === 'squirrel') {
        g.add(P.sph, { p: [0, 0.14, 0], s: [0.16, 0.18, 0.26] }, '#c0703a'); g.add(P.sph, { p: [0, 0.27, 0.13], s: 0.13 }, '#c0703a');
        g.add(P.sph, { p: [0, 0.29, 0.2], s: [0.05, 0.04, 0.04] }, '#3b2a22');
        for (const sx of [-0.04, 0.04]) g.add(P.cone, { p: [sx, 0.32, 0.12], s: [0.04, 0.07, 0.04] }, '#c0703a');
        g.add(P.sph, { p: [0, 0.3, -0.18], s: [0.14, 0.34, 0.12], r: [0.4, 0, 0] }, '#d98a4a');
        g.add(P.sph, { p: [0, 0.1, 0.06], s: [0.1, 0.1, 0.12] }, '#f2d0a8');
      } else if (kind === 'cat') {
        g.add(P.sph, { p: [0, 0.2, 0], s: [0.22, 0.24, 0.42] }, '#5a5258'); g.add(P.sph, { p: [0, 0.36, 0.2], s: [0.2, 0.18, 0.18] }, '#5a5258');
        for (const sx of [-0.06, 0.06]) { g.add(P.cone, { p: [sx, 0.43, 0.2], s: [0.07, 0.09, 0.05] }, '#5a5258'); g.add(P.sph, { p: [sx * 0.9, 0.38, 0.28], s: [0.04, 0.035, 0.02] }, '#e8d44a'); }
        g.add(P.cyl, { p: [0, 0.22, -0.2], s: [0.04, 0.34, 0.04], r: [-0.9, 0, 0] }, '#5a5258');
        for (const [sx, sz] of [[-0.06, 0.12], [0.06, 0.12], [-0.06, -0.12], [0.06, -0.12]]) g.add(P.cyl, { p: [sx, 0, sz], s: [0.05, 0.12, 0.05] }, '#5a5258');
      } else { // bird
        g.add(P.sph, { p: [0, 0.07, 0], s: [0.09, 0.08, 0.13] }, '#8a6a5a'); g.add(P.sph, { p: [0, 0.12, 0.06], s: 0.07 }, '#8a6a5a');
        g.add(P.cone, { p: [0, 0.12, 0.1], s: [0.025, 0.05, 0.025], r: [Math.PI / 2, 0, 0] }, '#e2a040');
        g.add(P.sph, { p: [0, 0.07, 0.03], s: [0.07, 0.06, 0.06] }, '#e8b49a');
      }
    });
    return this.add(m);
  }
  scent() { // three wavy green wisps that drift up from a good smell
    const tex = this.texOf('scent', 64, 128, (ctx) => { ctx.strokeStyle = 'rgba(130,170,80,0.95)'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(32, 122); ctx.bezierCurveTo(6, 90, 58, 60, 32, 30); ctx.bezierCurveTo(20, 16, 34, 8, 40, 6); ctx.stroke(); });
    const g = new THREE.Group(); g.userData.w = [];
    for (let i = 0; i < 3; i++) { const s = this.sprite(tex, 0.5); s.scale.set(0.25, 0.5, 1); s.position.set((i - 1) * 0.14, 0.3, 0); g.add(s); g.userData.w.push(s); }
    return this.add(g);
  }
  updateScent(g, t) { g.userData.w.forEach((s, i) => { const k = (t * 0.5 + i / 3) % 1; s.position.y = 0.2 + k * 0.7; s.material.opacity = Math.sin(k * Math.PI); }); }
  signpost(labels, dirs) { // dirs: world yaw for each arrow
    const g = new THREE.Group();
    g.add(this.mesh((g2, P) => g2.add(P.cyl, { p: [0, 0, 0], s: [0.12, 2.6, 0.12] }, '#a77b55')));
    labels.forEach((lab, i) => {
      // two faces: the back one has its arrow drawn the other way so the words read properly from either side
      const face = (back) => canvasTex(320, 96, (ctx, w, h) => {
        ctx.save(); if (back) { ctx.translate(w, 0); ctx.scale(-1, 1); }
        ctx.fillStyle = i === 0 ? '#fff6ea' : PAL.butter; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(6, 10); ctx.lineTo(w - 50, 10); ctx.lineTo(w - 6, h / 2); ctx.lineTo(w - 50, h - 10); ctx.lineTo(6, h - 10); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = PAL.ink; ctx.font = font(40); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lab, back ? (w + 40) / 2 : (w - 40) / 2, h / 2 + 2, w - 80);
      });
      for (const back of [false, true]) {
        const tex = face(back); this.tex['sign' + i + back + Math.random()] = tex;
        const pg = new THREE.PlaneGeometry(1.25, 0.38); if (back) pg.rotateY(Math.PI); pg.translate(0.6, 0, back ? -0.012 : 0.012);
        const m = new THREE.Mesh(this.geo(pg), this.keep(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })));
        m.position.y = 2.25 - i * 0.48; m.rotation.y = dirs[i] - Math.PI / 2; g.add(m);
      }
    });
    return this.add(g);
  }
  // an arrow painted flat on the ground at a junction, pointing down one of the streets on offer, with its name
  // (the way the walk will take is the bright one)
  groundArrow(label, yaw, bright) {
    const tex = canvasTex(256, 384, (ctx, w, h) => {
      ctx.fillStyle = bright ? PAL.primary : '#fff6ea'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 10; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(w / 2, 10); ctx.lineTo(w - 14, 150); ctx.lineTo(w * 0.68, 150); ctx.lineTo(w * 0.68, h - 12); ctx.lineTo(w * 0.32, h - 12); ctx.lineTo(w * 0.32, 150); ctx.lineTo(14, 150); ctx.closePath(); ctx.fill(); ctx.stroke();
    });
    this.tex['garrow' + Math.random()] = tex;
    const pg = new THREE.PlaneGeometry(0.9, 1.35); pg.rotateX(-Math.PI / 2); pg.rotateY(Math.PI);
    const m = new THREE.Mesh(this.geo(pg), this.keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })));
    m.rotation.y = yaw; m.renderOrder = 2; m.userData.label = label;
    return this.add(m);
  }
  dispose() {
    for (const o of this.list.slice()) o.removeFromParent();
    this.list.length = 0; this.fx.dispose();
    for (const g of this.geos) g.dispose(); for (const m of this.mats) m.dispose(); for (const t of Object.values(this.tex)) t.dispose();
    this.geos = []; this.mats = []; this.tex = {};
  }
}

// Instanced little spheres: dirt, water drops, dust puffs, crumbs. One draw call.
class Particles {
  constructor(scene, props) {
    this.N = 160; this.p = [];
    const g = new THREE.IcosahedronGeometry(0.5, 0); props.geos.push(g);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.7, transparent: true, opacity: 0.95 }); props.mats.push(m);
    this.mesh = new THREE.InstancedMesh(g, m, this.N); this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 3), 3);
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._c = new THREE.Color(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._q = new THREE.Quaternion();
  }
  burst(at, n, { color = '#8a6040', speed = 1.6, up = 2.2, size = 0.06, life = 0.8, grav = 9, grow = 0 } = {}) {
    for (let i = 0; i < n; i++) {
      if (this.p.length >= this.N) this.p.shift();
      const a = Math.random() * Math.PI * 2, sp = speed * (0.4 + Math.random() * 0.6);
      this.p.push({ x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * sp, vy: up * (0.5 + Math.random() * 0.6), vz: Math.sin(a) * sp, life, max: life, size: size * (0.6 + Math.random() * 0.8), color, grav, grow });
    }
  }
  update(dt) {
    let k = 0;
    for (const p of this.p) {
      p.life -= dt; if (p.life <= 0) continue;
      p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.02 && p.grav > 0) { p.y = 0.02; p.vx *= 0.6; p.vz *= 0.6; p.vy = 0; }
      const s = p.size * (1 + p.grow * (1 - p.life / p.max)) * Math.min(1, p.life / p.max * 3);
      this._m.compose(this._v.set(p.x, p.y, p.z), this._q, this._s.set(s, s, s));
      this.mesh.setMatrixAt(k, this._m); this.mesh.setColorAt(k, this._c.set(p.color)); k++;
    }
    this.p = this.p.filter(p => p.life > 0);
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.p = []; }
}
