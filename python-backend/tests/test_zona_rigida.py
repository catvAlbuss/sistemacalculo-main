"""Zona rígida de nudo (End Length Offsets de ETABS con su factor): el tramo rígido no se deforma.

Sin esto un edificio de pórticos con placas cortas salía 18 % más largo de periodo que ETABS, donde
todas las barras llevaban RIGIDZONE 0.5.
"""
import openseespy.opensees as ops
import pytest

from seismic import inputs
from seismic.inputs import _brazos_rigidos
from seismic.solver import _ff_fuerzas_al_nudo


def test_sin_factor_no_hay_zona_rigida():
    assert _brazos_rigidos({"endOffsetI": 0.2, "endOffsetJ": 0.2}, (0, 0, 3), (5, 0, 3)) == ()
    assert _brazos_rigidos({"rigidZoneFactor": 0.5}, (0, 0, 3), (5, 0, 3)) == ()


def test_la_viga_lleva_el_factor_por_el_brazo_en_cada_extremo():
    b = _brazos_rigidos({"rigidZoneFactor": 0.5, "endOffsetI": 0.2, "endOffsetJ": 0.3}, (0, 0, 3), (5, 0, 3))
    assert b == pytest.approx((0.1, 0, 0, -0.15, 0, 0))


def test_la_columna_solo_es_rigida_arriba_sin_importar_el_orden_de_sus_nudos():
    e = {"rigidZoneFactor": 0.5, "endOffsetI": 0.6, "endOffsetJ": 0.6}
    assert _brazos_rigidos(e, (0, 0, 3.3), (0, 0, 6.6)) == pytest.approx((0, 0, 0, 0, 0, -0.3))
    assert _brazos_rigidos(e, (0, 0, 6.6), (0, 0, 3.3)) == pytest.approx((0, 0, -0.3, 0, 0, 0))
    # Columna de la base con la viga solo arriba y nudos invertidos: nada que rigidizar abajo.
    assert _brazos_rigidos({"rigidZoneFactor": 0.5, "endOffsetI": 0, "endOffsetJ": 0.6}, (0, 0, 3.3), (0, 0, 0)) == ()


def test_un_brazo_que_se_come_la_barra_se_ignora():
    assert _brazos_rigidos({"rigidZoneFactor": 1, "endOffsetI": 0.5, "endOffsetJ": 0.5}, (0, 0, 3), (1, 0, 3)) == ()


def _voladizo(brazos):
    ops.wipe()
    ops.model("basic", "-ndm", 3, "-ndf", 6)
    ops.node(1, 0, 0, 0)
    ops.node(2, 4, 0, 0)
    ops.fix(1, 1, 1, 1, 1, 1, 1)
    ops.geomTransf("Linear", 1, 0, 0, 1, *(["-jntOffset", *brazos] if brazos else []))
    ops.element("elasticBeamColumn", 1, 1, 2, 0.15, 2e10, 8e9, 0.002, 0.0045, 0.0008, 1)
    ops.timeSeries("Linear", 1)
    ops.pattern("Plain", 1, 1)
    ops.load(2, 0, 300.0, -1000.0, 0, 0, 0)
    ops.system("BandGeneral"); ops.numberer("RCM"); ops.constraints("Plain")
    ops.integrator("LoadControl", 1); ops.algorithm("Linear"); ops.analysis("Static")
    ops.analyze(1)
    return ops.nodeDisp(2, 3), list(ops.eleResponse(1, "localForce")), list(ops.eleForce(1))


def test_las_fuerzas_del_tramo_flexible_se_llevan_al_nudo_y_la_barra_queda_mas_rigida():
    flecha_libre, _, _ = _voladizo(())
    flecha, local, global_ = _voladizo((0.5, 0, 0, -0.25, 0, 0))
    assert abs(flecha) < abs(flecha_libre)
    inputs.BRAZOS_RIGIDOS.clear()
    inputs.BRAZOS_RIGIDOS[1] = (0.5, 0.25)
    try:
        al_nudo = _ff_fuerzas_al_nudo(1, list(local))
    finally:
        inputs.BRAZOS_RIGIDOS.clear()
    # Barra a lo largo de X con vecxz = Z: los ejes locales coinciden con los globales.
    assert al_nudo[:6] == pytest.approx(global_[:6], abs=1e-6)
    assert al_nudo[6:] == pytest.approx(global_[6:], abs=1e-6)
    # Sin zona rígida registrada no se toca nada.
    assert _ff_fuerzas_al_nudo(1, list(local)) == local
