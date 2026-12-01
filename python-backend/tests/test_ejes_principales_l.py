# -*- coding: utf-8 -*-
"""La L de patas desiguales es rígida en el sentido de su pata larga.

Referencia independiente: las inercias del polígono ya girado en planta (Green) y la flecha de un voladizo
con flexión biaxial, d = L³/(3E)·I⁻¹·F. Con patas iguales un error de 90° en los ejes no se nota: por eso
aquí se prueban patas desiguales, giradas y espejadas, y el voladizo se resuelve en OpenSees.
"""
import math

import openseespy.opensees as ops
import pytest

from design.column_polygon import l_section_vertices
from seismic.inputs import _rotar_vecxz
from seismic.section_principal import principal_properties

NODOS = [{"id": 1, "x": 0, "y": 0, "z": 0}, {"id": 2, "x": 0, "y": 0, "z": 3}]
CASOS = [(d, b, t, a, m2, m3) for d, b, t in ((1.0, 1.0, 0.3), (2.0, 1.0, 0.3), (1.0, 2.0, 0.3), (1.5, 0.5, 0.25))
         for a in (0, 90, 180, 270, 30) for m2 in (False, True) for m3 in (False, True)]


def _teoria(D, B, t, ang, m2, m3):
    """(∫x², ∫y², ∫xy) de la L en planta, respecto de su centroide."""
    r = math.radians(ang)
    P = [(u * math.cos(r) - v * math.sin(r), u * math.sin(r) + v * math.cos(r))
         for u, v in l_section_vertices(D, B, t, t, mirror2=m2, mirror3=m3)]
    A = sx = sy = ix = iy = ixy = 0.0
    for (x0, y0), (x1, y1) in zip(P, P[1:] + P[:1]):
        c = x0 * y1 - x1 * y0
        A += c / 2
        sx += (x0 + x1) * c / 6
        sy += (y0 + y1) * c / 6
        ix += (x0 * x0 + x0 * x1 + x1 * x1) * c / 12
        iy += (y0 * y0 + y0 * y1 + y1 * y1) * c / 12
        ixy += (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c / 24
    s = 1 if A > 0 else -1
    X, Y = sx / A, sy / A
    return s * ix - abs(A) * X * X, s * iy - abs(A) * Y * Y, s * ixy - abs(A) * X * Y


def _elemento(D, B, t, m2, m3):
    return {"type": "L", "b": B * 100, "h": D * 100, "lFlangeThick": t * 100, "lWebThick": t * 100,
            "lMirror2": m2, "lMirror3": m3}


@pytest.mark.parametrize("D,B,t,ang,m2,m3", CASOS)
def test_voladizo_en_l_contra_flexion_biaxial(D, B, t, ang, m2, m3):
    p = principal_properties(_elemento(D, B, t, m2, m3))
    r = math.radians(ang)
    vecxz = _rotar_vecxz([-math.sin(r), math.cos(r), 0.0], 1, 2, NODOS, p["angle"])
    E, L = 2.0e10, 3.0
    ops.wipe()
    ops.model("basic", "-ndm", 3, "-ndf", 6)
    ops.node(1, 0, 0, 0)
    ops.node(2, 0, 0, L)
    ops.fix(1, 1, 1, 1, 1, 1, 1)
    ops.geomTransf("Linear", 1, *vecxz)
    ops.element("elasticBeamColumn", 1, 1, 2, 1.0, E, E / 2.4, 1.0, p["I_minor"], p["I_major"], 1)
    ops.timeSeries("Linear", 1)
    ops.pattern("Plain", 1, 1)
    ops.load(2, 1000.0, 400.0, 0, 0, 0, 0)
    ops.system("FullGeneral")
    ops.numberer("Plain")
    ops.constraints("Plain")
    ops.integrator("LoadControl", 1.0)
    ops.algorithm("Linear")
    ops.analysis("Static")
    assert ops.analyze(1) == 0
    dx, dy = ops.nodeDisp(2, 1), ops.nodeDisp(2, 2)
    ops.wipe()
    # Mover en X lo resiste ∫x² y el acople es ∫xy: d = L³/(3E) · [Ixx Ixy; Ixy Iyy]⁻¹ · F
    ixx, iyy, ixy = _teoria(D, B, t, ang, m2, m3)
    det = ixx * iyy - ixy * ixy
    k = L ** 3 / (3 * E)
    assert dx == pytest.approx(k * (iyy * 1000 - ixy * 400) / det, rel=1e-6)
    assert dy == pytest.approx(k * (ixx * 400 - ixy * 1000) / det, rel=1e-6)


def test_la_pata_larga_es_la_rigida():
    larga_en_2 = principal_properties(_elemento(2.0, 1.0, 0.3, False, False))
    assert larga_en_2["I33"] > 5 * larga_en_2["I22"]          # D = 2.00 sobre el eje 2
    assert abs(math.cos(larga_en_2["angle"])) > 0.9            # y el eje fuerte casi no se gira
