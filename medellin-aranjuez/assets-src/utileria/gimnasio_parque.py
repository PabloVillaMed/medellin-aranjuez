# Gimnasio al aire libre de la esquina del Parque de Aranjuez (Calle 93 con la
# Carrera 49A, junto al tótem y a unos pasos de la estación del Metroplús).
# Se corre con Blender (o el módulo bpy) y exporta a public/models/utileria/:
#   blender -b -P assets-src/utileria/gimnasio_parque.py
#   (o: python -c "import runpy; runpy.run_path('assets-src/utileria/gimnasio_parque.py', run_name='__main__')" con bpy)
# Después: node scripts/assets/comprimir.mjs public/models/utileria/gimnasio_parque.glb
#
# Dónde va cada máquina lo dice src/sim/gimnasioParque.json, el mismo archivo
# que usa el juego para la colisión y para la gente que hace ejercicio, así
# que si se mueve una máquina hay que volver a exportar.
#
# Referencia: observación en Street View (sep. 2025) desde la esquina de la
# Calle 93 con la Carrera 49A (fotos que mandó el usuario; solo referencia
# visual, anotada a mano). Lo que se ve: un muro bajo forrado de grama
# sintética verde por el lado de la calle, donde la gente se sienta; detrás,
# máquinas de tubo verde limón (barras con escalerita, una columna alta de
# press de hombros, sillas de piernas, banco de abdominales, elíptica y
# caminador) y una torre gris oscura; a la izquierda, el muro amarillo de las
# escalas que suben al parque. Medidas a ojo contra la gente.
#
# Mismas convenciones que publicidad_calle.py: Z arriba, la calle a -Y de
# Blender (+Z del juego), color por vértice ('Col') y un solo material.
import json
import math
import os
import sys

import bpy  # (primero: con el módulo bpy, bmesh llega con él)
import bmesh
from mathutils import Matrix, Vector

AQUI = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd()
RAIZ = os.path.normpath(os.path.join(AQUI, '..', '..'))
SALIDA = os.path.join(RAIZ, 'public', 'models', 'utileria')
FUENTE = os.path.join(AQUI, 'gimnasio_parque.blend')
with open(os.path.join(RAIZ, 'src', 'sim', 'gimnasioParque.json'), encoding='utf-8') as fh:
    G = json.load(fh)

LIMA = '#A8CC2E'
LIMA_OSC = '#86A825'
COJIN = '#26292B'
TORRE = '#383B3E'
TORRE_OSC = '#24272A'
ACERO = '#8C9196'
GRAMA = ['#3D7A2C', '#44832F', '#3A7429', '#41802D']
GRAMA_OSC = '#2F6223'
REMATE = '#A3A19B'
AMARILLO = '#E2B11C'
PISO = '#8E8B84'
CAUCHO = '#3E3F3D'
CONCRETO = '#9A9893'


def lineal(h):
    out = []
    for i in (1, 3, 5):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out + [1.0]


def material(nombre):
    m = bpy.data.materials.get(nombre) or bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = 0.6
    b.inputs['Metallic'].default_value = 0.0
    attr = next((n for n in nt.nodes if n.type == 'VERTEX_COLOR'), None) or nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    nt.links.new(attr.outputs['Color'], b.inputs['Base Color'])
    return m


class Pieza:
    """Malla con color por vértice; `m` es la matriz de la máquina en curso."""

    def __init__(self):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('Col')
        self.m = Matrix.Identity(4)

    def _pintar(self, caras, color):
        c = lineal(color)
        for f in caras:
            for lp in f.loops:
                lp[self.col] = c

    def _cubo(self, m, color):
        r = bmesh.ops.create_cube(self.bm, size=1.0, matrix=self.m @ m)
        self._pintar({f for v in r['verts'] for f in v.link_faces}, color)

    def caja(self, centro, tam, color, giro=(0.0, 0.0, 0.0)):
        rx, ry, rz = giro
        m = Matrix.Translation(Vector(centro)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Diagonal((*tam, 1.0))
        self._cubo(m, color)

    def tubo(self, a, b, r, color, seg=8, tapas=True):
        """Tubo redondo de `a` a `b` (centros de las tapas)."""
        a = self.m @ Vector(a)
        b = self.m @ Vector(b)
        d = b - a
        if d.length < 1e-6:
            return
        q = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix()
        ra = [self.bm.verts.new(a + q @ Vector((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), 0))) for i in range(seg)]
        rb = [self.bm.verts.new(v.co + d) for v in ra]
        caras = [self.bm.faces.new((ra[i], ra[(i + 1) % seg], rb[(i + 1) % seg], rb[i])) for i in range(seg)]
        if tapas:
            caras.append(self.bm.faces.new(list(reversed(ra))))
            caras.append(self.bm.faces.new(rb))
        self._pintar(caras, color)

    def cilindro(self, centro, eje, r, largo, color, seg=14):
        c = Vector(centro)
        e = Vector(eje).normalized() * (largo / 2)
        self.tubo(c - e, c + e, r, color, seg=seg)

    def placa(self, x, y, color=CONCRETO):
        """Platina de anclaje al piso al pie de un tubo."""
        self.caja((x, y, 0.015), (0.2, 0.2, 0.03), color)

    def poste(self, x, y, h, r=0.05, color=LIMA):
        self.placa(x, y)
        self.tubo((x, y, 0.0), (x, y, h), r, color)

    def malla(self, nombre, mat, padre):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
        me = bpy.data.meshes.new(nombre)
        self.bm.to_mesh(me)
        self.bm.free()
        for p in me.polygons:
            p.use_smooth = False
        me.uv_layers.new()
        me.materials.append(mat)
        o = bpy.data.objects.new(nombre, me)
        bpy.context.scene.collection.objects.link(o)
        o.parent = padre
        return o


# ----------------------------------------------------------------- máquinas
# Cada una en su marco: x a la derecha, -y hacia la calle, z arriba, base en 0.

def barras(p, w, d, h):
    """Barras de dominadas con escalerita a la izquierda y paralelas a la derecha."""
    x0, x1, y = w / 2, -w / 2, d / 2 - 0.05
    for x in (x0, x1):
        for s in (-1, 1):
            p.poste(x, s * y, h, 0.055)
        p.tubo((x, -y, h), (x, y, h), 0.045, LIMA)
        p.tubo((x, -y, 0.35), (x, y, 0.35), 0.035, LIMA)
    # Dos barras de dominadas arriba, a lo largo.
    for s in (-1, 1):
        p.tubo((x1, s * y, h - 0.02), (x0, s * y, h - 0.02), 0.03, LIMA_OSC, seg=8)
    # Riostras diagonales de las esquinas.
    for x, sx in ((x0, -1), (x1, 1)):
        for s in (-1, 1):
            p.tubo((x, s * y, h - 0.45), (x + sx * 0.4, s * y, h - 0.02), 0.03, LIMA)
    # Escalerita entre los postes de la izquierda.
    for z in (0.6, 0.95, 1.3, 1.65, 2.0):
        p.tubo((x1, -y, z), (x1, y, z), 0.025, LIMA_OSC, seg=6)
    # Paralelas de fondos a la derecha.
    for s in (-1, 1):
        for x in (0.35, w / 2 - 0.25):
            p.poste(x, s * 0.25, 1.2, 0.04)
        p.tubo((0.25, s * 0.25, 1.2), (w / 2 - 0.15, s * 0.25, 1.2), 0.03, LIMA_OSC, seg=8)


def caminador(p, w, d, h):
    """Caminador aéreo: un pórtico en A y dos péndulos con su estribo."""
    for x in (-0.45, 0.45):
        p.placa(x, 0.3)
        p.placa(x, -0.3)
        p.tubo((x, 0.3, 0.0), (x * 0.5, 0.05, h - 0.15), 0.05, LIMA)
        p.tubo((x, -0.3, 0.0), (x * 0.5, 0.05, h - 0.15), 0.05, LIMA)
    p.tubo((-0.3, 0.05, h - 0.15), (0.3, 0.05, h - 0.15), 0.05, LIMA)
    # Manubrio adelante.
    p.tubo((-0.25, 0.05, h - 0.15), (-0.25, -0.3, h - 0.05), 0.03, LIMA_OSC, seg=6)
    p.tubo((0.25, 0.05, h - 0.15), (0.25, -0.3, h - 0.05), 0.03, LIMA_OSC, seg=6)
    p.tubo((-0.32, -0.3, h - 0.05), (0.32, -0.3, h - 0.05), 0.025, COJIN, seg=6)
    # Eje de los péndulos y los dos péndulos (uno adelante, otro atrás).
    p.cilindro((0, 0.05, h - 0.45), (1, 0, 0), 0.05, 0.62, LIMA_OSC)
    for x, ang in ((-0.2, 0.18), (0.2, -0.18)):
        y1 = 0.05 + math.sin(ang) * 1.0
        p.tubo((x, 0.05, h - 0.45), (x, y1, h - 1.4), 0.035, LIMA, seg=6)
        p.caja((x, y1 - 0.08, h - 1.42), (0.16, 0.34, 0.04), COJIN)


def hombros(p, w, d, h):
    """Columna alta con brazo arriba (como un signo de pregunta) y manubrio colgante."""
    y = 0.2
    p.caja((0, y, 0.015), (0.35, 0.35, 0.03), CONCRETO)
    p.caja((0, y, h / 2 - 0.1), (0.13, 0.13, h - 0.2), LIMA)
    # Brazo arriba hacia adelante y bajante.
    p.tubo((0, y, h - 0.15), (0, -0.25, h - 0.15), 0.06, LIMA)
    p.tubo((0, -0.25, h - 0.15), (0, -0.32, h - 0.55), 0.05, LIMA)
    p.cilindro((0, -0.32, h - 0.6), (1, 0, 0), 0.07, 0.22, LIMA_OSC)
    # Palancas que bajan a cada lado hasta las manijas (a 1,7 m).
    for s in (-1, 1):
        p.tubo((0, -0.32, h - 0.6), (s * 0.45, -0.35, 1.75), 0.035, LIMA, seg=6)
        p.tubo((s * 0.45, -0.35, 1.75), (s * 0.45, -0.55, 1.7), 0.03, COJIN, seg=6)
    # Contrapeso redondo detrás de la columna.
    p.cilindro((0, y + 0.12, 1.05), (0, 1, 0), 0.16, 0.06, LIMA_OSC)


def prensa(p, w, d, h):
    """Silla de piernas: asiento y espaldar oscuros, palanca con la plataforma adelante."""
    # Viga del piso a lo largo y patas.
    p.caja((0, 0.1, 0.06), (0.12, d - 0.2, 0.12), LIMA)
    for y in (0.6, -0.5):
        p.caja((0, y, 0.02), (0.5, 0.14, 0.04), CONCRETO)
    p.tubo((0, 0.35, 0.12), (0, 0.35, 0.45), 0.05, LIMA)
    p.caja((0, 0.32, 0.48), (0.48, 0.42, 0.07), COJIN)
    # Espaldar inclinado.
    p.tubo((0, 0.55, 0.12), (0, 0.72, 0.95), 0.045, LIMA)
    p.caja((0, 0.64, 0.82), (0.46, 0.07, 0.55), COJIN, giro=(math.radians(-14), 0, 0))
    # Manijas a los lados del asiento.
    for s in (-1, 1):
        p.tubo((s * 0.12, 0.3, 0.3), (s * 0.3, 0.3, 0.55), 0.025, LIMA_OSC, seg=6)
    # Palanca con la plataforma para los pies.
    p.tubo((0, -0.55, 0.12), (0, -0.55, 0.45), 0.05, LIMA)
    p.tubo((0, -0.55, 0.45), (0, -0.25, 0.55), 0.04, LIMA, seg=6)
    p.caja((0, -0.28, 0.56), (0.42, 0.05, 0.32), LIMA_OSC, giro=(math.radians(20), 0, 0))
    p.cilindro((0, -0.55, 0.45), (1, 0, 0), 0.06, 0.2, LIMA_OSC)


def abdominal(p, w, d, h):
    """Banco inclinado de abdominales a lo largo de x, con el rodillo de los pies."""
    L = w - 0.2
    ang = math.atan2(0.35, L)
    p.caja((0, 0, 0.53), (L, 0.36, 0.07), COJIN, giro=(0, ang, 0))
    for x, z in ((-L / 2 + 0.1, 0.34), (L / 2 - 0.1, 0.7)):
        for s in (-1, 1):
            p.poste(x, s * 0.14, z - (0.0 if x < 0 else 0.0), 0.035)
        p.tubo((x, -0.14, z), (x, 0.14, z), 0.03, LIMA, seg=6)
    # Rodillo para los pies en el extremo alto.
    p.tubo((L / 2 + 0.05, -0.2, 0.5), (L / 2 + 0.05, 0.2, 0.5), 0.05, COJIN, seg=10)
    p.tubo((L / 2 - 0.1, 0, 0.7), (L / 2 + 0.05, 0, 0.5), 0.03, LIMA, seg=6)


def torre(p, w, d, h):
    """Torre gris oscura de polea: dos parales, pila de pesas y manubrio."""
    hx = w / 2 - 0.06
    p.caja((0, 0.15, 0.03), (w, d - 0.2, 0.06), TORRE_OSC)
    for s in (-1, 1):
        p.caja((s * hx, 0.15, h / 2), (0.1, 0.1, h), TORRE)
        p.caja((s * hx, -0.15, 0.4), (0.08, 0.5, 0.08), TORRE)
    p.caja((0, 0.15, h - 0.05), (w, 0.12, 0.1), TORRE)
    # Pila de pesas entre dos guías.
    for s in (-1, 1):
        p.tubo((s * 0.12, 0.15, 0.06), (s * 0.12, 0.15, h - 0.1), 0.015, ACERO, seg=6)
    for i in range(10):
        p.caja((0, 0.15, 0.12 + i * 0.075), (0.34, 0.2, 0.065), TORRE_OSC if i % 2 else '#2E3134')
    p.caja((0, 0.15, 0.95), (0.36, 0.06, 0.05), LIMA)
    # Poleas arriba y cable con el manubrio colgando adelante.
    p.cilindro((0, 0.15, h - 0.2), (1, 0, 0), 0.07, 0.05, ACERO)
    p.cilindro((0, -0.1, h - 0.2), (1, 0, 0), 0.07, 0.05, ACERO)
    p.caja((0, -0.03, h - 0.2), (0.04, 0.26, 0.04), TORRE)
    p.tubo((0, -0.17, h - 0.22), (0, -0.17, 1.6), 0.008, COJIN, seg=4, tapas=False)
    p.tubo((-0.35, -0.17, 1.6), (0.35, -0.17, 1.6), 0.025, LIMA_OSC, seg=6)
    # Banca baja verde limón al frente.
    p.caja((0, -0.45, 0.42), (0.9, 0.3, 0.06), COJIN)
    for s in (-1, 1):
        p.tubo((s * 0.35, -0.45, 0.0), (s * 0.35, -0.45, 0.39), 0.03, LIMA, seg=6)


def eliptica(p, w, d, h):
    """Elíptica: volante adelante, dos pedales largos y dos manijas."""
    p.caja((0, 0.05, 0.05), (0.14, d - 0.1, 0.1), LIMA)
    p.caja((0, 0.55, 0.02), (0.55, 0.12, 0.04), CONCRETO)
    p.caja((0, -0.5, 0.02), (0.45, 0.14, 0.04), CONCRETO)
    # Poste delantero inclinado y volante.
    p.tubo((0, -0.5, 0.1), (0, -0.4, 1.1), 0.055, LIMA)
    p.cilindro((0, -0.48, 0.32), (1, 0, 0), 0.24, 0.07, LIMA_OSC, seg=16)
    # Pedales y brazos de las manijas, uno adelantado y otro atrasado.
    for s, fase in ((-1, 0.12), (1, -0.12)):
        x = s * 0.17
        p.caja((x, 0.15 + fase, 0.28), (0.14, 0.36, 0.04), COJIN)
        p.tubo((x, -0.4 + fase * 0.5, 0.34), (x, 0.3 + fase, 0.3), 0.025, LIMA, seg=6)
        p.tubo((s * 0.08, -0.42, 1.0), (x * 1.6, -0.15 + fase, h), 0.03, LIMA, seg=6)
        p.tubo((x * 1.6, -0.15 + fase, h), (x * 1.6, -0.05 + fase, h - 0.05), 0.03, COJIN, seg=6)
    p.cilindro((0, -0.42, 1.0), (1, 0, 0), 0.05, 0.22, LIMA_OSC)


MAQUINAS = {'barras': barras, 'caminador': caminador, 'hombros': hombros, 'prensa': prensa,
            'abdominal': abdominal, 'torre': torre, 'eliptica': eliptica}


# ------------------------------------------------------------- el conjunto

def a_blender(x, z):
    """Del marco del juego (x, z) al de Blender (x, -z)."""
    return x, -z


def obra(p):
    """Piso, muro de grama y muro amarillo de las escalas."""
    L, F = G['largo'], G['fondo']
    M = G['muro']
    hm, gm = M['alto'], M['grueso']
    z0, z1 = -F / 2, F / 2 - gm  # fondo y cara de adentro del muro (juego)
    # Piso de concreto con tapetes de caucho debajo de cada máquina.
    xc, yc = a_blender(0, (z0 + z1) / 2)
    p.caja((xc, yc, 0.03), (L, z1 - z0, 0.06), PISO)
    for mq in G['maquinas']:
        x, y = a_blender(mq['x'], mq['z'])
        p.m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(mq['rot'], 4, 'Z')
        p.caja((0, 0, 0.065), (mq['w'] + 0.5, mq['d'] + 0.5, 0.012), CAUCHO)
        p.m = Matrix.Identity(4)
    # Muro de la calle por tramos (la grama sintética no es pareja) y remate.
    n = 11
    for i in range(n):
        x = -L / 2 + (i + 0.5) * L / n
        _, y = a_blender(0, F / 2 - gm / 2)
        p.caja((x, y, hm / 2), (L / n + 0.001, gm, hm), GRAMA[i % len(GRAMA)])
    _, y = a_blender(0, F / 2 - gm / 2)
    p.caja((0, y, hm + 0.025), (L + gm, gm + 0.04, 0.05), REMATE)
    p.caja((0, y - gm / 2 - 0.01, 0.06), (L + gm, 0.02, 0.12), GRAMA_OSC)
    # Muro de la esquina (lado +x), también de grama.
    xe = L / 2 + gm / 2
    for i, (za, zb) in enumerate(((z0, 0.0), (0.0, F / 2))):
        _, ya = a_blender(0, za)
        _, yb = a_blender(0, zb)
        p.caja((xe, (ya + yb) / 2, hm / 2), (gm, abs(yb - ya), hm), GRAMA[(i + 1) % len(GRAMA)])
    _, ya = a_blender(0, z0)
    _, yb = a_blender(0, F / 2)
    p.caja((xe, (ya + yb) / 2, hm + 0.025), (gm + 0.04, abs(yb - ya), 0.05), REMATE)
    # Muro amarillo de las escalas (lado -x), solo hacia la calle.
    za = M['escalasDesde']
    _, ya = a_blender(0, za)
    _, yb = a_blender(0, F / 2)
    p.caja((-xe, (ya + yb) / 2, hm / 2), (gm, abs(yb - ya), hm), AMARILLO)
    p.caja((-xe, (ya + yb) / 2, hm + 0.025), (gm + 0.04, abs(yb - ya), 0.05), REMATE)
    # (El árbol del medio queda en su materita de jardinera, que dibuja el juego.)


def armar():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)
    sc = bpy.context.scene
    cerca = bpy.data.objects.new('cerca', None)
    lejos = bpy.data.objects.new('lejos', None)
    sc.collection.objects.link(cerca)
    sc.collection.objects.link(lejos)
    mat = material('gimnasio_parque')

    p = Pieza()
    obra(p)
    for mq in G['maquinas']:
        x, y = a_blender(mq['x'], mq['z'])
        p.m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(mq['rot'], 4, 'Z')
        MAQUINAS[mq['tipo']](p, mq['w'], mq['d'], mq['h'])
    p.m = Matrix.Identity(4)
    p.malla('gimnasio_parque', mat, cerca)

    # Lejos: el piso, los muros y una caja por máquina.
    q = Pieza()
    L, F = G['largo'], G['fondo']
    hm, gm = G['muro']['alto'], G['muro']['grueso']
    _, y = a_blender(0, F / 2 - gm / 2)
    q.caja((0, y, hm / 2), (L + gm, gm, hm), GRAMA[0])
    q.caja((L / 2 + gm / 2, 0, hm / 2), (gm, F, hm), GRAMA[1])
    q.caja((0, a_blender(0, -gm / 2)[1], 0.03), (L, F - gm, 0.06), PISO)
    for mq in G['maquinas']:
        x, y = a_blender(mq['x'], mq['z'])
        color = TORRE if mq['tipo'] == 'torre' else LIMA
        q.m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(mq['rot'], 4, 'Z')
        q.caja((0, 0, mq['h'] / 2), (mq['w'] * 0.8, mq['d'] * 0.6, mq['h']), color)
    q.m = Matrix.Identity(4)
    q.malla('gimnasio_parque_lejos', mat, lejos)
    return {o.name: sum(len(f.vertices) - 2 for f in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'}


def exportar():
    glb = os.path.join(SALIDA, 'gimnasio_parque.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_apply=True,
                              use_selection=False, export_extras=True, export_texcoords=False,
                              export_vertex_color='MATERIAL')
    return glb


if __name__ == '__main__':
    print(armar())
    bpy.ops.wm.save_as_mainfile(filepath=FUENTE)
    print(exportar())
    sys.stdout.flush()
