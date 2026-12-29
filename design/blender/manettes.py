# Modélise et rend les deux manettes complètes de l'écran d'accueil.
# La coque est une surface implicite (numpy + OpenVDB) ; les commandes viennent de commandes.py.
# blender -b -P manettes.py -- <dossier de sortie> xbox|ps [brouillon]
import bpy, math, sys, os
import numpy as np
import openvdb as vdb
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commandes as C
OUT, WHICH = C.OUT, C.args[1]; DRAFT = 'brouillon' in C.args
STEP = 0.075 if DRAFT else 0.045

HALF = {
    'xbox': [(0, 3.25), (1.6, 3.32), (3.0, 3.62), (4.3, 3.78), (5.5, 3.42), (6.45, 2.5), (7.0, 1.1), (7.4, -0.8), (7.72, -2.9), (7.66, -4.6), (7.05, -5.75), (6.05, -5.95), (5.15, -5.2), (4.35, -3.85), (3.6, -2.85), (2.6, -2.4), (1.2, -2.3)],
    'ps': [(0, 3.3), (1.8, 3.32), (3.3, 3.42), (4.4, 3.72), (5.6, 3.68), (6.7, 3.0), (7.35, 1.6), (7.8, -0.4), (8.1, -2.6), (8.05, -4.6), (7.5, -6.0), (6.6, -6.35), (5.75, -5.7), (5.1, -4.2), (4.5, -2.9), (3.6, -2.3), (1.8, -2.2)],
}

def closed(half):
    # Poignées un peu plus courtes que sur le premier brouillon
    half = [(x, y if y > -2 else -2 + (y + 2) * 0.8) for x, y in half]; p = half + [(-x, y) for x, y in reversed(half[1:])]; n = len(p); out = []
    for i in range(n):
        a, b, c, d = (np.array(p[(i + k) % n], float) for k in (-1, 0, 1, 2))
        for t in np.linspace(0, 1, 10, endpoint=False): out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)

def distance(poly, X, Y):
    """Distance signée à un contour, positive à l'intérieur."""
    best = np.full(X.shape, 1e9); inside = np.zeros(X.shape, bool)
    for a, b in zip(poly, np.roll(poly, -1, 0)):
        d = b - a; t = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1]) / (d @ d + 1e-12), 0, 1)
        best = np.minimum(best, (X - a[0] - t * d[0]) ** 2 + (Y - a[1] - t * d[1]) ** 2)
        if a[1] != b[1]: inside ^= ((a[1] > Y) != (b[1] > Y)) & (X < (b[0] - a[0]) * (Y - a[1]) / (b[1] - a[1]) + a[0])
    return np.where(inside, 1, -1) * np.sqrt(best)

xs, ys, zs = np.arange(-8.8, 8.8, STEP), np.arange(-7.2, 5.6, STEP), np.arange(-3.4, 2.6, STEP)
X, Y = np.meshgrid(xs, ys, indexing='ij'); Z = zs[None, None, :]
step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
smin = lambda a, b, k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
smax = lambda a, b, k: -smin(-a, -b, k)

E = distance(closed(HALF[WHICH]), X, Y)
grip = step(0.5, -4.5, Y) * step(2.6, 5.4, np.abs(X))
MID = -1.25 * step(-0.5, -6.5, Y) * step(2.0, 6.0, np.abs(X)) - 0.35 * step(3.0, 7.5, np.abs(X)); T = 1.05 + 0.42 * grip; R = 1.55 + 0.35 * grip

def body(shift=0.0, sink=0.0, inset=0.0, thin=1.0):
    e = distance(closed(HALF[WHICH]) + np.array([0, shift]), X, Y) if shift else E
    q = np.maximum(0, 1 - (e - inset) / R)[..., None]; h = ((Z - MID[..., None] + sink) / (T * thin)[..., None])
    return (np.sqrt(q ** 2 + h ** 2) - 1) * 1.1

def top(x, y):
    i, j = np.clip(np.searchsorted(xs, x), 0, len(xs) - 1), np.clip(np.searchsorted(ys, y), 0, len(ys) - 1); q = max(0, 1 - E[i, j] / R[i, j]); return MID[i, j] + T[i, j] * math.sqrt(max(0, 1 - q * q))

def slope(x, y, d=0.35):
    return Vector((-(top(x + d, y) - top(x - d, y)) / (2 * d), -(top(x, y + d) - top(x, y - d)) / (2 * d), 1)).normalized()

def mesh(field, material, name='coque'):
    g = vdb.FloatGrid(1.0); g.copyFromArray(np.ascontiguousarray(field.astype(np.float32))); points, quads = g.convertToQuads(0.0)
    points = points * STEP + np.array([xs[0], ys[0], zs[0]]); m = bpy.data.meshes.new(name); m.from_pydata(points.tolist(), [], quads[:, ::-1].tolist()); m.update(); m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); m.materials.append(material); s = o.modifiers.new('s', 'SMOOTH'); s.factor = 0.5; s.iterations = 6; return o

def holes(field, list_):
    for x, y, r, deep in list_:
        z = top(x, y); d = np.sqrt((X - x) ** 2 + (Y - y) ** 2)[..., None] - r; field = smax(field, -np.maximum(d, z - deep - Z), 0.07)
    return field

def put(build, x, y, r, lift=0.0, *a):
    """Pose une commande de commandes.py sur la coque, à son échelle et dans le sens de la surface."""
    before = set(bpy.data.objects); build(*a); new = [o for o in bpy.data.objects if o not in before]; q = Vector((0, 0, 1)).rotation_difference(slope(x, y)); z = top(x, y)
    from mathutils import Matrix
    M = Matrix.Translation((x, y, z + lift)) @ q.to_matrix().to_4x4() @ Matrix.Scale(r, 4)
    bpy.context.view_layer.update()
    for o in new: o.matrix_world = M @ o.matrix_world
    return new

def text(s, x, y, size, color, lift, power=1.6):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = 0.004
    try: c.font = bpy.data.fonts.load('C:/Windows/Fonts/segoeuib.ttf')
    except RuntimeError: pass
    o = bpy.data.objects.new('t', c); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(slope(x, y)); o.location = Vector((x, y, top(x, y))) + slope(x, y) * lift; bpy.context.collection.objects.link(o); c.materials.append(C.mat('lettre', color, 0.4, emit=(color, power)))

def stroke(points, x, y, size, color, lift, close=True, wide=0.055):
    c = bpy.data.curves.new('s', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = wide * size
    for line in points:
        s = c.splines.new('POLY'); s.points.add(len(line) - 1); s.use_cyclic_u = close
        for q, p in zip(s.points, line): q.co = (p[0] * size, p[1] * size, 0, 1)
    o = bpy.data.objects.new('s', c); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(slope(x, y)); o.location = Vector((x, y, top(x, y))) + slope(x, y) * lift; bpy.context.collection.objects.link(o); c.materials.append(C.mat('trait', color, 0.4, emit=(color, 0.9)))

def box2(cx, cy, w, h, r, taper=0.0):
    k = w / 2 + taper * (Y - cy) / h; dx, dy = np.abs(X - cx) - (k - r), np.abs(Y - cy) - (h / 2 - r); return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - r

s = C.reset(); s.cycles.samples = 48 if DRAFT else 220
ring = lambda n, r=1: [(r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n)) for k in range(n)]

if WHICH == 'xbox':
    shell = C.mat('coque', (0.021, 0.022, 0.024), 0.5, noise=0.18, scale=26); gloss = C.mat('brillant', (0.008, 0.0085, 0.01), 0.13, coat=1); grey = C.mat('gachette', (0.016, 0.017, 0.019), 0.42)
    f = body(); cut = [(-4.35, 1.15, 1.13, 0.75), (2.05, -1.15, 1.13, 0.75), (-2.05, -1.15, 1.17, 0.2), (0, 2.3, 0.63, 0.3), (-1.0, 1.15, 0.33, 0.25), (1.0, 1.15, 0.33, 0.25)] + [(4.4 + dx, 1.2 + dy, 0.56, 0.35) for dx, dy in ((0, 0.98), (0, -0.98), (0.98, 0), (-0.98, 0))]
    bridge = (np.maximum(1.75 - Y, np.abs(X) - 2.1 - 0.55 * (Y - 1.75)))[..., None]
    f = holes(f, cut); mesh(smax(f, -(bridge - 0.02), 0.03), shell); mesh(smax(holes(body(inset=-0.015), cut), bridge + 0.02, 0.04), gloss, 'pont')
    lb = body(0.56, 0.55, 0, 0.72); mesh(smax(lb, np.maximum(1.95 - np.abs(X), 2.0 - Y)[..., None], 0.1), gloss, 'bumpers'); lt = body(0.98, 1.35, 0, 0.8); mesh(smax(lt, np.maximum(np.maximum(3.35 - np.abs(X), np.abs(X) - 6.0), 2.0 - Y)[..., None], 0.25), grey, 'gachettes')
    for x, y in ((-4.35, 1.15), (2.05, -1.15)): put(C.stick_base, x, y, 0.98, -0.05); put(C.stick_xbox, x, y, 0.9, 0.34)
    put(C.dpad_xbox, -2.05, -1.15, 1.07, -0.02); put(C.guide, 0, 2.3, 0.56, 0.0); stroke([ring(48, 0.62)], 0, 2.3, 0.4, (0.9, 0.95, 1), 0.13, wide=0.12)
    for x in (-1.0, 1.0): put(C.small, x, 1.15, 0.3, -0.01)
    stroke([[(-0.6, y), (0.6, y)] for y in (-0.42, 0, 0.42)], 1.0, 1.15, 0.2, (0.75, 0.77, 0.8), 0.075, False, 0.12); stroke([[(-0.7, -0.6), (0.25, -0.6), (0.25, 0.25), (-0.7, 0.25)], [(-0.25, 0.62), (0.7, 0.62), (0.7, -0.2)]], -1.0, 1.15, 0.2, (0.75, 0.77, 0.8), 0.075, False, 0.11)
    for l, dx, dy, c in (('Y', 0, 0.98, (1, 0.62, 0.03)), ('A', 0, -0.98, (0.16, 0.72, 0.07)), ('B', 0.98, 0, (1, 0.07, 0.05)), ('X', -0.98, 0, (0.04, 0.25, 1))): put(C.button, 4.4 + dx, 1.2 + dy, 0.51, 0.0); text(l, 4.4 + dx, 1.2 + dy, 0.62, c, 0.235)
else:
    white = C.mat('blanc', (0.8, 0.81, 0.83), 0.42, noise=0.05, scale=40); black = C.mat('noir', (0.014, 0.015, 0.018), 0.32, coat=0.35); pad = C.mat('pave', (0.82, 0.83, 0.85), 0.36); grey = C.mat('gachette', (0.03, 0.032, 0.037), 0.36, coat=0.4)
    cut = [(-2.5, -1.05, 1.2, 0.75), (2.5, -1.05, 1.2, 0.75), (-5.15, 1.25, 1.2, 0.18), (0, -0.75, 0.42, 0.2)] + [(5.15 + dx, 1.25 + dy, 0.58, 0.35) for dx, dy in ((0, 1.0), (0, -1.0), (1.0, 0), (-1.0, 0))]
    # Le centre noir : sous le pavé tactile, autour des joysticks, jusqu'au bas
    centre = smin(smin(np.hypot(np.abs(X) - 2.5, Y + 1.05) - 1.62, box2(0, -1.2, 4.6, 2.9, 0.4), 0.8), box2(0, 1.6, 6.1, 4.6, 0.5, 0.7), 0.5)[..., None]
    f = holes(body(), cut); slots = np.minimum(box2(-3.55, 2.62, 0.34, 0.85, 0.16), box2(3.55, 2.62, 0.34, 0.85, 0.16))[..., None]
    mesh(smax(f, -(centre - 0.03), 0.05), white); mesh(smax(holes(body(inset=0.05, sink=0.07), cut), centre + 0.02, 0.05), black, 'centre')
    plate = box2(0, 1.95, 5.5, 2.75, 0.32, 0.55)[..., None]; mesh(smax(body(inset=-0.04, sink=-0.06), plate, 0.09), pad, 'pave')
    glow = np.abs(box2(0, 1.95, 5.72, 2.95, 0.36, 0.55)[..., None]) - 0.05; mesh(smax(np.maximum(body(inset=-0.02, sink=0.0), glow), (2.6 - np.abs(X))[..., None], 0.02), C.mat('lumiere', (0.02, 0.12, 0.9), 0.4, emit=((0.03, 0.22, 1), 9)), 'barre')
    l1 = body(0.54, 0.55, 0, 0.72); mesh(smax(l1, np.maximum(np.maximum(3.6 - np.abs(X), np.abs(X) - 6.6), 2.0 - Y)[..., None], 0.12), grey, 'l1'); l2 = body(0.98, 1.4, 0, 0.8); mesh(smax(l2, np.maximum(np.maximum(3.9 - np.abs(X), np.abs(X) - 6.3), 2.0 - Y)[..., None], 0.25), grey, 'l2')
    for x in (-2.5, 2.5): put(C.stick_base, x, -1.05, 1.04, -0.1); put(C.stick_ps, x, -1.05, 0.98, 0.3)
    # Croix et boutons gris clair, comme sur la manette blanche
    before = set(bpy.data.materials); put(C.dpad_ps, -5.15, 1.25, 1.1, 0.0)
    for dx, dy in ((0, 1.0), (0, -1.0), (1.0, 0), (-1.0, 0)): put(C.button_ps, 5.15 + dx, 1.25 + dy, 0.53, 0.02)
    for m in set(bpy.data.materials) - before:
        if m.name.startswith(('touche', 'dome')): C.node(m.node_tree, 'ShaderNodeBsdfPrincipled', 'ShaderNodeOutputMaterial', 'Surface').inputs['Base Color'].default_value = (0.42, 0.45, 0.5, 1)
        if m.name.startswith('fond'): C.node(m.node_tree, 'ShaderNodeBsdfPrincipled', 'ShaderNodeOutputMaterial', 'Surface').inputs['Base Color'].default_value = (0.36, 0.38, 0.42, 1)
    ink = (0.06, 0.065, 0.075); u = 0.27
    stroke([[(0, 0.95), (0.95, -0.62), (-0.95, -0.62)]], 5.15, 2.25, u, ink, 0.17, wide=0.11); stroke([ring(40, 0.85)], 6.15, 1.25, u, ink, 0.17, wide=0.11); stroke([[(-0.75, -0.75), (0.75, 0.75)], [(-0.75, 0.75), (0.75, -0.75)]], 5.15, 0.25, u, ink, 0.17, False, 0.11); stroke([[(-0.75, -0.75), (0.75, -0.75), (0.75, 0.75), (-0.75, 0.75)]], 4.15, 1.25, u, ink, 0.17, wide=0.11)
    pill = np.minimum(box2(-3.62, 2.72, 0.26, 0.62, 0.12), box2(3.62, 2.72, 0.26, 0.62, 0.12))[..., None]; mesh(smax(body(inset=-0.05, sink=-0.09), pill, 0.05), C.mat('pilule', (0.4, 0.42, 0.47), 0.3, coat=0.6), 'create'); put(C.small, 0, -0.75, 0.4, 0.0); stroke([ring(48, 0.62)], 0, -0.75, 0.24, (0.5, 0.55, 0.65), 0.1, wide=0.12)

# Lumière de studio : large source en haut, deux filets colorés sur les bords
tint = (0.55, 1, 0.6) if WHICH == 'xbox' else (0.45, 0.65, 1)
C.light(-5, 9, 13, 9, 2300 if WHICH == 'xbox' else 1900); C.light(0, 13, 3, 14, 900 if WHICH == 'xbox' else 760, sy=2); C.light(12, -1, 4, 3, 520 if WHICH == 'xbox' else 380, tint, 9); C.light(-12, -3, 3, 3, 440 if WHICH == 'xbox' else 340, tint, 9); C.light(3, -9, 9, 7, 260 if WHICH == 'xbox' else 420)
cam = bpy.data.cameras.new('c'); cam.lens = 85; o = bpy.data.objects.new('c', cam); o.location = (0, -17.5, 39); o.rotation_euler = (Vector((0, -0.75, -0.2)) - o.location).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(o); s.camera = o
s.render.resolution_x = 700 if DRAFT else 1400; s.render.resolution_y = round(s.render.resolution_x * 0.8); s.render.filepath = os.path.join(OUT, 'manette-' + WHICH + '.png'); bpy.ops.render.render(write_still=True); print('RENDU', WHICH)
