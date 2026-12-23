"""Quick clay preview (Blender Cycles on the CPU): python preview.py out.png breed:age[:view,view..] ..."""
import sys, time, math
import numpy as np, bpy
from shape import params, landmarks, sculpt, eye_frame
import mesher, parts, skin

VIEWS = {'side': (90, 4), 'front': (0, 4), 'q': (40, 12), 'back': (150, 15), 'top': (90, 80), 'fq': (35, 5), 'fs': (90, 2), 'ff': (0, 2), 'fu': (60, -25)}


def clay(name, col, rough=.8):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    return m


def main(out, specs, h=.0075, px=420):
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    fur, eye = clay('fur', (.62, .48, .34)), clay('eye', (.03, .015, .01), .15)
    mats = dict(tongue=clay('t', (.8, .3, .33)), tooth=clay('w', (.9, .88, .8), .3), claw=clay('c', (.08, .06, .05), .4))
    x = 0; cells = []
    for sp in specs:
        breed, age, *v = sp.split(':')
        P = params(breed, age); L = landmarks(P); S, L = sculpt(P, L)
        views = v[0].split(',') if v else ['side', 'q', 'front', 'fs', 'fq', 'ff']
        V, Q = mesher.mirror(*mesher.build(S, h))
        hd = None
        if any(q[0] == 'f' and q != 'front' for q in views):
            C = L['C']; HL = P['HL']
            hd = mesher.mirror(*mesher.build(S, h * .55, lo=(0, C[1] - .62 * HL, C[2] - .5 * HL), hi=(.36, C[1] + .5 * HL, C[2] + 1.0 * HL)))
        e = eye_frame(P, L)
        parts.prepare(P, L)
        from shape import JAW_OPEN
        jaw = float(__import__('os').environ.get('JAW', 0))
        def shut(V):
            _, _, wj = skin.body_weights(S, V, [b[0] for b in skin.skeleton(P, L)])
            return skin.close_jaw(V, V, wj * (1 - jaw / JAW_OPEN), L)[0]
        V = shut(V)
        if hd: hd = (shut(hd[0]), hd[1])
        PT = parts.all_parts(P, L)
        for vn in views:
            face = vn[0] == 'f' and vn != 'front'
            VV, QQ = hd if face else (V, Q)
            me = bpy.data.meshes.new('d'); me.from_pydata([(float(a), float(-c), float(b)) for a, b, c in VV], [], QQ.tolist()); me.update()
            me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.materials.append(fur)
            ob = bpy.data.objects.new('d', me); sc.collection.objects.link(ob); obs = [ob]
            for s in (1, -1):
                bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=e['r'], location=(e['c'][0] * s, -e['c'][2], e['c'][1])); q = bpy.context.object
                q.data.polygons.foreach_set('use_smooth', [True] * len(q.data.polygons)); q.data.materials.append(eye); obs.append(q)
            for p in PT:
                pv = p['v']
                if p['tag'] == 'tongue' or 'jaw' in p['w']: pv = skin.close_jaw(pv, pv, np.full(len(pv), -jaw / JAW_OPEN), L)[0]
                if p['tag'][:3] == 'lid':
                    a0 = (1 - P['eyeOpen']) * .5 * (1 if p['tag'] == 'lidU' else -1); sd = 1 if p['side'] == 'L' else -1
                    X = e['M'][:, 0] * [1, sd, sd]; X = X if sd > 0 else X; c0 = e['c'] * [sd, 1, 1]
                    from mathutils import Matrix
                    Rm = np.array(Matrix.Rotation(a0, 3, tuple(X))); pv = (pv - c0) @ Rm.T + c0
                me = bpy.data.meshes.new('p'); me.from_pydata([(float(a), float(-c), float(b)) for a, b, c in pv], [], [tuple(dict.fromkeys(f)) for f in p['q'].tolist()]); me.update()
                me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.materials.append(mats.get(p['tag'], fur))
                ob = bpy.data.objects.new('p', me); sc.collection.objects.link(ob); obs.append(ob)
            az, el = VIEWS[vn]
            cells.append((obs, az, el, face, L, P))
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.93, .88, .80, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55
    sun = bpy.data.lights.new('s', 'SUN'); sun.energy = 3.2; sun.angle = .3; so = bpy.data.objects.new('s', sun); sc.collection.objects.link(so)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 10; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 2
    sc.render.resolution_x = sc.render.resolution_y = px; sc.view_settings.view_transform = 'Standard'
    from PIL import Image
    ims = []
    print('meshes', round(time.time() - t0, 1), flush=True)
    for obs, az, el, face, L, P in cells:
        for o in sc.objects:
            if o.type == 'MESH': o.hide_render = o not in obs
        c = L['hp'](0, -.02, .15) if face else np.array([0, .74, .12 * P['BL']]); cam.ortho_scale = P['HL'] * 1.35 if face else 1.95 * max(1, .15 + .85 * P['BL'])
        a, b = math.radians(az), math.radians(el)
        d = np.array([math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)])
        co.location = np.array([c[0], -c[2], c[1]]) + d * 5
        from mathutils import Vector
        co.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler()
        so.rotation_euler = Vector(d + np.array([math.cos(a) * -.6, math.sin(a) * -.6, .9])).to_track_quat('Z', 'Y').to_euler()
        sc.render.filepath = '/tmp/work/_p.png'; bpy.ops.render.render(write_still=True)
        ims.append(Image.open('/tmp/work/_p.png').convert('RGB'))
    nc = len(cells) // len(specs) if len(cells) % len(specs) == 0 else 6
    W = Image.new('RGB', (px * nc, px * -(-len(ims) // nc)))
    for i, m in enumerate(ims): W.paste(m, (i % nc * px, i // nc * px))
    W.save(out); print('done', round(time.time() - t0, 1))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
