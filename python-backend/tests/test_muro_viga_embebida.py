"""Una viga que entra a un muro y termina en un punto intermedio de su borde queda unida al muro.

ETABS une ese nudo con su malla automática; aquí la malla del muro se corta en ese punto para que el nudo
sea de los dos. Sin el corte la viga quedaba suelta dentro del muro y el pórtico salía más flexible.
"""
from seismic.inputs import _wall_cut_params

MURO = ((0.0, 2.25, 0.0), (1.075, 2.25, 0.0), (1.075, 2.25, 3.3), (0.0, 2.25, 3.3))


def _n(i, x, y, z):
    return {"id": i, "x": x, "y": y, "z": z}


def test_la_malla_se_corta_donde_termina_la_viga_embebida():
    nudos = [_n(1, 0, 2.25, 3.3), _n(2, 0.875, 2.25, 3.3), _n(3, 1.075, 2.25, 3.3), _n(4, 3.0, 2.25, 3.3), _n(5, 0.5, 2.6, 3.3), _n(6, 0.5, 2.25, 1.6)]
    us = _wall_cut_params(1, MURO, nudos, 1.075)
    # Solo el nudo 2: el 4 está fuera del muro, el 5 fuera de su plano y el 6 a media altura (no en un borde).
    assert [round(u * 1.075, 3) for u in us] == [0.0, 0.875, 1.075]


def test_un_nudo_pegado_a_la_esquina_no_crea_un_elemento_degenerado():
    us = _wall_cut_params(1, MURO, [_n(1, 0.02, 2.25, 3.3), _n(2, 1.06, 2.25, 0.0)], 1.075)
    assert us == [0.0, 1.0]


def test_los_cortes_uniformes_se_conservan_y_ceden_ante_un_nudo_cercano():
    largo = ((0.0, 0.0, 0.0), (12.0, 0.0, 0.0), (12.0, 0.0, 3.0), (0.0, 0.0, 3.0))
    assert _wall_cut_params(2, largo, [], 12.0) == [0.0, 0.5, 1.0]
    us = _wall_cut_params(2, largo, [_n(1, 6.03, 0, 3.0), _n(2, 9.0, 0, 0.0)], 12.0)
    assert [round(u * 12, 2) for u in us] == [0.0, 6.03, 9.0, 12.0]  # 6.03 reemplaza al corte uniforme de 6.00
