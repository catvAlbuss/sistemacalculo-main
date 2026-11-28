"""Un nudo que no toca ningún elemento (ETABS lo ignora) no debe cambiar el análisis.

Antes dejaba 6 grados de libertad sin rigidez: el modal daba periodos de miles de segundos y el
cortante basal salía 30 veces menor, sin ningún error (ver seismic/inputs.py, «Nudos sueltos»).
"""
import copy
import json
from pathlib import Path

from seismic.pipeline import run_full_seismic_analysis

AQUI = Path(__file__).parent


def _correr(data):
    data = copy.deepcopy(data)
    for k in ("spectrum_x", "spectrum_y"):
        if data.get(k) and isinstance(data[k][0], dict):
            data[k] = [(float(p["T"]), float(p["Sa"])) for p in data[k]]
    return run_full_seismic_analysis(data)


def _periodos(r):
    return [round(m.get("period", 0), 6) for m in (r.get("modal") or {}).get("modes", [])[:4]]


def test_nudos_sueltos_no_cambian_periodos_ni_cortante():
    base = json.loads((AQUI / "payload_seismic.json").read_text(encoding="utf-8"))
    limpio = _correr(base)
    con = copy.deepcopy(base)
    ids = [int(n["id"]) for n in con["nodes"]]
    zs = sorted({float(n["z"]) for n in con["nodes"]})
    con["nodes"] += [
        {"id": max(ids) + 1, "x": 1.234, "y": 2.345, "z": zs[-1], "mass_x": 0, "mass_y": 0, "mass_z": 0},
        {"id": max(ids) + 2, "x": 3.21, "y": 0.5, "z": zs[0], "mass_x": 0, "mass_y": 0, "mass_z": 0},
    ]
    sucio = _correr(con)
    assert _periodos(sucio) == _periodos(limpio)
    assert abs(sucio["seismic"]["x"]["base_shear"] - limpio["seismic"]["x"]["base_shear"]) <= 1e-6 * abs(limpio["seismic"]["x"]["base_shear"])
