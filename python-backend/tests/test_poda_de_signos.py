"""La poda de combinaciones de signo da EXACTAMENTE el mismo resultado que refinarlas todas.

La referencia es independiente de la poda: `ratio_pmm` sobre cada combinación, sin descartar ninguna.
"""
import random

import pytest

import app
from design import column_ratio
from design.wall_ratio import corte_mas_cercano, cortes_mas_cercanos

BASE = {"fc": 20.6e6, "fy": 412e6, "cover": 0.04, "barDiameter": 0.0159, "barArea": 1.99e-4, "confineBarDiameter": 0.0095}
SECCIONES = [
    ("rect", dict(b=0.3, h=0.9, n3=3, n2=6)),
    ("L", dict(b=0.7, h=0.7, flangeThick=0.3, webThick=0.3, n3=5, n2=5)),
    ("L", dict(b=1.2, h=0.8, flangeThick=0.27, webThick=0.27, n3=8, n2=6, mirror2=True)),
    ("tee", dict(b=1.0, h=0.6, flangeThick=0.25, webThick=0.25, n3=6, n2=4)),
    ("circular", dict(diameter=0.5, numBars=8)),
]


def _puntos(g, n, semilla):
    r = random.Random(semilla)
    ag, pts = g.get("b", 0.5) * g.get("h", 0.5), []
    for _ in range(n):
        f = {"P": r.uniform(0, 0.45) * 20.6e6 * ag, "M2": r.uniform(-1, 1) * 3e5 * ag, "M3": r.uniform(-1, 1) * 3e5 * ag}
        e = {"P": r.uniform(0, 0.25) * 20.6e6 * ag, "M2": r.uniform(0, 1) * 6e5 * ag, "M3": r.uniform(0, 1) * 6e5 * ag}
        pt = {}
        for k in f:
            pt.update({k: f[k] + e[k], k + "Firm": f[k], k + "Spec": e[k]})
        pt.update(M2Top=-f["M2"], M3Top=f["M3"] * 0.4, M2TopFirm=-f["M2"], M3TopFirm=f["M3"] * 0.4,
                  M2TopSpec=e["M2"] * 0.5, M3TopSpec=e["M3"] * 0.5)
        pts.append(pt)
    return pts


def _sin_poda(candidatas, seccion):
    salida = []
    for c in candidatas:
        r = app.ratio_pmm(target_p=c[0], target_m2=c[1], target_m3=c[2], **seccion)
        if r is not None:
            salida.append((*c, r))
    return salida


@pytest.mark.parametrize("code", ["E060", "ACI318"])
@pytest.mark.parametrize("forma,g", SECCIONES)
def test_mismo_resultado_que_sin_poda(monkeypatch, code, forma, g):
    pay = {**BASE, **g, "shape": forma, "code": code, "demandPoints": _puntos(g, 5, 41), "slenderness": {"ec": 2.1e10, "lu": 4.0}}
    con = app._run_column_interaction(pay)["demandChecks"]
    monkeypatch.setattr(app, "_refinar_las_que_gobiernan", _sin_poda)
    assert con == app._run_column_interaction(pay)["demandChecks"]


def test_la_poda_descarta_de_verdad(monkeypatch):
    veces = []
    original = app.ratio_pmm
    monkeypatch.setattr(app, "ratio_pmm", lambda **k: veces.append(1) or original(**k))
    forma, g = SECCIONES[1]
    app._run_column_interaction({**BASE, **g, "shape": forma, "demandPoints": _puntos(g, 4, 5)})
    assert len(veces) < 4 * 32 / 2


def _malla(forma, g):
    kw = dict(b=g.get("b", 0.5), h=g.get("h", 0.5), fc=20.6e6, fy=412e6, cover=0.04, bar_diameter=0.0159,
              n3=g.get("n3", 0), n2=g.get("n2", 0), bar_area=1.99e-4, confine_bar_diameter=0.0095, nx=30, ny=30,
              code="E060", tied=forma != "circular", shape=forma, diameter=g.get("diameter"),
              num_bars=g.get("numBars"), flange_thick=g.get("flangeThick"), web_thick=g.get("webThick"),
              mirror2=g.get("mirror2", False), mirror3=False, beta1=0.85, num_angulos=36, num_c=41)
    return column_ratio._malla_cacheada(**kw)[1]


@pytest.mark.parametrize("forma,g", SECCIONES)
def test_los_cortes_en_bloque_son_los_mismos_que_uno_por_uno(forma, g):
    malla, r, dirs = _malla(forma, g), random.Random(9), []
    for _ in range(60):
        v = [r.gauss(0, 1) for _ in range(3)]
        n = sum(x * x for x in v) ** 0.5
        dirs.append(tuple(x / n for x in v))
    for d, t in zip(dirs, cortes_mas_cercanos(dirs, malla)):
        uno = corte_mas_cercano(d, malla)
        assert (uno is None) == (t != t)
        if uno is not None:
            assert abs(uno[0] - t) <= 1e-9 * abs(uno[0])


def test_dos_l_de_la_misma_caja_no_comparten_la_superficie():
    def item(e):
        return {**BASE, "shape": "L", "b": 0.7, "h": 0.7, "flangeThick": e, "webThick": e, "n3": 5, "n2": 5}

    app._SURFACE_CACHE.clear()
    lote = app._run_lote({"items": [item(0.25), item(0.40)]}, app._run_column_interaction)["results"]
    app._SURFACE_CACHE.clear()
    sola = app._run_column_interaction(item(0.40))
    assert lote[1] == sola
    assert lote[0] != lote[1]
