"""Nudos que no tocan ningún elemento (ver seismic/inputs.py, «Nudos sueltos»).

Dejaban grados de libertad sin rigidez: periodos de miles de segundos y cortante equivocado, sin
error. El primer arreglo los fijaba todos, y con masa daba un resultado creíble y falso (la masa
contaba en el cortante y no vibraba): por eso aquí se prueban los tres casos.
"""
import copy
import json
from pathlib import Path

import numpy as np
import pytest

from seismic.pipeline import run_full_seismic_analysis

AQUI = Path(__file__).parent


def _base():
    d = json.loads((AQUI / "payload_seismic.json").read_text(encoding="utf-8"))
    for k in ("spectrum_x", "spectrum_y"):
        if d.get(k) and isinstance(d[k][0], dict):
            d[k] = [(float(p["T"]), float(p["Sa"])) for p in d[k]]
    return d


def _periodos(r):
    return np.array([m["period"] for m in r["modal"]["modes"][:6]])


def _v(r, d="x"):
    return r["seismic"][d]["base_shear"]


def _ultimo_piso(d):
    z = max(float(n["z"]) for n in d["nodes"])
    return z, [n for n in d["nodes"] if abs(float(n["z"]) - z) < 1e-6]


def _suelto(d, dx, dy, masa):
    z, piso = _ultimo_piso(d)
    x = np.mean([float(n["x"]) for n in piso]) + dx
    y = np.mean([float(n["y"]) for n in piso]) + dy
    nid = max(int(n["id"]) for n in d["nodes"]) + 1
    d["nodes"].append({"id": nid, "x": x, "y": y, "z": z, "mass_x": masa, "mass_y": masa, "mass_z": 0})
    return nid, x, y, piso


def _declarar_diafragma(d, ids):
    d["useRigidDiaphragms"] = True
    d["diaphragms"] = [{"id": "DX", "node_ids": ids, "rigidity": "rigid"}]


def test_sin_masa_no_cambia_nada():
    limpio = run_full_seismic_analysis(_base())
    d = _base()
    _suelto(d, 0.013, 0.017, 0.0)
    r = run_full_seismic_analysis(d)
    assert np.allclose(_periodos(r), _periodos(limpio), rtol=1e-8)
    assert _v(r) == pytest.approx(_v(limpio), rel=1e-8)


def test_con_masa_fuera_de_diafragma_no_infla_el_cortante_y_se_informa():
    limpio = run_full_seismic_analysis(_base())
    d = _base()
    nid, *_ = _suelto(d, 0.013, 0.017, 20000.0)
    r = run_full_seismic_analysis(d)
    assert _v(r) == pytest.approx(_v(limpio), rel=1e-8)
    assert r["isolated_nodes"]["con_masa_sin_diafragma"] == [nid]
    assert r["isolated_nodes"]["masa_excluida"] == pytest.approx(20000.0)


@pytest.mark.parametrize("dx,dy", [(0.013, 0.017), (1.1, -0.8)])
def test_con_masa_en_el_diafragma_vibra_igual_que_repartida_entre_los_nudos(dx, dy):
    """Referencia INDEPENDIENTE: en un piso rígido, una masa puntual equivale a repartirla entre los
    nudos del piso con la misma masa total, centro de masa e inercia (sin ningún nudo suelto)."""
    m = 20000.0
    d = _base()
    nid, x, y, piso = _suelto(d, dx, dy, m)
    ids = [int(n["id"]) for n in piso]
    _declarar_diafragma(d, ids + [nid])
    r = run_full_seismic_analysis(d)
    assert r["isolated_nodes"]["en_diafragma"] == [nid]

    ref = _base()
    _, piso_ref = _ultimo_piso(ref)
    _declarar_diafragma(ref, ids)
    xs = np.array([float(n["x"]) for n in piso_ref]) - x
    ys = np.array([float(n["y"]) for n in piso_ref]) - y
    A = np.vstack([np.ones_like(xs), xs, ys, xs ** 2 + ys ** 2])
    w, *_ = np.linalg.lstsq(A, np.array([m, 0.0, 0.0, 0.0]), rcond=None)
    assert np.allclose(A @ w, [m, 0, 0, 0], atol=1e-5)
    for n, wi in zip(piso_ref, w):
        n["mass_x"] = float(n.get("mass_x") or 0) + float(wi)
        n["mass_y"] = float(n.get("mass_y") or 0) + float(wi)
    esperado = run_full_seismic_analysis(copy.deepcopy(ref))
    assert np.allclose(_periodos(r), _periodos(esperado), rtol=1e-5), (_periodos(r), _periodos(esperado))
    assert _v(r) == pytest.approx(_v(esperado), rel=1e-4)
    assert _v(r, "y") == pytest.approx(_v(esperado, "y"), rel=1e-4)
