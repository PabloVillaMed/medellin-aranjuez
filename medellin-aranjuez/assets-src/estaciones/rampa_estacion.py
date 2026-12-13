# Segunda rampa de la estación del Metroplús Parque de Aranjuez: baja por la
# punta -x del andén (la del norte, hacia la cancha mallada), como en Street
# View (sep. 2025): losa de concreto, barandas de tubo blanco con pasamanos
# naranja y una baranda que cierra el resto de la punta.
# Se corre con Blender (o el módulo bpy) y exporta a public/models/utileria/:
#   python -c "import runpy; runpy.run_path('assets-src/estaciones/rampa_estacion.py', run_name='__main__')"
# Después: node scripts/assets/comprimir.mjs public/models/utileria/rampa_estacion.glb
#
# Va en el MISMO marco que estacion_metroplus.glb (x a lo largo del andén,
# -Y de Blender hacia el bus, Z arriba): el juego la pone con la posición y el
# giro de la estación. La losa baja de 0,92 (x -24) a 0,02 (x -33); en el
# juego se tuerce a lo largo para que el pie llegue al piso de esa esquina
# (render/props.js), por eso los costados bajan hasta -1,2.
import math
import os
import runpy
import sys

import bpy  # (primero: con el módulo bpy, bmesh llega con él)
from mathutils import Matrix

AQUI = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd()
RAIZ = os.path.normpath(os.path.join(AQUI, '..', '..'))
SALIDA = os.path.join(RAIZ, 'public', 'models', 'utileria')
FUENTE = os.path.join(AQUI, 'rampa_estacion.blend')
H = runpy.run_path(os.path.join(RAIZ, 'assets-src', 'utileria', 'gimnasio_parque.py'))
Pieza, material = H['Pieza'], H['material']

BLANCO = '#E6E8E6'
NARANJA = '#E8662A'
CONCRETO = '#9C9A95'
LOSA = '#8A8882'
AMARILLO = '#E2B11C'

# Medidas (m, marco del modelo; y de Blender = -t del juego).
S0, S1 = -24.0, -33.0  # de la punta del andén al pie
Y0, Y1 = 0.2, 2.0  # ancho de la rampa (t -2 a -0,2 en el juego)
Z0, Z1 = 0.92, 0.02  # alto de la losa arriba y abajo
PISO = 0.9  # piso del andén
ANDEN_Y = (-2.13, 2.1)  # ancho del andén


def z_losa(x):
    return Z0 + (x - S0) / (S1 - S0) * (Z1 - Z0)


def baranda(p, y, x0, x1, alto=1.0, paso=1.5, z=None):
    """Baranda de tubo blanco con pasamanos naranja de x0 a x1 sobre la losa (o a la altura z)."""
    zf = (lambda x: z) if z is not None else z_losa
    n = max(1, round(abs(x1 - x0) / paso))
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        p.tubo((x, y, zf(x) - 0.02), (x, y, zf(x) + alto), 0.028, BLANCO, seg=8)
    for h, r, color in ((0.14, 0.018, BLANCO), (0.52, 0.018, BLANCO), (alto, 0.032, NARANJA)):
        p.tubo((x0, y, zf(x0) + h), (x1, y, zf(x1) + h), r, color, seg=8)


def obra(p):
    # Losa: cara de arriba (inclinada), con su borde y los costados hasta bajo tierra.
    largo = S0 - S1
    k = math.atan2(Z0 - Z1, largo)
    mid = ((S0 + S1) / 2, (Y0 + Y1) / 2)
    # Bloque inclinado: grueso de 0,25 bajo la cara de arriba.
    p.caja((mid[0], mid[1], (Z0 + Z1) / 2 - 0.125), (largo / math.cos(k), Y1 - Y0, 0.25), LOSA, giro=(0, -k, 0))
    # Muro de contención bajo la losa (de la losa hasta -1,2), del ancho de la rampa.
    p.caja((mid[0], mid[1], (min(Z0, Z1) - 0.25 - 1.2) / 2), (largo, Y1 - Y0 - 0.02, min(Z0, Z1) - 0.25 + 1.2), CONCRETO)
    # Bordillo a los costados (5 cm sobre la losa), sigue la pendiente.
    for y in (Y0 + 0.04, Y1 - 0.04):
        p.caja((mid[0], y, (Z0 + Z1) / 2 + 0.03), (largo / math.cos(k), 0.08, 0.1), CONCRETO, giro=(0, -k, 0))
    # Franja amarilla (táctil) al empezar a bajar.
    p.caja((S0 - 0.3, mid[1], z_losa(S0 - 0.3) + 0.006), (0.45, Y1 - Y0 - 0.2, 0.012), AMARILLO, giro=(0, -k, 0))
    # Barandas a los dos lados de la rampa.
    for y in (Y0 + 0.04, Y1 - 0.04):
        baranda(p, y, S0 - 0.15, S1 + 0.1)


def punta(p):
    """Baranda a lo ancho de la punta del andén, de ANDEN_Y[0] al borde de la rampa."""
    x = S0 - 0.06
    y0, y1 = ANDEN_Y[0] + 0.05, Y0 + 0.02
    n = 3
    for i in range(n + 1):
        y = y0 + (y1 - y0) * i / n
        p.tubo((x, y, PISO - 0.02), (x, y, PISO + 1.1), 0.028, BLANCO, seg=8)
    for h, r, color in ((0.14, 0.018, BLANCO), (0.55, 0.018, BLANCO), (1.1, 0.032, NARANJA)):
        p.tubo((x, y0, PISO + h), (x, y1, PISO + h), r, color, seg=8)


def armar():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)
    sc = bpy.context.scene
    cerca = bpy.data.objects.new('cerca', None)
    sc.collection.objects.link(cerca)
    mat = material('rampa_estacion')
    p = Pieza()
    obra(p)
    punta(p)
    o = p.malla('rampa_estacion', mat, cerca)
    sc['size'] = [round(S0 - S1, 2), 2.0, round(Y1 - ANDEN_Y[0], 2)]
    return f'{len(o.data.polygons)} caras'


def exportar():
    glb = os.path.join(SALIDA, 'rampa_estacion.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_apply=True,
                              use_selection=False, export_extras=True, export_texcoords=False,
                              export_vertex_color='MATERIAL')
    return glb


if __name__ == '__main__':
    print(armar())
    bpy.ops.wm.save_as_mainfile(filepath=FUENTE)
    print(exportar())
    sys.stdout.flush()
