# Cancha mallada de la esquina norte del Parque de Aranjuez, al pie de la
# segunda rampa de la estación del Metroplús (Carrera 49A).
# Se corre con Blender (o el módulo bpy) y exporta a public/models/utileria/:
#   python -c "import runpy; runpy.run_path('assets-src/utileria/cancha_parque.py', run_name='__main__')"
# Después: node scripts/assets/comprimir.mjs public/models/utileria/cancha_parque.glb
#
# Medidas en src/sim/canchaParque.json, el mismo archivo que usa el juego para
# la colisión y el partido: si cambia algo allá hay que volver a exportar.
#
# Referencia: observación en Street View (sep. 2025) desde la Carrera 49A, foto
# que mandó el usuario (solo referencia visual). Lo que se ve: un muro de
# bloque de 1,2 m pintado de turquesa, encima una estructura alta de tubo
# blanco (parales, travesaños y riostras en X) con malla de alambre, adentro
# una pared amarilla, y por fuera dos kioscos de lata recostados al muro, uno
# con un letrero naranja. Medidas a ojo contra la gente.
#
# Mismas convenciones que gimnasio_parque.py: Z arriba, la calle a -Y de
# Blender (+Z del juego), +X hacia la estación, color por vértice ('Col').
import json
import math
import os
import runpy
import sys

import bpy  # (primero: con el módulo bpy, bmesh llega con él)
import bmesh
from mathutils import Matrix

AQUI = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd()
RAIZ = os.path.normpath(os.path.join(AQUI, '..', '..'))
SALIDA = os.path.join(RAIZ, 'public', 'models', 'utileria')
FUENTE = os.path.join(AQUI, 'cancha_parque.blend')
H = runpy.run_path(os.path.join(AQUI, 'gimnasio_parque.py'))
Pieza, material, lineal = H['Pieza'], H['material'], H['lineal']
with open(os.path.join(RAIZ, 'src', 'sim', 'canchaParque.json'), encoding='utf-8') as fh:
    C = json.load(fh)

TURQUESA = '#3FA9B5'
TURQUESA_OSC = '#2F8C97'
AMARILLO = '#E0B321'
BLANCO = '#E4E6E4'
PLACA = '#5E7F68'
LINEA = '#E8E8E2'
LATA = '#8E9394'
LATA_OSC = '#6E7375'
NARANJA = '#E8662A'
REMATE = '#B9B6AE'

L = C['largo'] / 2
W = C['ancho'] / 2
MURO = C['muro']['alto']
G = C['muro']['grueso']
ALTO = C['malla']['alto']
PASO = C['malla']['paso']
P0, P1 = C['puerta']['z']
ZOCALO = 0.15  # el muro y la placa bajan esto: el juego la asienta en un plano y la loma no es pareja
PUERTA_ALTO = 2.3  # dintel de la puerta: por debajo no pasa tubo ni malla


def yb(z):
    """z local del juego (+ a la calle) → y de Blender."""
    return -z


def muros(p):
    # Lados largos (parque y calle) y la punta del norte; la de la estación con la puerta.
    tramos = [
        ((0, -W + G / 2), (2 * L, G)),
        ((0, W - G / 2), (2 * L, G)),
        ((-L + G / 2, 0), (G, 2 * W)),
        ((L - G / 2, (-W + P0) / 2), (G, P0 + W)),
        ((L - G / 2, (P1 + W) / 2), (G, W - P1)),
    ]
    for (x, z), (a, b) in tramos:
        p.caja((x, yb(z), (MURO - ZOCALO) / 2), (a, b, MURO + ZOCALO), TURQUESA)
        p.caja((x, yb(z), MURO + 0.03), (a + 0.04, b + 0.04, 0.06), REMATE)
    # Por dentro, la pared amarilla (pintura sobre el bloque, un poco más alta).
    for (x, z), (a, b) in tramos:
        lado = -1 if abs(z) > W - 1 and z > 0 else 1
        if abs(x) > L - 1:
            p.caja((x - math.copysign(G / 2 + 0.005, x), yb(z), MURO / 2), (0.01, b, MURO - 0.02), AMARILLO)
        else:
            p.caja((x, yb(z - math.copysign(G / 2 + 0.005, z)), MURO / 2), (a, 0.01, MURO - 0.02), AMARILLO)
    # Franja oscura abajo por fuera (salpicado de la calle).
    for z in (-W, W):
        p.caja((0, yb(z + math.copysign(0.005, z)), (0.3 - ZOCALO) / 2), (2 * L, 0.01, 0.3 + ZOCALO), TURQUESA_OSC)


def estructura(p):
    """Parales cada PASO sobre el muro, travesaños a 3,6 y arriba, riostras en X y vigas de lado a lado."""
    r = 0.05
    xs = [-L + i * (2 * L) / round(2 * L / PASO) for i in range(round(2 * L / PASO) + 1)]
    zs = [-W + i * (2 * W) / round(2 * W / PASO) for i in range(round(2 * W / PASO) + 1)]
    medio = MURO + (ALTO - MURO) * 0.5
    # La punta de la estación: los parales de la puerta en P0 y P1, y ninguno en el vano.
    zp = [-W + 0.1] + [z for z in zs[1:-1] if not (P0 - 0.3 < z < P1 + 0.3)] + [P0, P1] + [W - 0.1]
    zp.sort()
    perim = [(x, -W + 0.1) for x in xs] + [(x, W - 0.1) for x in xs] + [(-L + 0.1, z) for z in zs[1:-1]] + [(L - 0.1, z) for z in zp[1:-1]]
    for x, z in perim:
        p.tubo((x, yb(z), 0.0), (x, yb(z), ALTO), r, BLANCO, seg=8)

    def lado(a, b, n):
        # Travesaños y riostras entre los parales a y b (puntos (x, z)).
        for h in (MURO + 0.1, medio, ALTO - 0.03):
            p.tubo((a[0], yb(a[1]), h), (b[0], yb(b[1]), h), 0.035, BLANCO, seg=6)
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            q0 = (a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0)
            q1 = (a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1)
            # X en el tramo de arriba; diagonal sencilla en el de abajo (como en la foto).
            p.tubo((q0[0], yb(q0[1]), medio), (q1[0], yb(q1[1]), ALTO - 0.03), 0.025, BLANCO, seg=6)
            p.tubo((q1[0], yb(q1[1]), medio), (q0[0], yb(q0[1]), ALTO - 0.03), 0.025, BLANCO, seg=6)
            if i % 2 == 0:
                p.tubo((q0[0], yb(q0[1]), MURO + 0.1), (q1[0], yb(q1[1]), medio), 0.025, BLANCO, seg=6)
            else:
                p.tubo((q1[0], yb(q1[1]), MURO + 0.1), (q0[0], yb(q0[1]), medio), 0.025, BLANCO, seg=6)

    nl = len(xs) - 1
    nw = len(zs) - 1
    lado((-L + 0.1, -W + 0.1), (L - 0.1, -W + 0.1), nl)
    lado((-L + 0.1, W - 0.1), (L - 0.1, W - 0.1), nl)
    lado((-L + 0.1, -W + 0.1), (-L + 0.1, W - 0.1), nw)
    # Punta de la estación, tramo por tramo; en la puerta solo lo de arriba del dintel.
    for za, zb in zip(zp, zp[1:]):
        if za == P0 and zb == P1:
            a, b = (L - 0.1, P0), (L - 0.1, P1)
            for h in (PUERTA_ALTO, medio, ALTO - 0.03):
                p.tubo((a[0], yb(a[1]), h), (b[0], yb(b[1]), h), 0.035, BLANCO, seg=6)
            p.tubo((a[0], yb(a[1]), medio), (b[0], yb(b[1]), ALTO - 0.03), 0.025, BLANCO, seg=6)
            p.tubo((b[0], yb(b[1]), medio), (a[0], yb(a[1]), ALTO - 0.03), 0.025, BLANCO, seg=6)
            p.tubo((a[0], yb(a[1]), PUERTA_ALTO), (b[0], yb(b[1]), medio), 0.025, BLANCO, seg=6)
        else:
            lado((L - 0.1, za), (L - 0.1, zb), 1)
    # Vigas de lado a lado por encima (sin malla arriba).
    for x in xs[1:-1:2]:
        p.tubo((x, yb(-W + 0.1), ALTO - 0.03), (x, yb(W - 0.1), ALTO - 0.03), 0.04, BLANCO, seg=6)


def placa(p):
    """Piso de la cancha con las líneas de microfútbol y los dos arcos."""
    p.caja((0, 0, (0.04 - ZOCALO) / 2), (2 * L - 2 * G, 2 * W - 2 * G, 0.04 + ZOCALO), PLACA)
    li, lw, h = 0.07, 0.003, 0.041
    fl, fw = L - 0.6, W - 0.6  # líneas del borde
    for z in (-fw, fw):
        p.caja((0, yb(z), h), (2 * fl, li, 2 * lw), LINEA)
    for x in (-fl, 0, fl):
        p.caja((x, 0, h), (li, 2 * fw, 2 * lw), LINEA)
    # Círculo central y áreas (arcos de 3 m de radio), con segmentos.
    def arco(cx, r, a0, a1, n):
        for i in range(n):
            t0 = a0 + (a1 - a0) * i / n
            t1 = a0 + (a1 - a0) * (i + 1) / n
            x0, z0 = cx + r * math.cos(t0), r * math.sin(t0)
            x1, z1 = cx + r * math.cos(t1), r * math.sin(t1)
            mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
            p.caja((mx, yb(mz), h), (math.hypot(x1 - x0, z1 - z0) + 0.02, li, 2 * lw), LINEA, giro=(0, 0, -math.atan2(z1 - z0, x1 - x0)))
    arco(0, 1.6, 0, 2 * math.pi, 24)
    arco(-fl, 3.0, -math.pi / 2, math.pi / 2, 14)
    arco(fl, 3.0, math.pi / 2, 3 * math.pi / 2, 14)
    # Arcos: la boca en la línea del partido (activities.js fieldMatch: largo/2 − 0,3 − 1,5).
    A = C['arcos']
    xa = L - 0.3 - 1.5
    for s in (-1, 1):
        x = s * xa
        xb = x + s * A['fondo']
        for z in (-A['ancho'] / 2, A['ancho'] / 2):
            p.tubo((x, yb(z), 0.04), (x, yb(z), A['alto']), 0.045, BLANCO, seg=8)
            p.tubo((x, yb(z), A['alto']), (xb, yb(z), A['alto'] * 0.8), 0.025, BLANCO, seg=6)
            p.tubo((xb, yb(z), A['alto'] * 0.8), (xb, yb(z), 0.04), 0.025, BLANCO, seg=6)
            p.tubo((x, yb(z), 0.05), (xb, yb(z), 0.05), 0.025, BLANCO, seg=6)
        p.tubo((x, yb(-A['ancho'] / 2), A['alto']), (x, yb(A['ancho'] / 2), A['alto']), 0.045, BLANCO, seg=8)
        p.tubo((xb, yb(-A['ancho'] / 2), A['alto'] * 0.8), (xb, yb(A['ancho'] / 2), A['alto'] * 0.8), 0.025, BLANCO, seg=6)


def kioscos(p):
    """Kioscos de lata recostados al muro por fuera, del lado de la calle."""
    for k in C['kioscos']:
        x, w, d, h = k['x'], k['w'], k['d'], k['h']
        z = W + d / 2
        p.caja((x, yb(z), h / 2), (w, d, h), LATA)
        # Techo de lata inclinado hacia la calle, con alero.
        p.caja((x, yb(z + 0.1), h + 0.04), (w + 0.25, d + 0.35, 0.05), LATA_OSC, giro=(-0.12, 0, 0))
        # Persiana bajada (franjas) del lado de la calle.
        for i in range(9):
            p.caja((x, yb(W + d + 0.006), 0.35 + i * 0.18), (w - 0.25, 0.01, 0.07), LATA_OSC)
        if k.get('letrero'):
            p.caja((x - w * 0.18, yb(W + d + 0.02), h * 0.68), (0.42, 0.02, 0.5), NARANJA)


def malla_paneles(nombre, mat, padre):
    """La malla de alambre: un velo semitransparente en los cuatro lados, del muro al tope."""
    bm = bmesh.new()
    # La punta de la estación va en tres: a los lados de la puerta y, sobre ella, del dintel arriba.
    for (xa, za), (xb, zb), y0 in (((-L + 0.1, -W + 0.1), (L - 0.1, -W + 0.1), MURO), ((-L + 0.1, W - 0.1), (L - 0.1, W - 0.1), MURO),
                                   ((-L + 0.1, -W + 0.1), (-L + 0.1, W - 0.1), MURO), ((L - 0.1, -W + 0.1), (L - 0.1, P0), MURO),
                                   ((L - 0.1, P0), (L - 0.1, P1), PUERTA_ALTO), ((L - 0.1, P1), (L - 0.1, W - 0.1), MURO)):
        v = [bm.verts.new(c) for c in ((xa, yb(za), y0), (xb, yb(zb), y0), (xb, yb(zb), ALTO), (xa, yb(za), ALTO))]
        bm.faces.new(v)
    me = bpy.data.meshes.new(nombre)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    o = bpy.data.objects.new(nombre, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = padre
    return o


def material_malla():
    m = bpy.data.materials.get('cancha_malla') or bpy.data.materials.new('cancha_malla')
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (0.16, 0.17, 0.18, 1)
    b.inputs['Alpha'].default_value = 0.22
    b.inputs['Roughness'].default_value = 0.7
    b.inputs['Metallic'].default_value = 0.6
    if hasattr(m, 'surface_render_method'):
        m.surface_render_method = 'BLENDED'
    if hasattr(m, 'blend_method'):
        m.blend_method = 'BLEND'
    m.use_backface_culling = False
    return m


def lejos(p):
    """Nivel lejano: el muro, la placa, un velo y los kioscos como cajas."""
    p.caja((0, 0, MURO / 2), (2 * L, 2 * W, MURO), TURQUESA)
    p.caja((0, 0, MURO + 0.01), (2 * L - 0.4, 2 * W - 0.4, 0.02), PLACA)
    for x, z in ((-L, -W), (L, -W), (-L, W), (L, W), (0, -W), (0, W)):
        p.caja((x, yb(z), ALTO / 2), (0.1, 0.1, ALTO), BLANCO)
    for k in C['kioscos']:
        p.caja((k['x'], yb(W + k['d'] / 2), k['h'] / 2), (k['w'], k['d'], k['h']), LATA)


def armar():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)
    sc = bpy.context.scene
    cerca = bpy.data.objects.new('cerca', None)
    lej = bpy.data.objects.new('lejos', None)
    sc.collection.objects.link(cerca)
    sc.collection.objects.link(lej)
    mat = material('cancha_parque')
    mm = material_malla()
    p = Pieza()
    muros(p)
    estructura(p)
    placa(p)
    kioscos(p)
    o = p.malla('cancha_parque', mat, cerca)
    malla_paneles('cancha_parque_malla', mm, cerca)
    q = Pieza()
    lejos(q)
    ol = q.malla('cancha_parque_lejos', mat, lej)
    malla_paneles('cancha_parque_lejos_malla', mm, lej)
    sc['size'] = [C['largo'], ALTO, round(C['ancho'] + 1, 2)]
    return f'{len(o.data.polygons)} caras cerca, {len(ol.data.polygons)} lejos'


def exportar():
    glb = os.path.join(SALIDA, 'cancha_parque.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_apply=True,
                              use_selection=False, export_extras=True, export_texcoords=False,
                              export_vertex_color='MATERIAL')
    return glb


if __name__ == '__main__':
    print(armar())
    bpy.ops.wm.save_as_mainfile(filepath=FUENTE)
    print(exportar())
    sys.stdout.flush()
