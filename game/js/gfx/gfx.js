// Shared Three.js layer. A WebGL canvas sits UNDER the 2D canvas (#game). Scenes that use 3D call
// gfx.use(view) in enter(); main.js renders the active view every frame BEFORE the 2D scene draw, and the
// 2D canvas (cleared to transparent each frame) stays on top for HUD, buttons, dialogs and text.
//
//   import { gfx, THREE } from '../gfx/gfx.js';
//   gfx.use({ scene, camera, update(dt) {...} })   // update optional, runs just before render
//      (a view may bring render(renderer) to draw its own viewports instead of one full-screen scene)
//   gfx.use(null)                                   // stop 3D (canvas hidden). game.go() does this automatically.
//   gfx.ray(p) -> THREE.Raycaster for a logical point p {x,y} (same coords as onDown/onMove)
//   gfx.pick(p, objects, recursive = true) -> intersections (closest first)
//   gfx.toLogical(vec3) -> { x, y, behind } logical 2D point for a world position (for hearts, labels, UI)
//   gfx.groundPoint(p, y = 0) -> THREE.Vector3 where the ray hits the horizontal plane at height y (or null)
//   gfx.aspect      current W/H (cameras: set camera.aspect = gfx.aspect; gfx keeps the active camera updated)
//   gfx.quality     0..1 render scale, lowered automatically if the phone can't keep ~45 fps
//   gfx.stats       { fps, calls, tris } for debugging (?stats shows them)
// Scenes draw 2D only on top: do NOT fill the whole 2D canvas with an opaque background while 3D is active.
// Units: 1 world unit = 1 metre. Y is up. An adult retriever is ~0.6 m tall at the shoulder.
import * as THREE from '../../vendor/three/three.module.min.js';
import { W, H } from '../config.js';
export { THREE };

const _v = new THREE.Vector3(), _ndc = new THREE.Vector2(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const raycaster = new THREE.Raycaster();

export const gfx = {
  THREE, renderer: null, canvas: null, view: null, aspect: W / 960, quality: 1, dpr: 1, frame: 0, still: false,
  stats: { fps: 60, calls: 0, tris: 0 },
  _ft: [], _qTimer: 0,

  init(beforeEl) {
    const c = document.createElement('canvas');
    c.id = 'gl';
    c.style.cssText = 'position:absolute;display:none;touch-action:none;pointer-events:none;';
    beforeEl.parentNode.insertBefore(c, beforeEl);
    this.canvas = c;
    try {
      const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: false, powerPreference: 'high-performance' });
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.05;
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFShadowMap; // (r187 removed PCFSoftShadowMap; PCF with shadow.radius gives the soft edge)
      this.renderer = r;
    } catch (e) { console.error('WebGL unavailable', e); }
    if (new URLSearchParams(location.search).has('lowgfx')) this.quality = 0.6;
  },

  // Called by main.js resize(): css box of the 2D canvas + device pixel ratio.
  resize(left, top, cssW, cssH, dpr) {
    if (!this.canvas) return;
    const s = this.canvas.style;
    s.left = left + 'px'; s.top = top + 'px'; s.width = cssW + 'px'; s.height = cssH + 'px';
    this._css = { cssW, cssH, dpr };
    this.aspect = W / H;
    this._applySize();
    // setSize cleared the drawing buffer: redraw now so a window resize never shows a blank frame
    if (this.view && this.renderer) { const cam = this.view.camera; try { this.renderer.render(this.view.scene, cam); } catch (e) { /* first frame not ready */ } }
  },
  _applySize() {
    if (!this.renderer || !this._css) return;
    const { cssW, cssH, dpr } = this._css;
    this.dpr = Math.min(dpr, 2) * this.quality;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(cssW, cssH, false);
    const cam = this.view && this.view.camera;
    if (cam && cam.isPerspectiveCamera) { cam.aspect = this.aspect; cam.updateProjectionMatrix(); }
  },

  // A picture that is drawn once and kept (a photo, a portrait): dogs come out in full detail (the first pass sets it, the second shows it).
  photograph(draw) { this.still = true; try { draw(); draw(); } finally { this.still = false; } },

  use(view) {
    this.view = view || null;
    if (!this.canvas) return;
    this.canvas.style.display = view ? 'block' : 'none';
    if (view && view.camera && view.camera.isPerspectiveCamera) { view.camera.aspect = this.aspect; view.camera.updateProjectionMatrix(); }
    this._ft.length = 0;
  },

  render(dt) {
    const v = this.view;
    if (!v || !this.renderer) return;
    // resize (auto quality) BEFORE drawing: setSize clears the canvas, so doing it after render shows a blank frame
    this._autoQuality(dt);
    if (v.update) v.update(dt);
    const cam = v.camera; this.frame++;
    if (cam.isPerspectiveCamera && Math.abs(cam.aspect - this.aspect) > 1e-4) { cam.aspect = this.aspect; cam.updateProjectionMatrix(); }
    if (v.render) v.render(this.renderer); // a view that draws several little windows itself (foster centre cards)
    else this.renderer.render(v.scene, cam);
    const info = this.renderer.info.render;
    this.stats.calls = info.calls; this.stats.tris = info.triangles;
  },

  // Lower the render resolution when frames are slow (phones); never raises above 1.
  _autoQuality(dt) {
    if (!(dt > 0)) return;
    this._ft.push(dt); if (this._ft.length > 90) this._ft.shift();
    this._qTimer += dt;
    if (this._qTimer < 3 || this._ft.length < 60) return;
    this._qTimer = 0;
    const avg = this._ft.reduce((a, b) => a + b, 0) / this._ft.length;
    this.stats.fps = Math.round(1 / avg);
    if (avg > 1 / 42 && this.quality > 0.55) { this.quality = Math.max(0.55, this.quality - 0.15); this._applySize(); this._ft.length = 0; }
  },

  ndc(p) { return _ndc.set((p.x / W) * 2 - 1, -(p.y / H) * 2 + 1); },
  ray(p) { raycaster.setFromCamera(this.ndc(p), this.view.camera); return raycaster; },
  pick(p, objects, recursive = true) {
    if (!this.view) return [];
    return this.ray(p).intersectObjects(Array.isArray(objects) ? objects : [objects], recursive);
  },
  groundPoint(p, y = 0, out = new THREE.Vector3()) {
    if (!this.view) return null;
    _plane.constant = -y;
    return this.ray(p).ray.intersectPlane(_plane, out);
  },
  toLogical(vec3, out = { x: 0, y: 0, behind: false }) {
    if (!this.view) { out.x = out.y = 0; out.behind = true; return out; }
    _v.copy(vec3).project(this.view.camera);
    out.x = (_v.x + 1) / 2 * W; out.y = (1 - _v.y) / 2 * H; out.behind = _v.z > 1;
    return out;
  },
};
