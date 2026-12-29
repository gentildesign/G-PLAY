# Rend les commandes de la manette (joysticks, croix, boutons) en images détourées.
# blender -b -P commandes.py -- <dossier de sortie> [noms]
import bpy, math, sys, os
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]; OUT = os.path.abspath(args[0]); ONLY = args[1:]

def node(tree, kind, output, socket):
    """Trouve un nœud par son type (les noms changent avec la langue et la version de Blender), ou le crée."""
    out = next((n for n in tree.nodes if n.bl_idname == output), None) or tree.nodes.new(output); n = next((n for n in tree.nodes if n.bl_idname == kind), None) or tree.nodes.new(kind)
    if not out.inputs[socket].is_linked: tree.links.new(n.outputs[0], out.inputs[socket])
    return n

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 160; s.cycles.use_denoising = True
    try:
        p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
        for d in p.devices: d.use = d.type == 'OPTIX'
        s.cycles.device = 'GPU'
    except Exception as e: print('CPU', e)
    s.render.film_transparent = True; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; b = node(w.node_tree, 'ShaderNodeBackground', 'ShaderNodeOutputWorld', 'Surface'); b.inputs[0].default_value = (0.05, 0.055, 0.065, 1); b.inputs[1].default_value = 1
    return s

def light(x, y, z, size, power, color=(1, 1, 1), sy=None):
    d = bpy.data.lights.new('l', 'AREA'); d.energy = power; d.size = size; d.color = color
    if sy: d.shape = 'RECTANGLE'; d.size_y = sy
    o = bpy.data.objects.new('l', d); o.location = (x, y, z); o.rotation_euler = (Vector((0, 0, 0)) - Vector((x, y, z))).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(o)

def studio():
    # Une grande boîte à lumière en haut à gauche, un filet à droite : la même lumière pour toutes les pièces
    light(-3.2, 4.2, 5.5, 3.2, 420); light(4.5, 0.5, 3.0, 1.0, 130, (0.75, 0.86, 1), 4); light(0, -5, 2.2, 4, 40, (1, 0.93, 0.85), 1)

def mat(name, color, rough=0.45, metal=0, coat=0, noise=0, scale=60, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; b = node(m.node_tree, 'ShaderNodeBsdfPrincipled', 'ShaderNodeOutputMaterial', 'Surface')
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.08
    if emit: b.inputs['Emission Color'].default_value = (*emit[0], 1); b.inputs['Emission Strength'].default_value = emit[1]
    if noise:
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = 6; u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = noise; u.inputs['Distance'].default_value = 0.02
        c = n.new('ShaderNodeTexCoord'); m.node_tree.links.new(c.outputs['Object'], t.inputs['Vector']); m.node_tree.links.new(t.outputs['Fac'], u.inputs['Height']); m.node_tree.links.new(u.outputs['Normal'], b.inputs['Normal'])
    return m

def lathe(profile, material, steps=192, ripple=None):
    """Tourne un profil (rayon, hauteur) autour de l'axe. ripple(angle, i) déplace le rayon."""
    v, f = [], []; n = len(profile)
    for i, (r, z) in enumerate(profile):
        for k in range(steps):
            a = 2 * math.pi * k / steps; q = r + (ripple(a, i) if ripple else 0); v.append((q * math.cos(a), q * math.sin(a), z))
    for i in range(n - 1):
        for k in range(steps): j = (k + 1) % steps; f.append((i * steps + k, i * steps + j, (i + 1) * steps + j, (i + 1) * steps + k))
    f.append(tuple(range((n - 1) * steps, n * steps)))
    m = bpy.data.meshes.new('t'); m.from_pydata(v, [], f); m.update(); o = bpy.data.objects.new('t', m); bpy.context.collection.objects.link(o); o.data.materials.append(material)
    for p in m.polygons: p.use_smooth = True
    return o

def smooth(points, k=10):
    """Arrondit un profil par une courbe de Catmull-Rom."""
    out = []; p = [points[0]] + points + [points[-1]]
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
        for t in range(k):
            t /= k; out.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3) for j in (0, 1)))
    return out + [points[-1]]

def solid(outline, z0, z1, material, bevel=0.05, dome=0):
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'; s = c.splines.new('POLY'); s.points.add(len(outline) - 1); s.use_cyclic_u = True
    for q, (x, y) in zip(s.points, outline): q.co = (x, y, 0, 1)
    c.extrude = (z1 - z0) / 2 - bevel; c.bevel_depth = bevel; c.bevel_resolution = 6; c.offset = -bevel; o = bpy.data.objects.new('c', c); o.location.z = (z0 + z1) / 2; bpy.context.collection.objects.link(o); o.data.materials.append(material)
    return o

def rounded(points, r, k=8):
    out = []; n = len(points)
    for i in range(n):
        p, a, b = Vector(points[i]), Vector(points[i - 1]), Vector(points[(i + 1) % n]); u, w = (a - p).normalized(), (b - p).normalized(); s, e = p + u * r, p + w * r
        for t in range(k + 1): t /= k; out.append(tuple((1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e))
    return out

def shoot(name, width=2.3, px=420, height=None):
    s = bpy.context.scene; c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = max(width, height or width); o = bpy.data.objects.new('c', c); o.location = (0, 0, 10); bpy.context.collection.objects.link(o); s.camera = o
    s.render.resolution_x = px; s.render.resolution_y = round(px * (height or width) / width); s.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True)

BLACK = (0.012, 0.013, 0.015); RUBBER = (0.018, 0.019, 0.021); GREY = (0.05, 0.053, 0.06)

def stick_base():
    lathe(smooth([(1.13, 0), (1.13, 0.07), (1.08, 0.12), (1.0, 0.11), (0.95, 0.02), (0.9, -0.2), (0.8, -0.42), (0.5, -0.55), (0.02, -0.58)]), mat('anneau', (0.02, 0.021, 0.024), 0.28, 0.5, 0.4))
def stick_xbox():
    lathe([(0.55, -0.3)] + smooth([(0.98, 0.18), (1.0, 0.27), (0.985, 0.35), (0.93, 0.395)]) + smooth([(0.9, 0.4), (0.82, 0.385), (0.74, 0.34), (0.5, 0.275), (0.25, 0.255), (0.02, 0.25)]), mat('gomme', RUBBER, 0.62, noise=0.12, scale=90), 720,
          lambda a, i: 0.012 * (1 if math.sin(a * 60) > 0 else -1) * (1 if 0 < i < 31 else 0))
    g = mat('grain', (0.022, 0.023, 0.026), 0.55); v, f = [], []
    for ring in range(3):
        for k in range(96):
            a = 2 * math.pi * (k + 0.5 * (ring % 2)) / 96; r = 0.81 + ring * 0.042; bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.013, location=(r * math.cos(a), r * math.sin(a), 0.372 + ring * 0.010)); bpy.context.object.data.materials.append(g)
def stick_ps():
    lathe([(0.55, -0.3)] + smooth([(0.97, 0.2), (1.0, 0.28), (0.99, 0.36), (0.94, 0.4), (0.86, 0.39)]) + smooth([(0.8, 0.33), (0.74, 0.3), (0.5, 0.33), (0.25, 0.35), (0.02, 0.355)]), mat('gomme', RUBBER, 0.6, noise=0.1, scale=90), 480,
          lambda a, i: 0.008 * math.sin(a * 80) if 0 < i < 30 else 0)
def button(): lathe(smooth([(0.98, -0.2), (0.985, 0.1), (0.95, 0.24), (0.84, 0.33), (0.6, 0.4), (0.3, 0.432), (0.01, 0.44)]), mat('dome', (0.008, 0.0085, 0.01), 0.16, coat=1))
def button_ps(): lathe(smooth([(0.98, -0.2), (0.985, 0.1), (0.95, 0.2), (0.86, 0.25), (0.6, 0.262), (0.3, 0.262), (0.01, 0.262)]), mat('dome', (0.03, 0.034, 0.042), 0.22, coat=1))
def well(): lathe(smooth([(1.14, 0), (1.13, 0.03), (1.08, 0.04), (1.03, 0.0), (1.0, -0.12), (0.98, -0.3), (0.5, -0.32), (0.01, -0.32)]), mat('puits', (0.006, 0.006, 0.007), 0.5))
def small(): lathe(smooth([(0.96, -0.2), (0.98, 0.06), (0.93, 0.15), (0.8, 0.19), (0.4, 0.21), (0.01, 0.215)]), mat('petit', (0.02, 0.021, 0.024), 0.38, coat=0.3))
def guide():
    lathe(smooth([(1.08, 0), (1.07, 0.08), (1.0, 0.12), (0.95, 0.09), (0.93, 0.02)]), mat('cercle', (0.35, 0.36, 0.38), 0.25, 0.95)); lathe(smooth([(0.92, -0.1), (0.92, 0.05), (0.86, 0.13), (0.6, 0.19), (0.3, 0.21), (0.01, 0.215)]), mat('verre', (0.012, 0.013, 0.015), 0.1, coat=1))
def dpad_xbox():
    lathe(smooth([(1.1, 0), (1.09, 0.1), (1.0, 0.14), (0.9, 0.08), (0.6, -0.04), (0.3, -0.08), (0.01, -0.09)]), mat('coupelle', (0.02, 0.021, 0.024), 0.3, 0.55, 0.5)); a, b = 0.29, 0.93
    solid(rounded([(a, b), (a, a), (b, a), (b, -a), (a, -a), (a, -b), (-a, -b), (-a, -a), (-b, -a), (-b, a), (-a, a), (-a, b)], 0.07), -0.05, 0.3, mat('croix', (0.014, 0.015, 0.017), 0.24, 0.4, 0.8), 0.055)
def dpad_ps():
    lathe(smooth([(1.1, -0.02), (1.08, 0.03), (1.0, 0.02), (0.6, -0.02), (0.01, -0.03)]), mat('fond', (0.012, 0.013, 0.015), 0.5)); m = mat('touche', (0.03, 0.034, 0.042), 0.24, coat=0.9)
    for k in range(4):
        q = math.pi / 2 * k; p = [(-0.29, 0.94), (0.29, 0.94), (0.29, 0.42), (0, 0.13), (-0.29, 0.42)]; solid(rounded([(x * math.cos(q) - y * math.sin(q), x * math.sin(q) + y * math.cos(q)) for x, y in p], 0.09), -0.03, 0.2, m, 0.05)

PARTS = {'socle': (stick_base, 2.3, 480), 'stick-xbox': (stick_xbox, 2.06, 480), 'stick-ps': (stick_ps, 2.06, 480), 'bouton-xbox': (button, 2.02, 260), 'bouton-ps': (button_ps, 2.02, 260), 'puits': (well, 2.3, 260), 'petit': (small, 2.02, 160), 'central': (guide, 2.2, 220), 'croix-xbox': (dpad_xbox, 2.24, 440), 'croix-ps': (dpad_ps, 2.24, 440)}
if __name__ == '__main__':
    for name, (build, width, px) in PARTS.items():
        if ONLY and name not in ONLY: continue
        reset(); studio(); build(); shoot(name, width, px); print('RENDU', name)
